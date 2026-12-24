// 三步說明：碰到止損 → 等 15 分鐘 → 倉位還你／以止損價結束。桌面、手機首頁、手機下單面板共用，內容只由傳入的狀態決定。
import { SIDE, usd, px, pct, dur, signed, compare, feeCap, retouchNote, lateBy } from './view.js?v=17';
import { $t, tr, live } from './i18n.js?v=17';
const hm = (t) => new Date(t).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
/** 和 ref 不同天就加上日期。 */
const hmd = (t, ref) => { const d = new Date(t); return (d.toDateString() === new Date(ref).toDateString() ? '' : `${d.getMonth() + 1}/${d.getDate()} `) + hm(t); };
/** 兩個「畫面上顯示的價格」相減，讓使用者自己減也會得到同一個數字。 */
export const shownGap = (a, b) => (Math.round(a * 100) - Math.round(b * 100)) / 100;
// 有方向的句子各寫一整句，翻譯才不會拼壞。
const above = (up, S) => (up ? $t('高於 {0}', S) : $t('低於 {0}', S)), notAbove = (up, S) => (up ? $t('沒有高於 {0}', S) : $t('沒有低於 {0}', S)), moveTo = (up, S) => (up ? $t('跌到 {0}', S) : $t('漲到 {0}', S)), noMore = (up) => (up ? $t('再跌也不會多虧') : $t('再漲也不會多虧'));
const BACK = () => $t('倉位還你'), END = () => $t('以止損價結束');

/**
 * v.st：new 未開倉（或持倉中還沒碰到）、wait 等待判定、back 倉位還你、end 以止損價結束。
 * 回傳純文字內容；畫面排法在 stepsHtml。
 */
export function stepsModel(v) {
  const up = v.side > 0, S = px(v.stop), a = { cond: above(up, S), name: BACK(), note: '' }, b = { cond: notAbove(up, S), name: END(), note: '' }, desk = v.at === 'desk';
  const what = `${v.mkt} ${tr(SIDE[v.side])} ${usd(v.notional, 0)}`, m = { title: $t('碰到止損之後'), sub: what, badge: $t('已判定'), s: [], a, b, split: '', say: '' };
  if (v.st === 'new') {
    const home = v.at === 'home', cover = v.cover || (home && !v.held), none = v.held && !cover, gap = v.cur ? Math.max(0, v.side * shownGap(v.cur, v.stop)) : null, lock = usd(v.lock), fee = v.fee == null ? $t('計算中') : usd(v.fee), max = v.coverMax == null ? $t('計算中') : usd(v.coverMax), out = usd(v.plainMax);
    m.title = home && !v.held ? $t('加插針復活，碰到止損後') : $t('碰到止損會怎樣'); m.badge = $t('示意，不是走勢預測');
    m.sub = !cover && !v.held ? $t('你選一般止損，只走第 1 步') : v.held ? what : v.at === 'sheet' ? '' : $t('{0} {1}，止損 {2}', tr(SIDE[v.side]), usd(v.notional, 0), v.dist);
    if (v.stale) m.sub = m.sub ? $t('{0}（用最後價格試算）', m.sub) : $t('用最後價格試算');
    const near = gap === null ? '' : up ? $t('再跌 {0} 就碰到', px(gap)) : $t('再漲 {0} 就碰到', px(gap)), locked = $t('虧損鎖在 {0}', lock);
    m.s = [desk ? { t: $t('碰到止損 {0}', S), p: [cover ? (near ? $t('{0}，{1}', near, locked) : locked) : near ? $t('{0}並出場，虧 {1} 起', near, out) : $t('碰到就出場，虧 {0} 起', out)], on: 1 } : { t: $t('碰到止損'), p: [moveTo(up, S), cover ? locked : $t('出場，最壞虧 {0} 起', out)], on: 1 },
      // 這筆沒加插針復活：後兩步不會發生，不寫費用。桌面中間那條已經說明，手機寫在第 2 步。
      { t: $t('等 15 分鐘'), p: none ? (desk ? [] : [$t('這筆沒加插針復活，不走 2、3 步')]) : desk ? [$t('{0}。復活費 {1} 這時收', noMore(up), fee)] : [noMore(up), $t('復活費 {0} 這時收', fee)], on: cover }, { t: $t('看那一刻的價格，只有兩種結果'), p: [], on: cover }];
    if (!none) { a.note = v.at === 'sheet' ? $t('入場價不變，仍可能再虧##sheet') : $t('入場價不變，仍可能再虧'); b.note = desk ? $t('相等也算這邊。最多共虧 {0}', max) : $t('最多共虧 {0}', max); }
    if (!cover) a.dim = b.dim = 1; // 這兩種結果都不會發生
    if (!cover) m.split = v.held ? $t('這筆沒有加插針復活，不會走下面兩步') : $t('加選插針復活，才有下面兩步');
    m.plain = !cover; return m;
  }
  const s1 = { t: desk ? $t('{0} 碰到止損 {1}', hm(v.trigAt), S) : $t('{0} 碰到止損', hm(v.trigAt)), p: desk ? [] : [moveTo(up, S)], ok: 1, on: 1 }; m.s = [s1];
  if (v.st === 'wait') {
    m.badge = $t('結果未定，不是預測'); s1.p.push(desk ? $t('虧損鎖在 {0}，等待中不會變多', usd(v.lock)) : $t('虧損鎖在 {0}', usd(v.lock)));
    m.s.push({ t: $t('等 15 分鐘'), time: dur(v.left), p: [v.left > 0 ? $t('{0} 判定', hm(v.due)) : $t('等第一個有效價格')], on: 1, cur: 1 }, { t: $t('看那一刻的價格，只有兩種結果'), p: [] });
    a.note = $t('入場價不變'); b.note = $t('剛好相等也算這邊');
    if (v.cur) { const g = v.side * shownGap(v.cur, v.stop), c = g > 0 ? a : b, d = px(Math.abs(g)); c.cur = 1; c.note = g ? (v.stale ? $t('最後價格在這邊，差 {0}', d) : desk ? $t('現在在這邊，差 {0}。還會變', d) : $t('現在在這邊，差 {0}', d)) : v.stale ? $t('最後價格在這邊，剛好相等') : $t('現在在這邊，剛好相等'); }
    return m;
  }
  s1.p.push($t('當時虧損鎖在 {0}', usd(v.lock))); const won = v.st === 'back', c = won ? a : b, d = won ? b : a; c.hit = 1; d.dim = 1; d.note = $t('沒有發生');
  if (v.gaveUp) { m.badge = $t('已結束'); m.s.push({ t: $t('沒有等滿'), p: [$t('{0} 你放棄等待', hm(v.endAt))], ok: 1, on: 1 }, { t: $t('沒有走到判定'), p: [] }); }
  else { const g = shownGap(v.judge.px, v.stop), gp = px(Math.abs(g)); m.s.push({ t: $t('等滿 15 分鐘'), p: lateBy(v.due, v.judge.t) ? [$t('{0} 到期，{1} 才拿到有效價格', hmd(v.due, v.trigAt), hmd(v.judge.t, v.trigAt)), $t('判定價 {0}', px(v.judge.px))] : [$t('{0} 的價格是 {1}', hm(v.judge.t), px(v.judge.px))], ok: 1, on: 1 }, { t: g > 0 ? $t('判定價高於止損 {0}', gp) : g < 0 ? $t('判定價低於止損 {0}', gp) : $t('判定價等於止損價'), p: [], on: 1 }); }
  if (won) c.note = v.again ? $t('之後再碰止損，已結束。這筆共虧 {0}', usd(v.total)) : desk ? $t('入場價 {0}，沒變。仍可能再虧，再碰到止損就直接結束', px(v.entry)) : $t('入場價 {0}', px(v.entry));
  else c.note = desk ? $t('這筆共虧 {0}，含手續費和復活費', usd(v.total)) : $t('這筆共虧 {0}', usd(v.total));
  m.say = $t('{0}，{1}。', v.gaveUp ? $t('你放棄等待') : m.s[2].t, c.name); return m;
}

const mini = (over, acc) => `<svg class="mini" viewBox="0 0 38 26" aria-hidden="true"><path d="M1 13H37" stroke-dasharray="4 3"/><circle cx="19" cy="${over ? 5 : 21}" r="4"${acc ? ' class="acc"' : ''}/></svg>`;
const TICK = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 8.5l3 3 6-7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
export function stepsHtml(v) {
  const m = stepsModel(v), up = v.side > 0;
  const li = (s, i) => `<li class="stp${i + 1}${s.on ? ' on' : ''}${s.ok ? ' ok' : ''}${s.cur ? ' cur' : ''}" data-v="s${i + 1}"><i class="n">${s.ok ? TICK + `<span class="sr">${$t('完成')}</span>` : i + 1}</i><div><b class="t">${s.t}</b>${s.time ? `<strong class="time" role="timer" aria-live="off">${s.time}</strong>` : ''}${s.p.map((x) => `<p>${x}</p>`).join('')}</div></li>`;
  const card = (r, k, over) => `<div class="rcd ${k}${r.cur ? ' cur' : ''}${r.hit ? ' hit' : ''}${r.dim ? ' dim' : ''}" data-v="rc-${k}">${mini(over, k === 'a')}<span class="cond">${r.cond}</span><b class="nm">${r.name}</b>${r.note ? `<p>${r.note}</p>` : ''}</div>`;
  return `<section class="stp at-${v.at} st-${v.st}${m.plain ? ' plain' : ''}${m.sub ? '' : ' nosub'}" data-v="steps" aria-label="${m.title}"><div class="sh" data-v="sh"><h2>${m.title}</h2><span class="bdg">${m.badge}</span>${m.sub ? `<p class="sub">${m.sub}</p>` : ''}</div>
    <ol data-v="ol">${li(m.s[0], 0)}${m.split && v.at === 'desk' ? `<li class="split" data-v="split"><span>${m.split}</span></li>` : ''}${li(m.s[1], 1)}${li(m.s[2], 2)}</ol>
    <div class="res" data-v="res">${card(m.a, 'a', up)}${card(m.b, 'b', !up)}</div><p class="sr" role="status" data-v="say">${m.say}</p></section>`;
}
/** 已經有倉位時，把倉位換成元件要的內容。st 不是 wait／revived／ended 就回 null。 */
export function stepsOf(p, st, { at, cur, now, wait, total, stale }) {
  const c = p.cover, base = { at, side: p.side, mkt: p.mkt, notional: p.qty * p.entry, stop: p.stop, entry: p.entry, lock: Math.max(0, p.side * p.qty * (p.entry - p.stop)), cur, stale, trigAt: c?.trigAt, due: c?.trigAt + wait, judge: c?.judge, total };
  if (st === 'wait') return { ...base, st: 'wait', left: Math.max(0, c.trigAt + wait - now) };
  if (st === 'revived') return { ...base, st: 'back' };
  return st === 'ended' ? { ...base, st: p.why === 'secondStop' ? 'back' : 'end', again: p.why === 'secondStop', gaveUp: p.why === 'gaveUp', endAt: p.closedAt } : null;
}
/** 還沒碰到止損：由下單內容或持倉算出元件。v 是下單欄位或持倉，rate 是目前費率，cur 是現價。 */
export function planHtml({ at, v, rate, cur, cover, held, stale }) {
  if (!v.stop || !(v.notional > 0)) { const t = $t('碰到止損會怎樣'); return `<section class="stp at-${at}" data-v="steps" aria-label="${t}"><div class="sh"><h2>${t}</h2><span class="bdg">${$t('示意，不是走勢預測')}</span><p class="sub">${v.stop ? $t('請輸入金額') : v.type === 'lim' ? $t('請輸入限價') : $t('等待有效價格')}</p></div></section>`; }
  const w = compare(v, held ? rate : feeCap(v, rate)); return stepsHtml({ at, st: 'new', side: v.side, mkt: v.mkt, notional: v.notional, stop: v.stop, cur: v.type === 'lim' ? v.base : cur, lock: w.plain.stopLoss, fee: w.cover?.reviveFee, plainMax: w.plain.total, coverMax: w.cover?.total, dist: pct(v.dist, 1), cover, held, stale });
}
export const planOfPos = (p) => ({ side: p.side, mkt: p.mkt, notional: p.qty * p.entry, stop: p.stop, base: p.entry, dist: Math.abs(p.stop / p.entry - 1) });
/** 等待判定、倉位還你、已結束的標題、說明與數字。l 是 ledger 算好的帳目，cur 是現價，data 是近期回放統計。 */
export function judgeOf(p, st, { cur, now, wait, l, data, stale }) {
  const k = p.cover, up = p.side > 0, S = px(p.stop);
  if (st === 'wait') {
    const g = cur ? shownGap(cur, p.stop) : null, due = k.trigAt + wait, where = g * p.side > 0 ? BACK() : END(), d = px(Math.abs(g ?? 0));
    const when = due > now ? $t('{0} 起第一個有效價格才算數', hm(due)) : $t('等第一個有效價格');
    return { hl: g === null ? $t('等待有效價格') : stale ? (g > 0 ? $t('最後價格高於止損 {0}，落在「{1}」', d, where) : g < 0 ? $t('最後價格低於止損 {0}，落在「{1}」', d, where) : $t('最後價格剛好等於止損價，落在「{0}」', where)) : g > 0 ? $t('現在高於止損 {0}，落在「{1}」', d, where) : g < 0 ? $t('現在低於止損 {0}，落在「{1}」', d, where) : $t('現在剛好等於止損價，落在「{0}」', where),
      sub: up ? $t('還會變。{0}：高於 {1}，倉位還你；沒有高於，以止損價結束。', when, S) : $t('還會變。{0}：低於 {1}，倉位還你；沒有低於，以止損價結束。', when, S), nums: [[$t('已鎖定虧損'), signed(-Math.max(0, p.side * p.qty * (p.entry - p.stop))), 'down'], [$t('已收復活費，不退'), usd(k.feePaid)], [$t('等待中##label'), $t('不會強平')]] };
  }
  if (st === 'revived') { const u = cur ? p.side * p.qty * (cur - p.entry) : null; return { hl: $t('倉位已還你，止損仍在 {0}', S), sub: `<b>${$t('復活後仍可能再虧')}</b>${data?.revived >= 5 ? $t('：{0}。再碰到就直接結束，不會再復活。', retouchNote(data)) : $t('：再碰到就直接結束，不會再復活。')}`, nums: [[$t('入場價，沒變'), px(p.entry)], [$t('目前未實現'), u === null ? $t('等待價格') : signed(u), u >= .005 ? 'up' : u <= -.005 ? 'down' : ''], [$t('已收復活費，不退'), usd(k.feePaid)]] }; }
  const again = p.why === 'secondStop', gave = p.why === 'gaveUp', late = !gave && !again && lateBy(k.trigAt + wait, k.judge.t), J = k.judge ? px(k.judge.px) : '';
  return { hl: again ? $t('復活後再碰止損，以 {0} 結束', S) : gave ? $t('你放棄等待，以 {0} 結束', S) : $t('沒有復活，以 {0} 結束', S),
    sub: again ? $t('{0} 復活，{1} 再碰到止損。這次復活沒有改變結果。', hm(k.revivedAt), hm(p.closedAt)) : gave ? $t('你在判定前選擇結束，復活費不退。') : late ? (up ? $t('{0} 的判定價是 {1}，沒有高於止損價。', hmd(k.judge.t, k.trigAt), J) : $t('{0} 的判定價是 {1}，沒有低於止損價。', hmd(k.judge.t, k.trigAt), J)) : up ? $t('15 分鐘後的價格是 {0}，沒有高於止損價。', J) : $t('15 分鐘後的價格是 {0}，沒有低於止損價。', J),
    nums: [[$t('止損虧損'), usd(l.move)], ...(l.cut ? [[$t('先前減倉損益'), signed(-l.cut)]] : []), [l.funding ? $t('手續費與資金費') : $t('開平倉手續費'), usd(l.fees)], [$t('復活費，不退'), usd(l.revive)], [$t('這筆共虧'), signed(-l.total), 'down']] };
}
export const TAG = live(() => ({ wait: $t('等待判定'), revived: $t('倉位已還你'), ended: $t('已結束') }));
