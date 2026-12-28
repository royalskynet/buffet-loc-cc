import http from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createGame } from './src/game.js';

const root = path.dirname(fileURLToPath(import.meta.url));
const webRoot = path.join(root, '..');
const PORT = 8799;
const HOST = '127.0.0.1';

const mime = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
};

function fakeNarrative() {
  return '雨聲貼著窗縫低低響著，眾人的影子在火光邊微微晃動。你的嘗試沒有讓世界立刻退讓，卻撬開了一道細小的縫隙。遠處傳來腳步聲，像有人拖著濕重的布料穿過長廊。守在一旁的陌生人抬起眼，態度仍帶著戒備，卻不再完全背對你。空氣裡有灰塵、鐵鏽與一點將雨未雨的氣味。你知道事情還沒有結束，而下一個選擇，會比剛才更重。';
}

function fakePayload(system) {
  const base = {
    baseClass: 'fighter',
    attrOrder: ['str', 'con', 'dex'],
    attrs: {},
    skills: [],
    gear: ['旅行背包'],
    features: ['臨危不亂'],
    weapon: { name: '隨身武器', bonus: 2, damage: '1d6+1' },
    kind: 'check',
    skill: 'perception',
    dc: 12,
    level: 'regular',
    attr: 'wis',
    adv: 'none',
    target: '',
    reason: '情勢需要你小心應對。',
    enemies: [],
    verdict: 'accept',
    narrative: fakeNarrative(),
    memo: '假模型讓現場氣氛微微改變',
    next: ['查看四周的異狀', '詢問在場者的見聞', '確認最近的退路'],
    updates: {},
  };
  if (system.includes('"baseClass"') && !system.includes('"kind"')) return base;
  if (system.includes('"kind"')) return base;
  if (system.includes('"verdict"')) return base;
  return { narrative: fakeNarrative(), memo: '假模型讓現場氣氛微微改變', next: ['查看四周的異狀', '詢問在場者的見聞', '確認最近的退路'], updates: {} };
}

function fakeFetch() {
  return async (_url, init) => {
    let payload = fakePayload('');
    try {
      const body = JSON.parse(init?.body || '{}');
      payload = fakePayload(body.messages?.[0]?.content || '');
    } catch { /* keep fallback */ }
    return Response.json({
      model: 'fake/dev-free',
      choices: [{ finish_reason: 'stop', message: { content: '```json\n' + JSON.stringify(payload) + '\n```' } }],
      usage: { prompt_tokens: 1, completion_tokens: 1 },
    });
  };
}

function makeSql() {
  const db = new DatabaseSync(path.join(root, '.dev.sqlite'));
  return (query, ...params) => {
    const stmt = db.prepare(query);
    return stmt.columns().length ? stmt.all(...params) : (stmt.run(...params), []);
  };
}

function requestHeaders(req) {
  const headers = new Headers();
  for (const [key, value] of Object.entries(req.headers)) {
    if (Array.isArray(value)) headers.set(key, value.join(', '));
    else if (value !== undefined) headers.set(key, value);
  }
  if (!headers.has('cf-connecting-ip')) headers.set('cf-connecting-ip', req.socket.remoteAddress || '127.0.0.1');
  return headers;
}

async function bodyText(req) {
  let size = 0;
  const parts = [];
  for await (const part of req) {
    size += part.length;
    if (size > 32 * 1024) throw Object.assign(new Error('request too large'), { status: 413 });
    parts.push(part);
  }
  return Buffer.concat(parts).toString('utf8');
}

async function sendApi(game, req, res) {
  try {
    const raw = await bodyText(req);
    const request = new Request(`http://${HOST}:${PORT}${req.url}`, {
      method: req.method,
      headers: requestHeaders(req),
      body: raw || undefined,
    });
    const out = await game.handle(request);
    res.writeHead(out.status, Object.fromEntries(out.headers.entries()));
    res.end(Buffer.from(await out.arrayBuffer()));
  } catch (e) {
    res.writeHead(e.status || 500, { 'content-type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ error: { code: e.status === 413 ? 'too_large' : 'internal', message: e.status === 413 ? '內容太長。' : '本機伺服器發生錯誤。' } }));
  }
}

async function sendStatic(req, res) {
  let pathname;
  try { pathname = decodeURIComponent(new URL(req.url, `http://${HOST}:${PORT}`).pathname); }
  catch { pathname = '/'; }
  if (pathname === '/') pathname = '/index.html';
  const file = path.normalize(path.join(webRoot, pathname));
  // 前端在上一層；本目錄（含開發資料庫）不對外送出。
  if (!file.startsWith(webRoot + path.sep) || file.toLowerCase().startsWith(root.toLowerCase())) {
    res.writeHead(403, { 'content-type': 'text/plain; charset=utf-8' });
    res.end('forbidden');
    return;
  }
  try {
    const data = await readFile(file);
    res.writeHead(200, { 'content-type': mime[path.extname(file)] || 'application/octet-stream' });
    res.end(data);
  } catch {
    res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
    res.end('not found');
  }
}

export function startDevServer({ port = PORT, host = HOST, fetchImpl } = {}) {
  const game = createGame({
    sql: makeSql(),
    fetch: fetchImpl || (process.env.FAKE_GM === '1' ? fakeFetch() : globalThis.fetch),
    now: () => Date.now(),
    rng: () => Math.random(),
    adminCode: process.env.ADMIN_CODE || '',
    ipSalt: process.env.IP_SALT || '',
  });
  const server = http.createServer((req, res) => {
    if (req.url?.startsWith('/api/')) sendApi(game, req, res);
    else sendStatic(req, res);
  });
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, () => resolve({ server, game, url: `http://${host}:${port}` }));
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { url } = await startDevServer();
  console.log(`命運接龍本機伺服器：${url}${process.env.FAKE_GM === '1' ? '（假 GM）' : ''}`);
}
