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

function fakeQuest(userText) {
  let input = {};
  try { input = JSON.parse(userText || '{}'); } catch { input = {}; }
  const world = input.世界 || {};
  const worldName = world.名稱 || '這個世界';
  const place = world.地點 || '眾人聚集的地方';
  const people = (Array.isArray(world.既有人物) ? world.既有人物 : []).map((x) => x?.name).filter(Boolean);
  const giver = people[0] || `${worldName}的居民`;
  const witness = people[1] || '住在附近的證人';
  const keeper = people[2] || '掌管鑰匙的人';
  const kind = input.類型 || '解謎';
  const cause = kind === '戰鬥' ? '外來的威脅逼近' : kind === '陰謀調查' ? '有人刻意掩蓋真相' : kind === '沒有陰謀' ? '一連串誤會疊在一起' : '古老機關失去了平衡';
  return {
    truth: [
      `${place}最近的怪事來自${cause}，它先影響了${witness}，再讓開場時留下的異象一路擴大。`,
      `只要重新校正關鍵的物件並讓相關的人說出實情，${worldName}的秩序就能恢復；拖得越久，恐慌越容易蔓延。`,
    ],
    giver,
    problem: `求你們幫忙，${place}從剛才開始就不對勁，大家都不敢靠近，連${witness}也說不出原因。再不處理，今晚可能有人受傷，求你們先查清楚到底發生什麼事。`,
    goal: '查明異象並解除危機',
    deadline: '明天天亮前',
    consequence: '恐慌擴大，更多人離開或受傷。',
    location: place,
    npcs: [
      { name: giver, note: '急得說話發抖，但願意帶路。' },
      { name: witness, note: '看見異象開始前的最後一次異動。' },
      { name: keeper, note: '握有進入關鍵地點的方法。' },
    ],
    stages: [
      {
        goal: '查清楚異象的來源',
        done: '玩家確認異象從關鍵物件或地點開始',
        clues: ['異象總在同一個位置附近出現', '地面上留有剛被移動的痕跡', '目擊者聽見規律的聲響'],
      },
      {
        goal: '解除造成異象的原因',
        done: '玩家處理關鍵物件並讓在場者確認異象停止',
        clues: ['關鍵物件上有新近造成的損傷', '相關人物的說法有一處對不上', '依照正確順序操作後聲響停止'],
      },
    ],
    starts: ['查看異象開始的位置', '詢問第一位目擊者', '檢查被移動的痕跡'],
    endings: '成功則危機解除，失敗則恐慌蔓延。',
  };
}

function fakeEnding() {
  return '雨停之後，眾人沿著來路離開，身後的燈火一盞一盞亮起。被解開的謎團沒有讓一切回到原樣，卻讓每個人都知道下一步該往哪裡走。有人帶著傷，有人帶著新的名字，也有人只是把沒說出口的話留在心裡。委託的後果慢慢落定，城鎮記住了這一夜；而旅人們在晨光裡分別，把這段命運收進各自的行囊。後來，受過幫助的人把經過講給鄰人聽，誇張之處隨著轉述漸漸褪去，留下的是誰在關鍵時刻伸了手。再過些日子，新的旅客經過此地，只會聽見一段被壓低聲音說起的故事；而當事人知道，正是那些微小卻固執的選擇，讓結局走到了這裡。';
}

function fakePayload(system, userText = '') {
  if (system.includes('劇本設計師')) return fakeQuest(userText);
  if (system.includes('200到500字收尾故事')) return { narrative: fakeEnding() };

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
    stakes: '錯過眼前最重要的線索。',
    horror: 'none',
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
      payload = fakePayload(body.messages?.[0]?.content || '', body.messages?.[1]?.content || '');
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
