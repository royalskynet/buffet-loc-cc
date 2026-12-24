// Earn（SBLP 池、質押 stSBLP）與「我的資產」。手機與桌面共用同一份內容與狀態，只換排版。資料全部來自模擬引擎。
// data-e 是這個檔案的動作，data-a 是畫面原本的，data-g 是選單的；三種都由 phone.js、desk.js 轉過來。
import { P } from './core/params.js?v=10';
import { md, hm, dt, dn as dn0 } from './time.js?v=10';
import { strike, calc, yearOf, c2 as cent } from './model.js?v=10';
export { strike, calc, yearOf, dt };

const fx=(x,d=2)=>x.toLocaleString('en-US',{minimumFractionDigits:d,maximumFractionDigits:d}),fl=x=>Math.floor(x*100+1e-6)/100,LATE=60_000,esc=x=>String(x).replace(/[&<>"]/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[m]));
export const num=v=>{const n=+String(v??'').replace(/[,\s$]/g,'');return Number.isFinite(n)&&n>0?fl(n):0};
export const isLate=x=>x.due>0&&x.t-x.due>LATE;
export const left=ms=>{const m=Math.max(0,Math.ceil(ms/6e4)),d=m/1440|0,h=m%1440/60|0,n=m%60;return d?`${d} 天 ${h} 小時`:h?`${h} 小時 ${n} 分`:`${n} 分`};
const m2=x=>(x<=-.005?'−$':'$')+fx(Math.abs(x)),p4=x=>'$'+fx(x,4),LT='，網頁關閉期間到期，用恢復後第一個可確認的淨值';

/** 買賣與質押結果的提示文字；不是這類事件回傳 null。 */
export function lpToast(e){
 const late=isLate(e)?'（網頁關閉期間到期，用恢復後第一個可確認的淨值）':'';
 if(e.type==='lpIssued')return`SBLP 買入成交：${fx(e.shares)} 份，每份 ${p4(e.price)}${late}。`;
 if(e.type==='lpPaid')return e.amt>=.005||!e.partial?`SBLP 賣出付款 ${m2(e.amt)}${e.partial?'，錢不夠，其餘繼續排隊':''}${late}。`:null;
 if(e.type==='lpRefund')return`SBLP 買入沒有成交，已退回 ${m2(e.amt)}。`;
 if(e.type==='staked')return`已質押 ${fx(e.shares)} SBLP，換成 ${fx(e.st)} stSBLP。`;
 if(e.type==='unstaking')return`已送出解除質押，${dt(e.end)} 起可以領回 ${fx(e.shares)} SBLP。`;
 if(e.type==='claimed')return`已領回 ${fx(e.shares)} SBLP，現在可以賣出或再質押。`;
 if(e.type==='stakeReward')return`本週質押獎勵 ${fx(e.shares)} SBLP，分 7 天放入，由全部質押的人分。`;return null}

/** Earn 紀錄：每筆申請、成交、付款、質押各一列，由新到舊。 */
export function records(e,acct){
 const h=e.holding(acct),out=[],req=new Map(),ask=(x,n,d,v)=>{const r=req.get(x.id)??{t:x.at,n,d,v,sh:0};req.set(x.id,r);return r};
 for(const x of h.log){const late=isLate(x)?LT:'';
  if(x.k==='lpIssued'){ask(x,'申請買入',`等 ${dt(strike(x.at))} 的淨值`,m2(x.amt));out.push({t:x.t,n:'買入成交',d:`${fx(x.shares)} 份 SBLP，每份 ${p4(x.price)}${late}`,v:'−'+m2(x.amt)})}
  if(x.k==='lpRefund'){ask(x,'申請買入','',m2(x.amt));out.push({t:x.t,n:'買入退回',d:'池子沒有餘額，沒有成交',v:'+'+m2(x.amt)})}
  if(x.k==='lpPaid'){ask(x,'申請賣出','','').sh+=x.shares;out.push({t:x.t,n:'賣出付款'+(x.partial?'，部分':''),d:`${fx(x.shares)} 份 SBLP，每份 ${p4(x.price)}${late}`,v:'+'+m2(x.amt)})}
  if(x.k==='staked')out.push({t:x.t,n:'質押',d:`${fx(x.shares)} SBLP 換成 ${fx(x.st)} stSBLP`,v:''});
  if(x.k==='unstaking')out.push({t:x.t,n:'解除質押',d:`${fx(x.st)} stSBLP，30 天後領回 ${fx(x.shares)} SBLP`,v:''});
  if(x.k==='claimed')out.push({t:x.t,n:'領回 SBLP',d:`${fx(x.shares)} SBLP`,v:''})}
 for(const x of h.dep)ask(x,'申請買入',`等 ${dt(strike(x.at))} 的淨值`,m2(x.amt));for(const x of h.wd)ask(x,'申請賣出','','').sh+=x.shares;
 for(const{sh,...r}of req.values())out.push(sh?{...r,d:`${fx(sh)} 份，等下一個 08:00`}:r);
 return out.sort((a,b)=>b.t-a.t)}

/** c：app.js 的共用狀態。host（每次操作傳入）：{ o 目前視窗, nav(頁) }，手機與桌面各自實作。 */
export function createEarn(c){
const EM=c.EM,eng=()=>c.sim?.e,DK=()=>c.wide.matches,X={view:'pool',side:'buy',ss:'stk',tab:'perp',amt:null,sell:null,stk:null,ust:null,vol:1e6,sb:500,err:null};let L=null,from=null;
/** 每次畫面與操作前都重讀引擎；沒輸入過的欄位先帶建議值。 */
const sync=()=>{L=EM.make();for(const k in F){const m=F[k].max();if(X[k]===null&&m>0)X[k]=k==='amt'?Math.min(500,m):fl(m/2)}return L};
const IC={next:'<path d="m9 6 6 6-6 6"/>',x:'<path d="M6 6l12 12M18 6 6 18"/>'},i=(n,c='s')=>`<svg class="i ${c}" viewBox="0 0 24 24" aria-hidden="true">${IC[n]}</svg>`;
const sg=x=>x<=-.005?'−':x>=.005?'+':'',usd=(x,n=2)=>'$'+fx(Math.abs(x),n),pm=x=>sg(x)+usd(x),cl=x=>x<=-.005?'down':x>=.005?'up':'mut',qt=x=>fx(+x||0,2),px4=x=>'$'+fx(x,4),dn=t=>dn0(t,EM.NOW);
const LOGO={sb:'<circle cx="14" cy="14" r="14" fill="var(--accent-bg)"/><circle cx="14" cy="14" r="6.500" fill="none" stroke="var(--accent-text)" stroke-width="2"/><path d="M14 14V7.500M14 14l5.600 3.300" fill="none" stroke="var(--accent-text)" stroke-width="2" stroke-linecap="round"/>',st:'<circle cx="14" cy="14" r="14" fill="var(--accent-bg)"/><path d="M14 7.200 20.200 10.500 14 13.800 7.800 10.500zM7.800 14.200 14 17.500l6.200-3.300M7.800 17.800 14 21.100l6.200-3.300" fill="none" stroke="var(--accent-text)" stroke-width="1.900" stroke-linecap="round" stroke-linejoin="round"/>'};
const logo=k=>`<svg class="lo" viewBox="0 0 28 28" aria-hidden="true">${LOGO[k]}</svg>`;
const dl=(a,b,c='')=>`<div class="dl"><span>${a}</span><b class="${c}">${b}</b></div>`,A=()=>EM.acct(L),has=()=>EM.units(L)>0||L.dep.length>0;
const nextPay=()=>EM.strike(EM.NOW),RISK='插針復活的賠付也由你分攤，不保本';
const pick=(k,a,lb)=>`<div class="sgx sg0" role="radiogroup" aria-label="${lb}">${a.map(([v,n])=>`<button type="button" role="radio" aria-checked="${X[k]===v}" data-k="${k}-${v}" data-e="${k}:${v}"><span>${n}</span></button>`).join('')}</div>`;
/* ---- 收支圖：中間是零，左邊扣掉、右邊加進來 ---- */
const bar=(a,b,m,k='')=>{const p=v=>50+v/m*50,seg=(u,v,c)=>`<i class="${c}" style="left:${p(Math.min(u,v)).toFixed(2)}%;width:${Math.max(.6,Math.abs(v-u)/m*50).toFixed(2)}%"></i>`,inner=a*b>0?(Math.abs(a)<Math.abs(b)?a:b):0;let h='';
 if(a===b)h=a?seg(0,a,k||(a>0?'p':'n')):'';else if(inner){const o=inner===a?b:a;h=seg(0,inner,inner>0?'p':'n')+seg(inner,o,(o>0?'p':'n')+' may')}else h=seg(0,Math.min(a,b),'n may')+seg(0,Math.max(a,b),'p may');return`<span class="fb0">${h}</span>`};
const frow=(n,v,m,c='',d='')=>`<div class="fw ${c}"><span class="n">${n}${d?`<small>${d}</small>`:''}</span>${bar(v,v,m)}<b class="${cl(v)}">${pm(v)}</b></div>`;
const FN={btc:['BTC 市場','手續費','對沖誤差、壞帳'],eth:['ETH 市場','手續費','對沖誤差、壞帳'],rev:['插針復活','收到的復活費','付出的賠付']};
const flow=()=>{const r=EM.BK.map(k=>({k,a:EM.c2(L.bk[k].a),b:EM.c2(L.bk[k].b)})),tot=r.reduce((s,x)=>s+x.a+x.b,0),old=EM.c2(L.old),m=Math.max(.01,Math.abs(tot+old),...r.flatMap(x=>[x.a,-x.b]));return`<div class="flow flw3" role="group" aria-label="三部分損益，左邊是扣掉，右邊是加進來"><div class="fh0" aria-hidden="true"><span>扣掉</span><span>加進來</span></div>
${r.map(x=>frow(FN[x.k][0],x.a+x.b,m,'bk')+frow(FN[x.k][1],x.a,m,'sub')+frow(FN[x.k][2],x.b,m,'sub')).join('')}${Math.abs(old)>=.005?frow('合成一池以前',old,m,'bk','較早的紀錄，無法再細分'):''}${frow(Math.abs(old)>=.005?'合計':'三部分合計',tot+old,m,'tot')}</div>`};
const replay=()=>{const r=EM.R,m=12000,w=(n,a,b,t,c='')=>`<div class="fw ${c}"><span class="n">${n}</span>${bar(a,b,m)}<b>${t}</b></div>`,k=x=>fx(x,0);return`<div class="flow rp0"><div class="fh0" aria-hidden="true"><span>扣掉</span><span>加進來</span></div>${w('收到的復活費',r.rv[0],r.rv[1],`$${k(r.rv[0])}<br> 至 $${k(r.rv[1])}`)}${w('付出的復活賠付',-r.pay[0],-r.pay[1],`−$${k(r.pay[0])}<br> 至 −$${k(r.pay[1])}`)}${w('淨額',r.net[0],r.net[1],`<span class="down">−$317</span><br> 至 <span class="up">+$3,153</span>`,'ins tot')}</div>`};
const rpBox=()=>`<h3>插針復活不保證賺錢</h3><p class="cap">14 個月歷史行情重播，用 $25,000 單一池計算</p>${replay()}<p class="src">淺色是結果範圍。只換一個價格跳動的假設，同一批訂單就從賺變賠，所以毛利未證實。這不是池子的實際紀錄。</p>`;
const srcBox=()=>{const some=EM.BK.some(k=>Math.abs(L.bk[k].a)>=.005||Math.abs(L.bk[k].b)>=.005)||Math.abs(L.old)>=.005;return`<h3>三部分損益</h3>${some?`<p class="cap">${L.start?dt(L.start)+' ':'開始'}至今，只算這個瀏覽器裡的模擬交易。手續費已扣對沖成本與協議 25%，賠付含已售復活的預估</p>${flow()}${L.bk.rev.a+L.bk.rev.b<=-.005?`<p class="say0"><b>到目前為止，插針復活賠的比收的多。</b>${has()&&A().gain.cover>=.005?'虧損先由自有資金承擔。':''}自有資金用完後，會直接扣到 SBLP 的每份價格。</p>`:''}`:`<p class="cap">還沒有收支，從第一筆模擬交易開始累積</p><div class="three"><div><b>BTC 市場</b><span>交易手續費，減掉對沖誤差、跳空與壞帳。</span></div><div><b>ETH 市場</b><span>算法相同，分開記帳，方便查核。</span></div><div><b>插針復活</b><span>收到的復活費全部進池，賠付也全部由池子付。</span></div></div>`}<p class="src">三部分分開記帳，但共用同一筆資金。任何一部分虧損，都由全部持有人分攤。</p>`};
/* ---- 池子 ---- */
const strip=()=>`<div class="st3"><div>池子大小<b>${usd(EM.pool(L),0)}</b><small>${EM.ext(L)>.005?'自有資金加持有人':'目前全是自有資金'}</small></div><div>每份價格<b>${px4(L.px0)}</b><small>${L.at?isLate(L.at)?dt(L.at.t)+' 恢復後的淨值':dt(L.at.due)+' 淨值':'首次發行價'}</small></div><div>年化<b${L.year===null?' class="na"':''}>${L.year===null?'還不能算':(L.year<0?'−':'')+fx(Math.abs(L.year)*100,1)+'%'}</b><small>${L.year===null?'滿 7 天才算':'近 7 天換算，不代表未來'}</small></div></div>`;
const mineLine=()=>{if(!has())return'';const a=A();return`<button type="button" class="ml" data-e="go:earn"><span>${EM.units(L)?`你的 Earn 合計 <b>${usd(a.earn)}</b>`:`<b>${usd(a.dep)}</b> 等 ${dt(nextPay())} 買入`}</span><span class="lkx">看我的資產${i('next')}</span></button>`};
const split=(...a)=>`<div class="spl" aria-hidden="true">${a.filter(x=>x[1]>0).map(([c,v])=>`<i class="${c}" style="flex:${v}"></i>`).join('')}</div>`;
const lossBox=()=>`<h3>虧損先扣誰</h3><p class="cap">交易者的保證金與池子緩衝金先扣，再依下面順序。賺錢時按比例分。不保本。</p>${split(['s1',L.own],['s2',EM.ext(L)])}<div class="kv2"><div><i class="k s1"></i>先扣，自有資金<b>${usd(L.own)}</b></div><div><i class="k s2"></i>後扣，SBLP 持有人<b>${usd(EM.ext(L))}</b></div></div>`;
const whereBox=()=>`<h3>錢放在哪裡<span class="tg wa">計畫，尚未建立</span></h3><p class="cap">真實版的目標比例。資產由協議方控制。</p>${split(['s1',50],['s3',40],['s4',10])}<div class="kv2 k3">${EM.WHERE.map(([n,p],k)=>`<div><i class="k ${['s1','s3','s4'][k]}"></i>${n}<b>${p*100}%</b></div>`).join('')}</div><button type="button" class="lk2" data-g="sec:where">看每一處的規則${i('next')}</button>`;
const vz=x=>`${fx(x/1e4,0)} 萬`;
const cOut=()=>{const c=EM.calc(X.vol,X.sb,EM.pool(L));return`<div class="co"><span>手續費每月約分到</span><b class="${cl(c.tot)}">${pm(c.tot)}</b></div><p class="src">池子 ${usd(EM.pool(L)+X.sb,0)}，你占 ${fx(c.r*100,1)}%。月成交量 × 0.035%，協議抽 25%，再按占比分。沒算復活費與賠付，也沒扣對沖誤差、跳空、壞帳，實際可能更少或虧損。</p>`};
const rg=(k,n,v,lo,hi,st,t)=>`<div class="rg"><label for="r-${k}">${n}</label><b id="v-${k}">${t}</b><input id="r-${k}" type="range" min="${lo}" max="${hi}" step="${st}" value="${v}" style="--p:${(v-lo)/(hi-lo)*100}%"></div>`;
const calcBox=()=>`<h3>收益試算<span class="tg wa">假設，不是預測</span></h3><div class="cg"><div>${rg('vol','BTC 加 ETH 月成交量',X.vol,0,5e6,5e4,'$'+vz(X.vol))}${rg('sb','你的 SBLP',X.sb,100,5000,100,usd(X.sb,0))}</div><div id="cout">${cOut()}</div></div>`;
const rules=()=>`<h3>買賣規則</h3><ul class="ul0"><li><b>買入</b>先排隊，到下一個台北時間 08:00，按當時淨值換成份額。</li><li><b>賣出</b>隨時可以申請，下一個 08:00 按當天淨值付款。沒有最短持有時間。</li><li>池子可用的錢不夠時，按比例分批付。</li><li>送出後不能取消。等待期間仍然承擔盈虧。</li><li>系統暫停或對帳凍結時，不能買賣。</li></ul>`;
const pauseBar=()=>L.paused?`<p class="ps0" role="status"><b>目前暫停買賣</b>對帳完成後恢復，已排隊的申請順延到恢復後的第一個 08:00。</p>`:'';
/* ---- 四張表單：買入、賣出、質押、解除質押 ---- */
const chips=(max,cur,k)=>`<div class="chips c3" role="group" aria-label="快速選擇">${[[.25,'25%'],[.5,'50%'],[1,'全部']].map(([f,n])=>{const v=Math.floor(max*f*100+1e-6)/100;return`<button type="button" aria-pressed="${max>0&&Math.abs(v-cur)<.005}" data-e="${k}:${v}"${max>0?'':' disabled'}><span>${n}</span></button>`}).join('')}</div>`;
const F={amt:{id:'eamt',lb:'金額',u:'模擬 USDC',max:()=>fl(eng().account(c.ME).free),mn:'可用餘額',f:usd,over:v=>`超過可用餘額 ${usd(v)}。`,no:'請輸入金額。'},
sell:{id:'esh',lb:'份數',u:'SBLP',max:()=>fl(A().free),mn:'可賣',f:v=>qt(v)+' 份',over:v=>`最多可賣 ${qt(v)} 份。`,no:'請輸入份數。'},
stk:{id:'estk',lb:'數量',u:'SBLP',max:()=>fl(A().free),mn:'可質押',f:v=>qt(v)+' SBLP',over:v=>`最多可質押 ${qt(v)} SBLP。`,no:'請輸入數量。'},
ust:{id:'euns',lb:'數量',u:'stSBLP',max:()=>fl(L.st),mn:'質押中',f:v=>qt(v)+' stSBLP',over:v=>`最多可解除 ${qt(v)} stSBLP。`,no:'請輸入數量。'}},fl=x=>Math.floor(x*100+1e-6)/100;
const err=k=>{const f=F[k],m=f.max();return L.paused&&(k==='amt'||k==='sell')?'目前暫停買賣。':!(X[k]>0)?f.no:X[k]>m+.0001?f.over(m):''};
const inp=k=>{const f=F[k],e=err(k),p=L.paused&&(k==='amt'||k==='sell');return`<div class="fld${e&&!p?' er':''}"><label for="${f.id}">${f.lb}</label><input id="${f.id}" inputmode="decimal" autocomplete="off" value="${X[k]?fx(X[k],X[k]%1?2:0):''}" aria-describedby="${f.id}e"><span>${f.u}</span></div><div class="av0"><span>${f.mn} ${f.f(f.max())}</span><span class="down" id="${f.id}e" role="alert">${p?'':e}</span></div>${chips(f.max(),X[k],'set-'+k)}`};
const stTo=()=>X.stk/L.rate,unTo=()=>X.ust*L.rate;
const body={amt:()=>inp('amt')+`<div class="lst">${dl('預估拿到',`約 ${qt(X.amt/L.px)} 份 SBLP`)}${dl('預估價格',L.held?px4(L.px):'$1.0000，首次發行價')}${dl('成交時間',`下一個 08:00，${dt(nextPay())}`)}</div><p class="rk">${RISK}</p>`,
sell:()=>inp('sell')+`<div class="lst">${dl('預估拿回',`約 ${usd(X.sell*L.px)}`)}${dl('預估價格',px4(L.px))}${dl('付款時間',`下一個 08:00，${dt(nextPay())}`)}</div><p class="src">等付款時仍承擔盈虧，金額看當天淨值。</p>`,
stk:()=>inp('stk')+`<div class="lst">${dl('換成',`${qt(stTo())} stSBLP`)}${dl('現在可換回',`${qt(X.stk)} SBLP`)}${dl('想拿回來',"先解除質押，等 30 天")}</div><p class="rk">SBLP 的漲跌仍由你承擔，沒有手續費收入就不成長</p>`,
ust:()=>inp('ust')+`<div class="lst">${dl('滿期領回',`${qt(unTo())} SBLP`)}${dl('可領回時間',dn(EM.NOW+EM.WAIT))}</div><p class="src">送出後數量就固定，不再成長，也不計入代理資格。</p>`};
const BT={amt:['買入 SBLP','econf'],sell:['賣出 SBLP','sconf'],stk:['質押 SBLP','kconf'],ust:['解除質押','uconf']};
const goBtn=(k,t)=>{const p=L.paused&&(k==='amt'||k==='sell');return`<button type="button" class="cta neu" data-e="next:${k}"${err(k)?' disabled':''}>${p?'目前暫停買賣':t||BT[k][0]}</button>`};
const li=a=>`<ul class="ul0 imp0">${a.filter(Boolean).map(([b,t])=>`<li><b>${b}</b>${t}</li>`).join('')}</ul>`;
const cf=(a,b,c,d,e,f)=>`<div class="cf"><div><small>${a}</small><b>${b}</b><small>${c}</small></div><div><small>${d}</small><b>${e}</b><small>${f}</small></div></div>`;
const conf={amt:()=>{const c2=EM.cap(L,X.amt),o=EM.cap(L),n=Math.max(0,...['BTC','ETH'].map(m=>eng().room(c.ME,m).used));return cf('付出',usd(X.amt),'模擬 USDC','預估拿到','約 '+qt(X.amt/L.px),`份 SBLP<br>${dt(nextPay())} 成交`)+c.menu.confNote()+li([['插針復活的賠付也由你分攤。','BTC、ETH 與插針復活，任何一部分虧損都會扣到每份價格。'],['不保本。','收益未證實，拿回的錢可能比付出的少。'],['價格還不確定。','成交時才用當天淨值算，份數會跟預估不同。'],['送出後不能取消。','成交後隨時可以申請賣出，下一個 08:00 付款。'],EM.ext(L)>0?['你的倉位上限是池子的 2%，',`單一市場約 $${fx(c2,0)}。${n>c2?`你現在的倉位 $${fx(n,0)} 已超過，不會被平掉，但降到上限內才能再開新倉。`:''}`]:['你的倉位上限會降低。',`有外部持有人後，單一市場從池子的 4% 降為 2%，約 $${fx(o,0)} 降為 $${fx(c2,0)}。`]])},
sell:()=>cf('賣出',qt(X.sell),'份 SBLP','預估拿回','約 '+usd(X.sell*L.px),`模擬 USDC<br>${dt(nextPay())} 付款`)+li([['下一個 08:00 付款。',`按 ${dt(nextPay())} 的淨值算，實際金額可能更多或更少。`],['送出後不能取消。','等待期間仍承擔盈虧，也不能再質押這些份額。'],['錢不夠時會分批付。','當天申請的人按同樣比例先付，剩下的隔天 08:00 再付。']]),
stk:()=>cf('質押',qt(X.stk),'SBLP','拿到',qt(stTo()),'stSBLP，立即生效')+li([['想拿回來要等 30 天。','解除質押送出後不能取消。'],['沒有手續費收入就不成長。','獎勵只來自協議的手續費，不保證有，也不是固定利率。'],['SBLP 的漲跌仍由你承擔。','每份價格下跌，stSBLP 的價值也會跟著下跌。'],['stSBLP 不可轉讓，','目前也不能拿去抵押。']]),
ust:()=>cf('解除質押',qt(X.ust),'stSBLP','30 天後領回',qt(unTo()),`SBLP<br>${dn(EM.NOW+EM.WAIT)} 起`)+li([['送出後不能取消。','30 天從現在開始算，提早領回沒有辦法。'],['這 30 天不會成長，','但 SBLP 本身的漲跌仍由你承擔。'],['不計入代理資格。',`質押進度會從 ${EM.agent(A().ss,0).a.toFixed(1)}% 降到 ${EM.agent((L.st-X.ust)*L.rate*L.px,0).a.toFixed(1)}%。`],['池子虧損時，沒有質押的人可以比你早離開。','']])};
/* ---- 質押 ---- */
const steps=a=>`<div class="tl tn">${a.map(([n,t,on])=>`<div class="${on?'on':''}">${n}<b>${t}</b></div>`).join('')}</div>`;
const grows=()=>L.rw>0&&L.st>0;
const stStrip=()=>`<div class="st3"><div>1 stSBLP 可換回<b>${fx(L.rate,4)}</b><small>SBLP</small></div><div>本週獎勵<b${L.rw?'':' class="na"'}>${L.rw?qt(L.rw):'0'}</b><small>SBLP，全體合計</small></div><div>解除質押<b>30 天</b><small>期滿才能領回</small></div></div>`;
const weekBox=()=>{if(!L.rw)return`<h3>本週獎勵</h3><div class="ng0"><b>目前沒有成長</b><p>${!L.lw?'還沒有經過週一 08:00 的結算，所以沒有獎勵可以放入。':L.lw.fees>0?'上個週一 08:00 還沒有人質押，所以這週沒有放入獎勵。':'上週沒有手續費收入，所以這週沒有放入獎勵。'}有收入時，下一個週一 08:00 才會開始。</p></div>`;const p=Math.min(1,L.prog);return`<h3>本週獎勵</h3><p class="cap">上週市場手續費的 0.6%，換成 SBLP 後分 7 天逐秒放入</p><div class="cd"><b>${qt(L.rw)} SBLP</b><span>約 ${usd(L.rw*L.px)}，由全部質押的人按比例分</span></div><div class="pg0" role="img" aria-label="已放入 ${fx(p*100,1)}%"><i style="width:${p*100}%"></i></div><div class="pgl"><span>已放入 ${qt(L.rw*p)}（${fx(p*100,1)}%）</span><span>${md(L.wkB)} ${hm(L.wkB)} 放完</span></div><p class="src">下週有沒有獎勵，看這週有沒有手續費。這裡不換算年化。</p>`};
const mySt=()=>{const a=A();return L.st?`<h3>你的 stSBLP</h3><div class="cd"><b>${qt(L.st)} stSBLP</b><span>目前可換回 ${qt(L.st*L.rate)} SBLP，約 ${usd(a.ss)}</span></div><div class="gl">${grows()?dl('質押成長',`+${qt(L.st*(L.rate-1))} SBLP`,'up'):dl('質押成長','目前沒有成長')}${dl('代理質押進度',EM.agent(a.ss,0).a.toFixed(1)+'%')}</div><button type="button" class="lk2" data-g="pg:agent">看代理與邀請${i('next')}</button>`:`<h3>你的 stSBLP</h3><div class="no0 sm0"><b>還沒有質押</b><p>${L.sh?`你有 ${qt(fl(A().free))} SBLP 可以質押。`:'要先有 SBLP 才能質押。'}</p>${L.sh?'':`<button type="button" class="btn pri0" data-e="view:pool">去買 SBLP</button>`}</div>`};
const unCard=(x,n)=>{const e=x.end,ok=EM.NOW>=e,p=Math.min(1,(EM.NOW-x.at)/EM.WAIT);return`<section class="qc un0${ok?' ok':''}"><div class="ph"><b>${ok?'可以領回':'解除質押中'}</b><span class="sp"></span><b>${qt(x.sh)} SBLP</b></div><div class="cd" role="timer"><b>${ok?'30 天已滿':left(e-EM.NOW)}</b><span>${ok?'領回後才能賣出，或再質押':'後可以領回'}，現值 ${usd(x.sh*L.px)}</span></div><div class="pg0" role="img" aria-label="已等待 ${fx(p*100,0)}%"><i style="width:${p*100}%"></i></div>${steps([['申請',dn(x.at),1],['滿 30 天',dn(e),ok],['領回 SBLP',ok?'現在可以':'期滿後自己按',0]])}${ok?`<button type="button" class="cta neu" data-e="claim:${n}">領回 ${qt(x.sh)} SBLP</button>`:'<p class="src">這段期間不成長，不計入代理資格，SBLP 的漲跌仍由你承擔。不能取消。</p>'}</section>`};
const stRules=()=>`<h3>質押規則</h3><ul class="ul0"><li>獎勵由協議從自己的手續費撥出，不是另外印出來的。<b>沒有手續費收入就不成長。</b></li><li>stSBLP 不可轉讓，目前也不能抵押。</li><li>解除質押等 30 天，不能取消。期滿後要自己按領回。</li><li>領回的是 SBLP。要換回 USDC，再走一般賣出，下一個 08:00 付款。</li><li><b>池子虧損時，沒有質押的人可以先離開。</b>你要等滿 30 天。</li></ul>`;
const stFlow=()=>`<h3>從質押到拿回 USDC</h3><div class="mf mf1"><div class="fl0"><ol><li><b>質押</b><small>SBLP 換成 stSBLP</small></li><li><b>解除質押</b><small>等 30 天，不成長</small></li><li><b>領回 SBLP</b><small>再申請賣出</small></li><li><b>拿到 USDC</b><small>下一個 08:00</small></li></ol></div></div>`;
/* ---- 我的資產 ---- */
const parts=()=>{const a=A(),c=(n,v,d,k='')=>`<div class="${k}">${n}<b>${usd(v)}</b><small>${d}</small></div>`;return`<section class="as"><div class="tt"><span>模擬總資產</span><b>${usd(a.tot)}</b></div><div class="p4 p3x">${c('可用餘額',a.av,'可以交易或買 SBLP')}${c('合約保證金與未實現損益',a.ct,a.ps.length?a.ps.some(p=>p.status==='waiting')&&a.ps.length===1?'等待判定中，虧損已鎖定':`保證金 ${usd(a.mg)}，損益 <span class="${cl(a.pnl)}">${pm(a.pnl)}</span>${a.hold>=.005?`，預留 ${usd(a.hold)}`:''}`:a.ct>=.005?'掛單預留的保證金與費用':'沒有倉位')}${c('Earn 合計',a.earn,'SBLP、stSBLP、解除質押中、排隊中','w1x')}</div></section>`};
const wait=()=>A().ps.some(p=>p.status==='waiting'),nq=()=>L.dep.length+L.wd.length;
const atabs=n=>{return`<div class="tabs even at" role="tablist" aria-label="資產分類"><button type="button" role="tab" aria-selected="${X.tab==='perp'}" data-e="tab:perp">永續合約<span class="n">${n}</span>${wait()?'<i class="dt0"></i><span class="sr">有倉位等待判定</span>':''}</button><button type="button" role="tab" aria-selected="${X.tab==='earn'}" data-e="tab:earn">Earn${nq()?`<span class="n">${nq()} 筆排隊</span>`:''}</button></div>`};
const none=(t,d,b,k)=>`<div class="no0"><b>${t}</b><p>${d}</p><button type="button" class="btn pri0" data-a="${k}">${b}</button></div>`;
const qBuy=x=>EM.strike(x.at)<=EM.NOW?`<section class="qc"><div class="ph"><b>等待買入</b><span class="sp"></span><b>${usd(x.amt)}</b></div><div class="cd"><b>等待第一個可確認的淨值</b><span>約 ${qt(x.amt/L.px)} 份</span></div>${steps([['申請',dt(x.at),1],['按淨值成交','等行情恢復',0]])}<p class="src">08:00 已經過了。兩個行情來源都恢復後，用第一個可確認的淨值成交。</p></section>`:`<section class="qc"><div class="ph"><b>等待買入</b><span class="sp"></span><b>${usd(x.amt)}</b></div><div class="cd" role="timer"><b>${left(EM.strike(x.at)-EM.NOW)}</b><span>後成交，約 ${qt(x.amt/L.px)} 份</span></div>${steps([['申請',dt(x.at),1],['按淨值成交',dt(EM.strike(x.at)),0]])}<p class="src">成交時才知道確切價格。不能取消。</p></section>`;
const qSell=x=>{const v=EM.c2(x.sh*L.px),hold=L.paused?'<p class="src">目前暫停買賣，恢復後的第一個 08:00 才付款。</p>':'',B=nextPay();if(x.of){const paid=x.of-x.sh;return`<section class="qc"><div class="ph"><b>賣出，分批付款中</b><span class="sp"></span><b>${usd(v)}</b></div><div class="cd"><b>已付 ${usd(x.paid)}</b><span>還有 ${qt(x.sh)} 份等付款</span></div><div class="pg0" role="img" aria-label="已付 ${fx(paid/x.of*100,1)}%"><i style="width:${paid/x.of*100}%"></i></div><div class="pgl"><span>已付 ${qt(paid)} 份（${fx(paid/x.of*100,1)}%）</span><span>剩 ${qt(x.sh)} 份</span></div>${steps([['申請',dt(x.at),1],['第一批',dt(x.first),1],['下一批',dt(B),0]])}<p class="src">池子能付的錢不夠，所有申請的人按同樣比例先付。剩下的每天 08:00 再付，仍承擔盈虧。</p>${hold}</section>`}
 return`<section class="qc"><div class="ph"><b>等待賣出</b><span class="sp"></span><b>${usd(v)}</b></div><div class="cd" role="timer"><b>${left(B-EM.NOW)}</b><span>後付款，${qt(x.sh)} 份</span></div>${steps([['申請',dt(x.at),1],['按淨值付款',dt(B),0]])}<p class="src">付款時才知道確切金額，等待期間仍承擔盈虧。不能取消。錢不夠時會分批付。</p>${hold}</section>`};
const recs=()=>{const r=records(eng(),c.ME);return`<h3>Earn 紀錄</h3>${r.length?`<div class="rc">${r.map(x=>`<div><span><b>${x.n}</b><small>${x.d}</small></span><span class="r0"><b>${x.v}</b><small>${dt(x.t)}</small></span></div>`).join('')}</div>`:'<p class="q0">還沒有紀錄。</p>'}`};
const noE=()=>none('還沒有 SBLP','買入後，這裡會列出 SBLP、stSBLP、<br>解除質押與排隊中的金額。','看 Earn','nav:earn');
/* 四格加總＝Earn 合計；Earn 合計＋可用餘額＋合約＝總資產 */
const eSum=()=>{const a=A(),r=[['SBLP',a.sb,`${qt(a.free)} 份`,'s1'],['stSBLP',a.ss,L.st?`${qt(L.st)} stSBLP`:'沒有質押','s3'],['解除質押中',a.un,L.un.length?`${qt(EM.sum(L.un))} SBLP`:'沒有','s5x'],['排隊中',a.qu,a.owe>=.005?'含平倉後等待付款的錢':a.dep&&a.wd?'買入與賣出':a.dep?'等待買入':a.wd?'等待賣出':'沒有','s4']];return`<section class="pb es0"><div class="esh"><h3>Earn 合計</h3><b>${usd(a.earn)}</b></div>${split(...r.map(x=>[x[3],x[1]]))}<div class="es4">${r.map(([n,v,d,c])=>`<div><i class="k ${c}"></i><span>${n}<small>${d}</small></span><b class="${v?'':'mut'}">${usd(v)}</b></div>`).join('')}</div></section>`};
const gBox=()=>{const g=A().gain;return EM.units(L)?`<section class="pb"><h3>累計損益</h3><div class="gl g0">${dl(L.sold?'合計，含已賣出':'合計',pm(g.g),cl(g.g)+' tt1')}${dl('BTC 市場',pm(g.btc),cl(g.btc))}${dl('ETH 市場',pm(g.eth),cl(g.eth))}${dl('插針復活',pm(g.rev),cl(g.rev))}${g.cover>=.005?dl('自有資金先承擔',pm(g.cover)):''}${Math.abs(g.real)>=.005?dl('已賣出的部分',pm(g.real),cl(g.real)):''}${L.st?dl('質押成長',g.grow>=.005?pm(g.grow):'目前沒有成長',cl(g.grow)):''}</div></section>`:''};
const sbBox=()=>L.sh?`<section class="pb"><div class="pbh">${logo('sb')}<b>SBLP</b><span class="sp"></span><b>${usd(A().sb)}</b></div><div class="kv"><div>可用份數<b>${qt(A().free)}</b></div><div>每份價格<b>${px4(L.px)}</b></div></div><div class="btns"><button type="button" class="btn" data-e="open:esell"${A().free>0&&!L.paused?'':' disabled'}>賣出</button><button type="button" class="btn" data-e="open:stk"${A().free>0?'':' disabled'}>質押</button><button type="button" class="btn" data-e="more">再買入</button></div></section>`:'';
const stBox=()=>L.st?`<section class="pb"><div class="pbh">${logo('st')}<b>stSBLP</b><span class="sp"></span><b>${usd(A().ss)}</b></div><div class="kv"><div>數量<b>${qt(L.st)}</b></div><div>可換回<b>${qt(L.st*L.rate)} SBLP</b></div></div><div class="btns"><button type="button" class="btn" data-e="open:ust">解除質押</button><button type="button" class="btn" data-e="view:stake">看質押</button></div></section>`:'';
const qs=()=>L.un.map(unCard).join('')+L.wd.map(qSell).join('')+L.dep.map(qBuy).join('');
const mEarn=()=>!has()?noE():eSum()+qs()+sbBox()+stBox()+gBox()+recs();
const dEarn=()=>!has()?`<section class="pn">${noE()}</section>`:`<div class="gr g57"><div class="stk">${[eSum(),sbBox(),stBox(),gBox()].filter(Boolean).map(x=>`<div class="pn">${x}</div>`).join('')}</div><div class="stk">${qs()?`<div class="pn qs0"><h3>進行中</h3>${qs()}</div>`:''}<section class="pn">${recs()}</section></div></div>`;
/* ---- 頁面 ---- */
const etabs=()=>`<div class="tabs even at et0" role="tablist" aria-label="Earn">${[['pool','SBLP 池'],['stake','質押 stSBLP']].map(([k,n])=>`<button type="button" role="tab" aria-selected="${X.view===k}" data-e="view:${k}">${n}</button>`).join('')}</div>`;
const HD={pool:['用一份 SBLP 參與整個池子','BTC、ETH 與插針復活在同一個池。賺或賠都反映在每份價格，不用另外領取。'],stake:['質押 SBLP，換成 stSBLP','協議有手續費收入時，每 1 stSBLP 能換回的 SBLP 會變多。沒有收入就不變。']};
const hd=()=>`<h2>${HD[X.view][0]}</h2><p class="${DK()?'ld':'lead'}">${HD[X.view][1]}</p>`;
const pn=(x,c='')=>`<section class="pn ${c}">${x}</section>`;
const side=()=>{const p=X.view==='pool',k=p?(X.side==='buy'?'amt':'sell'):X.ss,no=k==='sell'&&!L.sh?['還沒有可以賣的 SBLP','買入成交後，隨時可以申請賣出。']:k==='stk'&&!L.sh?['要先有 SBLP','買入成交後，就能在這裡質押。']:k==='ust'&&!L.st?['沒有質押中的 stSBLP','質押後，才能在這裡解除。']:null;return`<aside class="pn buy" aria-label="${p?'買賣 SBLP':'質押與解除質押'}"><div class="bh0">${p?pick('side',[['buy','買入'],['sell','賣出']],'買入或賣出'):pick('ss',[['stk','質押'],['ust','解除質押']],'質押或解除')}<span class="tg sm">模擬</span></div>${no?`<div class="no0 sm0"><b>${no[0]}</b><p>${no[1]}</p></div>`:(p?pauseBar():'')+body[k]()+goBtn(k)}</aside>`};
const dPool=()=>`<div class="stk">${mineLine()}${pn(c.menu.trust()+strip())}${pn(srcBox())}<div class="gr g2x">${pn(lossBox())}${pn(whereBox())}</div>${pn(calcBox())}${pn(rpBox())}${pn(rules())}${c.menu.flow()}${c.menu.earnFaq()}</div>`;
const dStake=()=>`<div class="stk">${pn(stStrip())}${L.un.length?pn(L.un.map(unCard).join(''),'qs0'):''}<div class="gr g2x">${pn(mySt())}${pn(weekBox())}</div>${pn(stFlow())}${pn(stRules())}</div>`;
const ebar=()=>X.view==='pool'?`<div class="ebar"><p class="rk">${RISK}</p><div class="b2x">${L.sh?`<button type="button" class="cta ln" data-e="open:esell"${L.paused?' disabled':''}>賣出</button>`:''}<button type="button" class="cta neu" data-e="open:ebuy"${L.paused?' disabled':''}>${L.paused?'目前暫停買賣':'買入 SBLP'}</button></div></div>`:L.sh||L.st?`<div class="ebar"><div class="b2x">${L.st?'<button type="button" class="cta ln" data-e="open:ust">解除質押</button>':''}<button type="button" class="cta neu" data-e="open:stk"${A().free>0?'':' disabled'}>質押 SBLP</button></div></div>`:'';
const earnHtml=()=>DK()?`<div class="in er0 u0">${etabs()}${hd()}<div class="gr gb">${X.view==='pool'?dPool():dStake()}${side()}</div></div>`
:`<div class="page er0 u0">${etabs()}${hd()}${X.view==='pool'?`${pauseBar()}${mineLine()}${c.menu.trust()}${strip()}${srcBox()}${lossBox()}${whereBox()}<div id="calc">${calcBox()}</div>${rpBox()}${rules()}${c.menu.flow()}${c.menu.earnFaq()}`:`${stStrip()}${L.un.map(unCard).join('')}${mySt()}${weekBox()}${stFlow()}${stRules()}`}${c.menu.foot()}</div>${ebar()}`;
const assetsHtml=(n,pos)=>{const p=()=>typeof pos==='function'?pos():pos;return DK()?`<h2>我的資產</h2>${parts()}${atabs(n)}${X.tab==='perp'?p():dEarn()}`:`<div class="page as0 u0" data-v="assets"><h2 class="sr">我的資產</h2>${parts()}${atabs(n)}${X.tab==='perp'?p():mEarn()}</div>`};
const wrap=(o,t,b,ft0)=>{const ft=(X.err?`<p class="why bad" role="alert">${esc(X.err)}</p>`:'')+ft0;return DK()?`<div class="mask dim" data-v="mk-${o}"><section class="dlg er0 u0" data-v="o-${o}" tabindex="-1" role="dialog" aria-modal="true" aria-label="${t}"><h2>${t}</h2>${b}${ft}</section></div>`:`<div class="scrim" data-v="scr-${o}" data-a="o:"></div><section class="sheet er0 u0" data-v="o-${o}" tabindex="-1" role="dialog" aria-modal="true" aria-label="${t}"><div class="sh"><h2>${t}</h2><button type="button" class="x" data-a="o:" aria-label="關閉">${i('x','')}</button></div>${b}${ft}</section>`};
const two=(no,na,ok,act,dis='')=>`<div class="btns b2"><button type="button" class="btn" data-a="${na}">${no}</button><button type="button" class="btn pri0" data-e="${act}"${dis}>${ok}</button></div>`;
const OV={ebuy:'amt',esell:'sell',stk:'stk',ust:'ust'},CV={econf:['amt','確認買入','ebuy',()=>`確認買入 ${usd(X.amt)}`],sconf:['sell','確認賣出','esell',()=>`確認賣出 ${qt(X.sell)} 份`],kconf:['stk','確認質押','stk',()=>`確認質押 ${qt(X.stk)}`],uconf:['ust','確認解除質押','ust',()=>'確認解除質押']};
const dialogHtml=o=>{if(OV[o]){const k=OV[o];return wrap(o,BT[k][0],(k==='amt'||k==='sell'?pauseBar():'')+body[k](),goBtn(k,'下一步，確認'))}if(CV[o]){const[k,t,b,y]=CV[o];return wrap(o,t,conf[k](),two(DK()&&!from?'返回':'上一步',DK()&&!from?'o:':'o:'+b,y(),'do:'+k,err(k)?' disabled':''))}return''};
const off=t=>`<div class="no0"><b>模擬帳戶還沒準備好</b><p>${esc(t)}</p></div>`,wait0=()=>c.notice||'正在啟動模擬帳戶。';
const FULL={sell:()=>A().free,stk:()=>A().free,ust:()=>L.st},CMD={amt:v=>({type:'lpBuy',amt:v}),sell:v=>({type:'lpSell',shares:v}),stk:v=>({type:'stake',shares:v}),ust:v=>({type:'unstake',st:v})};
const run=k=>{const v=FULL[k]&&X[k]>=F[k].max()-.001?FULL[k]():X[k];return c.run(CMD[k](v))};
/** 回傳 true 代表有處理。 */
function act(cmd,host){
 const[k,v]=cmd.split(':');if(!eng())return false;sync();
 if(k==='go'){X.tab=v;host.o=null;host.nav('assets')}else if(k==='tab')X.tab=v;else if(k==='view'){X.view=v;host.o=null;host.nav('earn')}
 else if(k==='side'||k==='ss'){X[k]=v;X.err=null}else if(k.startsWith('set-')){X[k.slice(4)]=+v;X.err=null}
 else if(k==='open'){const f=OV[v];X.err=null;if(X[f]===null||!(X[f]<=F[f].max()+.0001))X[f]=f==='amt'?Math.min(500,F[f].max()):fl(F[f].max()/2);from=1;host.o=v}
 else if(k==='more'){X.view='pool';X.side='buy';host.o=null;host.nav('earn')}
 else if(k==='next'){if(err(v))return true;X.err=null;from=host.o;host.o=BT[v][1]}
 else if(k==='do'){if(err(v))return true;const r=run(v);if(!r?.ok){X.err=r?.reason??'沒有送出，請再試一次';return true}X[v]=null;X.err=null;host.o=null;if(v==='amt'||v==='sell'){X.tab='earn';host.nav('assets')}else{X.view='stake';host.nav('earn')}}
 else if(k==='claim'){const x=L.un[+v];if(x)c.run({type:'claim',un:x.id})}else return false;
 return true}
const byId=Object.fromEntries(Object.entries(F).map(([k,f])=>[f.id,k]));
function input(t){const id=t.id??'';if(byId[id]){const v=t.value.replace(/[^\d.,]/g,'');if(v!==t.value)t.value=v;X[byId[id]]=num(v);X.err=null;return true}if(/^r-(vol|sb)$/.test(id)){X[id.slice(2)]=+t.value;return true}return false}
return{X,OV:[...Object.keys(OV),...Object.keys(CV)],none,act,input,
 earn:()=>{if(!eng())return DK()?`<div class="er0 u0">${off(wait0())}</div>`:`<div class="page er0 u0" data-v="earn">${off(wait0())}</div>`;sync();return earnHtml()},
 assets:(_,n=0,pos='')=>{if(!eng())return DK()?`<h2>我的資產</h2>${off(wait0())}`:`<div class="page as0 u0" data-v="assets">${off(wait0())}</div>`;sync();return assetsHtml(n,pos)},
 dialog:o=>{if(!eng())return'';sync();return dialogHtml(o)},
 acct:()=>{if(!eng())return null;sync();return A()},lp:()=>eng()?sync():null,room:m=>eng()?.room(c.ME,m)??null,waits:()=>!!eng()&&(sync(),wait()),reset(){for(const k in F)X[k]=null;X.err=null;X.tab='perp'}}}
