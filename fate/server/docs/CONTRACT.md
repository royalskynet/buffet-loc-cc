# 命運接龍：介面契約

原則：**模型提議，伺服器裁定**。數值、骰子、扣血、扣法術位一律由伺服器算；模型只選技能、難度、寫故事、提議變化，伺服器夾限後才套用。玩家輸入永遠是資料，不是指令。全部文字用台灣繁體中文。純 ESM，無執行期依賴（`vendor/` 除外）。

## 檔案
- `src/worlds.js`：`export const WORLDS`（世界範本、商店、事件表、職業表）。
- `src/rules.js`：純函式，不碰網路、時間、資料庫。隨機一律用傳入的 `rng()`（0 ≤ x < 1）。
- `src/gm.js`：提示詞、免費池呼叫、JSON 解析與校正。
- `src/game.js`：`createGame({sql, fetch, now, rng, adminCode})`，回 `{handle(request) → Promise<Response>, idle() → Promise}`；`idle()` 等背景回合跑完，測試用。`sql(query, ...params)` 同步，回物件陣列。
- `src/worker.js`：Worker 進入點＋Durable Object `Hub`（全站一個），把 `ctx.storage.sql` 包成 `sql`。
- `dev.mjs`：`node:sqlite`＋`node:http` 的本機伺服器，也供應上一層的前端；`FAKE_GM=1` 時用假模型。
- 上一層 `fate/`：`index.html`、`app.js`、`app.css`。原生 JS，無建置。

## 世界 WORLDS[key]
key：`dnd`、`cyber`、`coc`、`custom`。
`{key, name, system, pitch, tone, opening, starts:[string], location, time, npcs:[{name,attitude,note}], factions:[{name,score}], archetypes:[{job,background}], races:[{name,trait}], attrs:[{key,name}], skills:[{key,name,attr,base?}], shop:[{name,price,fx,desc}], events:[string], currency}`
- `system`：`dnd`（dnd）、`free`（cyber、custom）、`coc`（coc）。
- 屬性 key：dnd/free 為 `str dex con int wis cha`（cyber 顯示名改為 體能 反應 體質 智力 直覺 魅力）；coc 為 `str con siz dex app int pow edu`。
- 技能 key 用英文小寫。dnd 18 項標準技能；cyber、custom 各 10–14 項；coc 14 項以上。
- `fx`：`heal`（回 2d4+2）、`cure`（除中毒與束縛）、`calm`（coc，SAN +1d4）、`slot`（回一個法術位）、`hit`（命中永久 +1，限買一次）、`ac`（AC 永久 +1，限買一次）、`none`。使用物品的 notice 寫出實際 HP、SAN、法術位或狀態變化；沒有變化寫「沒有產生效果」。
- `starts`：三個開場下一步，各 24 字內、動詞開頭、扣住該世界開場的人或物；custom 用三句通用下一步。

## 角色 Character
`{id, playerId, name, job, background, race, baseClass, level, xp, xpNext, attrs:{key:number}, skills:{key:number}, budget:{attrs, skills}, hp, maxHp, san, maxSan, ac, attack:{name,bonus,damage}, saves:[attrKey], slots:{now,max}, gold, inspiration, items:[{name,qty,fx?,align?}], features:[string], conditions:[string], align:{law,moral}, startAlign:{law,moral}, death:{ok,fail}, status:'alive'|'down'|'dead'|'insane', afterlife}`
- `align.law`：1 守序、0 中立、-1 混亂；`align.moral`：1 善良、0 中立、-1 邪惡。中央叫「絕對中立」，其餘例「守序善良」「中立善良」「守序中立」「混亂邪惡」。
- `budget`：dnd `{attrs:72, skills:0}`；free `{attrs:72, skills:300}`；coc `{attrs:440, skills:400}`。`skills` 存的是配點；coc 顯示值與檢定值＝`base + 配點`，上限 90。
- dnd 的 `skills` 只存熟練技能，值為 1。
- `conditions` 只能是：中毒、倒地、束縛、恐慌、魅惑、目盲、臨時瘋狂、神術衰弱。
- 非 coc 的 `san`、`maxSan` 為 null。coc 的 `san`、`maxSan` 等於 `attrs.pow`（上限 99）；讀取 `maxSan === pow * 5` 的舊角色時換算成新上限並保留已損失點數（最低 1，已歸零維持 0），不得重複換算。沒有法術的角色 `slots` 為 `{now:0,max:0}`。

## rules.js 匯出
- `modifier(score)` → `floor((score-10)/2)`；`alignName({law,moral})`。
- `buildCharacter({world, name, job, background, race, align, plan, rng})` → Character（沒有 id、playerId）。`plan` 是模型建議 `{baseClass, attrOrder:[key], attrs:{key:number}, skills:{key:number}|[key], gear:[string], features:[string], weapon}`，每一欄都可能缺漏或亂填；`plan` 為 null 也要能依職業關鍵字建出合理角色。
  - dnd/free 屬性是 15,14,13,12,10,8 的排列；coc 每項 30–80、5 的倍數、總和正好 440。free 技能每項 ≤80、總和正好 300；coc 配點每項 ≤70、總和正好 400。
  - dnd 有 12 種 `baseClass`，職業表決定屬性優先序、生命骰、AC、豁免、熟練技能（4 項）、1 級法術位、起始武器。例：矮人聖騎士＝力量 15、魅力 14、敏捷 8、AC 18、法術位 2、說服 +4。職業優先序蓋過 `plan.attrOrder` 的前兩名與最後一名。
  - 種族特性寫進 `features`，不加屬性。
- `skillBonus(world, char, skillKey)` → `{label, bonus, parts:[{name,value}]}`；dnd＝屬性調整＋熟練（+2，5 級起 +3）；free＝屬性調整＋`round(配點/20)`；coc 回 `{label, target, parts}`。
- `check(world, char, {skill, dc, level, adv, inspire, targetDc?, rng})` → Roll。`dc` 夾 5–25；coc 用 `level`：regular／hard（一半）／extreme（五分之一），`targetDc` 只供伺服器推骰保留原難度。`adv`：`none|adv|dis`；中毒、恐慌、束縛、目盲自動劣勢，與優勢互相抵銷。d20 出 20 必成功、1 必失敗；d100 出 1 必成功、96 以上且目標 <50 或 100 必失敗。`inspire` 為真且第一次失敗才重擲並扣一點靈感（Roll 帶 `inspired:true`）。
- `save(world, char, {attr, dc, adv, rng})` → Roll。
- `attack(world, attacker, defender, {rng, adv})` → Roll；扣防禦者 hp。天然 20 暴擊骰數加倍，1 大失敗。coc 的攻擊也用 d20＋`attack.bonus` 對 AC。
- `startCombat(party, foes, rng, system?)` → `{round:1, idx:0, order:[{id,name,side:'pc'|'foe',init}], foes:[{id,name,hp,maxHp,ac,dex,attack:{name,bonus,damage}}]}`；敵人最多 4 個，數值夾限（hp 4–40、ac 8–18、dex 20–90 預設 50、bonus 0–7、damage 只收 `XdY+Z` 且平均 ≤10）。coc 不擲先攻，`init` 直接依敏捷由高到低；其他系統維持 d20 先攻。
- `deathSave(char, rng)` → Roll；三次成功→穩定（hp 1、alive），三次失敗→dead 並寫 `afterlife`；天然 20 立刻 hp 1，天然 1 算兩次失敗。
- `damage(char, n)`、`heal(char, n)`：0 時轉 down 並清 death；從 0 回血轉 alive。`loseSan(char, n)` 只扣 SAN、歸零轉 insane；`sanLoss(char, n)` 是舊道具與陣營用的便利函式，單次 ≥5 加「臨時瘋狂」。
- `rest(world, char, 'short'|'long', rng)` → 說明字串；短休回一半 hp、一個法術位；長休全回、清狀態；coc 長休做技能成長（以 `char.marks` 記錄成功過的技能）。
- `gainXp(world, char, n)` → 升級訊息或 null。門檻 100、300、600、1000、1500，上限 6 級；升級加 maxHp，法術位隨級增加。
- `shiftAlign(char, {law, moral})` → `{from, to}` 名稱或 null；每軸每次最多 1 格。牧師與聖騎士離 `startAlign` 兩格以上（兩軸差距相加）加「神術衰弱」，法術位上限減 1；回到一格內解除。
- `afterlife(align)` → 九個外層位面之一。

### Roll
`{kind:'check'|'save'|'attack'|'death'|'initiative'|'san', actor, target?, label, die:'d20'|'d100', dice:[number], used:number, adv:'none'|'adv'|'dis', parts:[{name,value}], bonus, total, dc, success, crit:'hit'|'miss'|null, damage?, inspired?, reason?, skill?, level?, pushed?, horror?, loss?, sideEffect?}`
coc 檢定：`dc` 是要壓過的目標值，`total === used`，`success = used <= dc`。

## HTTP API
JSON。身分用標頭 `x-player: <10 碼代碼>`。錯誤：`{error:{code, message, wait?}}`，`message` 是友善繁中，`wait` 是秒數。代碼絕不出現在別人的回應裡。CORS 只放行 `https://buffet.loc.cc`、`https://www.buffet.loc.cc`、`http://127.0.0.1:8799`。
| 方法與路徑 | 內容 | 回應 |
|---|---|---|
| POST /api/player | `{name?}` 新玩家；`{code}` 還原 | `{player:{id,name,code}}` |
| POST /api/player/name | `{name}` | 同上 |
| GET /api/worlds | | `{worlds:[…]}` |
| GET /api/threads?sort=hot\|new | | `{threads:[Card], stats:{free, failed}}` |
| POST /api/threads | `{world, title?, open?, custom?:{name,tone,lore,opening}}` | `{thread:View}` |
| GET /api/threads/:id?rev=N | rev 相同 | `{unchanged:true, rev, watching}`，否則 `{thread:View}` |
| POST /api/threads/:id/characters | `{name, job, background, race?, align:{law,moral}}` | `{thread:View}`（同步等模型） |
| POST /api/threads/:id/turns | `{type:'action'\|'world', text, inspire?, push?, step?}` | 立刻回 `{thread:View}`，回合在背景跑 |
| POST /api/threads/:id/quick | `{op:'death'\|'aid'\|'short'\|'long'\|'buy'\|'sell'\|'use'\|'skip', item?, target?}` | `{thread:View}`，不用模型 |
| POST /api/threads/:id/like | 切換 | `{likes, liked}` |
| POST /api/threads/:id/manage | `{op:'open'\|'close'\|'end'\|'delete'\|'quest'}`，限團主或 adminCode | `{thread:View}` 或 `{deleted:true}` |

Card：`{id, title, world, worldName, pitch, owner, status:'active'|'ended', open, likes, liked, watching, players, turns, updatedAt}`
View：Card 加上 `{rev, mine:{owner:boolean, characterId:string|null}, custom, quest:null|PublicQuest, push:null|{turnId,skill}, lastStand:boolean, characters:[Character], state:{location,time,npcs,factions,hooks:[{text,done}],combat:null|Combat,log:[{by,text,at}],next:[string]}, turns:[Turn]（最近 60 筆，舊到新）, alignLog:[{name,from,to,reason,at}], epilogue:null|{title,lines:[string]}, limits:{minute,hour}（剩餘次數）}`。`push` 只給該角色的玩家看。`lastStand` 在自己的角色倒地且全隊沒有人站著時為 true，否則 false。`state` 不輸出內部委託資料；NPC 的 `place` 只供模型上下文使用，任何 API 回應都不得輸出。
Turn：`{id, type:'opening'|'quest'|'action'|'world'|'system'|'ending', by, characterId, step:boolean, text, status:'judging'|'narrating'|'done'|'failed', rolls:[Roll], verdict:null|{result:'accept'|'partial'|'twist'|'reject', reason}, narrative, notices:[{kind:'align'|'warn'|'level'|'gain'|'combat'|'death'|'event'|'manage', text}], engine, at}`；`step` 只在指定行動為 true。

## 委託
- 開團時立刻排入一個 `{type:'quest', by:'委託', status:'narrating', text:'有人上門求助'}` 回合，走同一條回合佇列；委託類型由伺服器用注入的 `rng` 從「陰謀調查／戰鬥／解謎／沒有陰謀」抽一種，只把抽到的一種交給模型。模型依當下世界產生真相、求助者、困擾、期限、段落、線索、NPC 與可行第一步；不得寫死任何一份委託內容。
- 結構不合格就換下一個模型：真相至少 2 句且合計 80 字、任一 truth 句不得連續 45 字以上沒有標點、求助至少 50 字、2–3 段且每段有 goal／done／至少 3 條 clues、NPC 與 starts 各至少 2 個，主要 goal 不得提到隱藏人物（名字出現在真相、未出現在求助、也不是求助者）；任一線索直接等於真相或把真相說破（與真相整段互相包含，或相鄰雙字組重疊達半數以上）也退件。
- 產生成功後內部存 `state.quest={kind,truth,giver,plea,goal,deadline,consequence,stages,endings,reward,stage:0,status:'open',raised:false,stageActs:0,silentStreak:0,known:[]}`；字串限長並轉台灣繁體。`consequence` 或 starts 提到隱藏人物時，前者存空字串、後者丟掉。NPC 併入 `state.npcs`（同名不重複且包含求助者），`state.next` 換成剩下的 starts，原本沒有地點才填入產生的地點。報酬：cyber 120、coc 40、其他 60。
- 委託回合完成時 `by` 換成求助者，敘事是求助者的話，另起一行寫每人報酬（數字與該世界 currency）和期限。產生失敗、逾時或重啟中斷時移除該回合，`quest` 為 null，不留失敗回合。
- `manage` 的 `op:'quest'` 讓沒有委託的舊團補產生；限團主或 adminCode、進行中、沒有委託、沒有正在產生，套用既有 GM 節流；已有委託回 409。不自動改舊團。
- PublicQuest：`{giver,plea,goal,deadline,reward,consequence,status,stage,total,stageGoal,step}`；stage 從 1 起算，reward 含加價。`step` 是目前段落的指定行動目標，`stageActs<2` 或委託不是 open 時為 null。truth、done、clues、endings、kind、stageActs、proof、spent、known、silentStreak、未到段落的 goal 與其他內部委託資料不得出現在任何進行中 API 回應；`stageActs`、`spent`、`known`、`silentStreak` 與 `state.facts` 是伺服器內部狀態，不對外。
- 有委託時，判定、敘事與世界指令提示詞都帶真相、目前段落 goal／done／clues、結局與 status；線索必須指向真相，不另編幕後黑手或改寫真相，不直接說破。委託 open 時每個完成的角色行動，敘事指示附上目前段落第一條「還沒揭露」（不在 `quest.known` 且近六回合故事沒出現）的 clue（「這次可以發現的線索」），成功失敗都給；該線索逐條和真相比對，等於真相或說破真相的線索跳過，不提示；舊團遇到這種線索也一樣跳過，不因此擋掉正常線索。線索一寫進故事就記進 `quest.known`（`{stage,text,turn}`，舊團視為空）並加一筆已確認事實。連續兩個完成行動都沒有新線索（模型沒把交給它的線索寫出來）時，由伺服器在故事補上一句「〈角色〉發現〈下一條未揭露線索〉。」並記成已知，成功失敗都一樣、同一條不重複；戰鬥中不補。原本「連敗才給線索」的規則已併入，不再單獨存在。敘事輸出可有 `quest:{stageDone,proof,raise,declined}`；`proof` 是 stageDone 為 true 時照抄本回合故事中證明完成條件的原句。委託 open 時每個完成行動讓 `stageActs` 加 1，推進後歸零，舊資料視為 0。只有角色行動、`stageDone===true`、該角色沒有失敗判定、`stageActs>=2`，且 `proof` 去掉標點與空白後至少 6 字並逐字出現在本回合 narrative，才推進或完成，一回合最多一段；最後一段還有活著敵人，或隊伍在該回合戰敗時，兩條路徑都不算完成。`raise===true`、這回合該角色有成功判定，且玩家文字真的談到報酬（報酬、酬勞、賞金、價錢、價碼、談價、加價、加錢、多給、錢或該世界貨幣名）時，報酬加 50%，一團一次。`declined` 是布林才切換 `declined/open`。推進與狀態改變要有 notice。
- 指定行動：`stageActs>=2` 時 `POST /turns` 可帶 `step:true`，伺服器把 text 換成目前段落 goal，並把回合綁定當時的段落與角色。指定行動只能是 action、角色必須 alive、不能同時 `push:true`（可同時 `inspire:true`）；同一段已有一筆 `judging/narrating` 指定行動時，第二筆收件回 409。出隊與模型判定回來後都重驗段落、角色與先攻資格；資格已變就把原回合記 failed、退節流，不降級成普通行動。指定行動不走 `stageDone/proof` 路徑，只在自己的非副作用判定沒有失敗時推進一段；敘事模型會收到該段 done，要求寫成做到。
- 最後一段完成時 status 變 `done`，每位沒死亡的角色各得一次報酬與 50 經驗並有 notice；之後不再推進或重發。

## 事實登記簿
- 內部存 `state.facts`，每筆 `{kind, text, by, turn}`：`confirmed`＝伺服器核准、`claim`＝NPC 說法（`by` 是誰說的）、`guess`＝玩家猜測。最多留 40 筆，滿了先丟舊的 `guess` 與 `claim`；舊團沒有這個欄位視為空陣列。`facts` 不對外，`view()` 不出現；還原回合時隨 `state` 快照一起退回。
- `confirmed` 只由伺服器寫：判定先定好的結果（judgment 的 `outcomes` 依成敗取一句）、指定行動完成（step 通過時該段 done）、已揭露的線索（線索一進故事就記一筆）與任務過段（推進或完成時）。
- 給模型的判定、敘事、世界指令與收尾提示詞都帶三個鍵：`已確認事實`、`NPC說法`、`玩家猜測`（值都是字串陣列）；系統提示寫明後兩種未經證實，不可寫成已發生。


## CoC 理智與推骰
- 判定輸出的 `horror` 為 `none|minor|major`；只有角色這次親眼面對恐怖才不是 `none`。`system==='coc'` 且不是 `none` 時，伺服器擲 d100，小於等於目前 SAN 為成功：minor 成功扣 0、失敗扣 1d4；major 成功扣 1、失敗扣 1d8。這個理智檢定是 `kind:'san'`、label「理智檢定」，一回合最多一次，不影響本次行動成敗、經驗或委託推進。
- 單次 SAN 扣 5 以上時，伺服器再擲一次智力（d100 ≤ `attrs.int`），通過才得到「臨時瘋狂」；這次是 `kind:'check'`、`sideEffect:'sanity-int'`、label 含「智力」。兩次擲骰都進 `turn.rolls` 並有 notice。模型的 `updates.self.san` 一律忽略。
- coc 推骰：角色最近一次完成的行動是失敗的技能檢定、目前不在戰鬥中、還沒推過時，該角色玩家的 `view.push` 為 `{turnId, skill}`（skill 是顯示技能名），否則 null。`POST /turns` 帶 `push:true` 且不符條件回 409；`push:true` 不能與 `step:true` 同送。推骰仍呼叫一次判定與一次敘事，但不論模型回什麼 kind，都用原本的技能與難度重擲，不能用靈感，Roll 帶 `pushed:true`。
- 推骰再失敗時，伺服器額外扣 1d3 HP，並把「推骰失敗」帶進敘事提示，要求寫出更嚴重的後果。原行動不可再推；之後做了別的行動就失去機會。機會由已保存的回合與骰子推得，重啟後仍正確。

## 結團收尾
- `manage` 的 `op:'end'` 立即回應，團 status 先變 `ended`；至少有一個完成的 action 或 world 回合時，另外排入 `{type:'ending', status:'narrating'}` 回合，走同一條佇列並只執行一次 `gm.writeEnding`。
- `writeEnding` 的提示帶入委託真相、endings、委託是否完成、前情與角色狀態，要求寫 200–500 字收場，並講明委託的原因、責任人、成敗與後果由伺服器在真相裡寫明，模型只寫事情結束之後的餘波與心情；模型故事不足 200 字，或說的委託結果和實際相反時，換下一個模型重寫，伺服器不補字；超過 500 字才截斷。伺服器再刪掉收尾故事中寫到原因、責任人或真相的句子（與真相整段互相包含或相鄰雙字組重疊達半數以上，或含原因／真相字樣如「因為、所以、導致、造成、來自、其實、無關、原因、真相」），刪完不足 80 字就整段改用保底收尾。有委託時，伺服器在截斷後的收尾故事後面接一段：換行加「事情的真相：」加 `quest.truth` 各句補齊句號後串接，這段不受 500 字截斷影響；沒有委託就不加。完成後 ending 回合為 done。有委託的團，模型空白、太短、逾時或出錯都一定有收尾，不看錯誤訊息的字決定：能由既有紀錄產生保底收尾就用保底完成；保底也無法產生（沒有委託）才移除 ending 回合，團仍保持 ended；重啟中斷同樣先試保底。沒有人玩過就不呼叫模型。

## 回合流程
- 同一團的模型回合照順序排。每回合從真正開始執行起算 150 秒硬截止，排隊時間不算；判定、敘事、世界指令、委託生成與結局共用該截止。每次模型回來後與寫回前都檢查，逾時不得把成功結果寫回，走既有的失敗還原；有保底敘事的路徑用保底。`judging/narrating` 到截止仍未完成時，下次任何人讀取該團就改為 failed 並釋放後續排隊，不再固定等 300 秒。failed 不扣節流次數、不改任何數值，前端可重送。
- **action**：需要自己的活著角色，否則 `need_character`；例外是 `lastStand` 為 true 時，倒地角色可送一般 action，伺服器一律改成 check（不推骰、不攻擊、不開新戰鬥），成功以 1 HP 撐起，失敗記一次死亡失敗，滿三次死亡。指定行動不適用這個例外，收件與出隊都必須是 alive。
  1. 判定：模型回 `{kind:'free'|'check'|'attack'|'cast'|'save', strike:boolean, risky:boolean, skill, dc, level, attr, adv, target, reason, stakes, horror, enemies:[…]}`。`risky` 表示失敗有沒有代價（救人、追逐、潛入、談判換取東西、擋下威脅、搶時間為 true；純問話、查看、走動、閒聊為 false）；`kind` 是 free 且 `risky===true` 時伺服器改成 check。只有「結果不確定」而且「失敗會有後果」才擲骰，否則 free；難度表是 5 很容易、10 容易、15 中等、20 困難、25 極難。`stakes` 寫失敗會怎樣，伺服器截到 30 字後帶進敘事的既成判定結果。skill 要對應玩家親手做的動作；coc 玩家文字有注射、打針、針劑、包紮、縫合、止血，而模型給聆聽或偵查類技能時，伺服器改用醫療類技能。先存 rolls、狀態轉 narrating（玩家先看到骰子）。
  2. 伺服器結算：`cast` 扣法術位，沒有就改成失敗並說明；`enemies` 有值且不在戰鬥就開戰。coc 不擲先攻，依敏捷由高到低（敵人用模型給的 `dex`，20–90、預設 50）；其他世界維持 d20 先攻。開戰的那次行動算先手一擊，之後從先攻表第一位開始（round 1、idx 0），不跳過排在前面的隊友或敵人；戰鬥中依序，輪到別的玩家角色時行動一律回 `not_your_turn`；那人閒置 90 秒後其他人只能用 `skip` 讓過，不能直接插隊行動；排隊的行動在出隊與判定回來後、改動角色前都再查先攻與角色狀態，已輪到隊友或角色不能行動就記為失敗、不扣額；玩家動作後由伺服器跑完接著的敵人攻擊；已開戰且玩家親手傷敵時（模型回 `strike:true`，或原文字面明確，見 `isAttackText`），`free/check/save` 改以 `attack` 結算，`cast` 有法術位也扣一格後改以 `attack` 結算。玩家文字明顯只是威脅、恐嚇或逼問且 `isAttackText` 為 false 時，即使模型回 strike/attack 也改成一般判定（世界有 `intimidate` 就用它），不因此開戰；同句明確動手仍算攻擊。一邊全倒就結束戰鬥，勝利給 xp 與該世界貨幣。
  3. 敘事：模型拿到既成結果（含 30 字內 `stakes`、推骰失敗與戰鬥結果），回 `{narrative, memo, next, updates, quest}`。敘事順序是「描述現場→寫出這次行動的結果→停在需要玩家回應的局面」，不替玩家決定。通往委託的關鍵線索不因失敗而消失；失敗時改成付出代價才拿到，或換一條線索。戰鬥已在結算後結束時，提示詞仍另外列出被打倒的敵人與倒下的角色。有攻擊骰時，伺服器在敘事最前面補上依骰子產生的短句（誰打中誰與傷害；落空寫落空；倒下寫被打倒或倒下），開頭不超過 120 字；攻擊骰全中時以句為單位刪除寫成沒打中或沒反應的句子，全落空時刪除寫成受傷的句子，但刪後模型文字不足 80 字就保留原文，有中有落空時逐句核對落空句最近前方的人名；那人其實是命中目標就刪掉該句，刪後不足 80 字仍保留原文。斷句不可切開引號內的話；10 字以上的句子與最近 6 回合任一句的相鄰三字組重疊達七成，或句中 8 字以上台詞在近六回合出現過，就刪除，刪後不足 80 字也保留原文。故事有未關閉的「時，優先在開引號後第一個且下一句出現角色名或『這回合』的句末標點後補上」，找不到就補在該段結尾；已成對不動，孤立」刪掉。
- **world**：不用角色；`open=false` 時沒有角色的人回 `spectators_closed`。模型一次回 `{verdict, reason, narrative, memo, next, updates, quest}`。伺服器忽略其中所有角色數值、物品、陣營變化；`reject` 時忽略全部 updates。
- **updates**：`{location, time, npcs:[{name,attitude,note,place,who}], scene:[{thing,state}], hooksAdd:[string], hooksDone:[string], factions:[{name,delta}], self:{hp, addItem, removeItem, gold, conditionsAdd, conditionsRemove, inspiration, align:{law,moral,reason}}}`。`scene` 是場景狀態帳本：`thing` 12 字內、`state` 24 字內並轉繁體；同名（忽略空白）以新的取代並移到最後，最多 16 筆，超過丟最舊，壞項目略過。帶 `from`（誰說的），或 `state` 文字只出現在故事對話（「」）裡的 scene 項目，是 NPC 說法；玩家文字以「有沒有、是不是、會不會、是否、懷疑、猜」提出、模型順著寫出同一件事的 scene 項目，是玩家猜測。兩者都不進場景帳本，分別記成 `state.facts` 的 `claim`（`by` 是 `from`）與 `guess`；其他 scene 照舊進帳本。`who` 是新 NPC 公開身分（12 字內）；第一次加入 `state.npcs` 才保存，若本回合故事有名字且尚未出現該身分文字，伺服器在第一次出現的名字後接「（who）」；已認識的人、隱藏人物或 who 含隱藏人物名字時不存也不接。`scene`、npc 的 `who` 與 `state.spent` 只給模型或伺服器使用，`view()` 對外不出現。NPC 名稱在第一個「，,、（(：:」處切開，前段是名字，後段當公開身分 who（12 字內，隱藏人物照舊不存）；委託 NPC、giver 比對與 `updates.npcs` 都先切開再比同名，重複項保留先出現者並補缺欄位，但 `quest.giver` 顯示文字不變。模型的 `self.san` 一律忽略。夾限：npc attitude −3..3、faction delta ±1、hp −8..0（只在判定失敗時）、gold ±25、addItem 一件 20 字內、npcs 最多 12、hooks 列表最多 10。hooks 的容量限制只看未了伏筆；列表已滿且有已了伏筆時，新伏筆先擠掉最舊的已了伏筆，未了伏筆滿 10 條時不收新伏筆。`self` 的物品、金錢、HP、SAN、狀態、靈感只有實際改變才加 notice；判定失敗時忽略模型給的正數 gold、addItem 與 inspiration，損失照算，金錢用該世界 `currency` 稱呼。角色持有、無 `fx` 且名稱屬消耗品的物品，玩家文字與故事同句都提到並出現用盡字詞（且句中沒有『沒有、還沒、差點、險些』）時，即使模型沒填 removeItem 也扣 1；數量歸零記入內部 `state.spent`（最多 16 筆去重），之後買到或正常得到同名物品才移除。玩家提到 spent 中且身上沒有的物品時，判定 payload 帶 `已用完的物品`，敘事事實寫明它已用完、撿不回也不能再用，本回合同名或互相包含的 addItem 忽略；增加用 `gain`、減少用 `warn`，文字寫角色名與夾限後的實際變動量。陣營變化寫 alignLog 並加 notice：`陣營變化：〈名字〉守序善良 → 中立善良（原因）`；coc 陣營惡化另扣 SAN 1。
- **敘事退件**：行動敘事照抄前文、沒有寫到玩家行動（中文相鄰雙字組一組都沒出現，短於 8 組不檢）、夾雜 allowed 外的連續 3 個以上小寫英文，或把攻擊結果寫反，都退件；重問時寫明原因，整回合最多重問一次，第二次一律收下，不讓回合作廢。照抄判斷沿用：去掉標點後，超過六成的相鄰三字組合出現在最近六個完成回合的任一回合。線索的給法與補句見「委託」一節，不再用「連敗才給」的規則。
- **施法**：`slots.max` 為 0 的角色，AI 判成 `cast` 時改走一般判定，不會因沒有法術位而必定失敗。
- **佔位文字**：輸出範例中的說明文字（如「地點」「線索」「一件20字內物品」）被模型照抄時一律當成未填，不進物品、地點、時間、NPC、勢力、伏筆、前情、下一步、敵人名稱或陣營原因。
- **memo／next／前情**：action 敘事與 world 回覆可有頂層 `memo`（這回合改變了什麼，40 字內一句）與 `next`（三個具體下一步，各 24 字內、動詞開頭、手段不同、扣住現場的人或物）；缺漏或型別錯誤不算模型失敗，不得因此換模型。每個完成的 action／world 回合在 `state.log` 記一筆 `{by,text,at}`，最多 40 筆；`memo` 先刪掉含連續 3 個以上英文字母、『目標條件』『完成條件』『條件已達成』的小句；刪完為空時取敘事第一句。超過 40 字時在 40 字內最後一個標點處截斷並以句號結尾；沒有標點才硬切並加「…」（省略號含在 40 字內）。提示詞以欄名「前情」帶入全部 log，最近六回合照舊。真相揭露前，`memo` 與 `next` 各筆逐筆和真相比對，等於真相或說破真相（與真相整段互相包含或相鄰雙字組重疊達半數以上）就丟掉那一筆，不擋正常前情與下一步。`state.next` 保存最近三個下一步；新團用世界 `starts`，模型沒給時由未了伏筆與在場 NPC 組出三個，不沿用上一回合。建議超過 24 字時在 24 字內最後一個標點前切斷，沒有標點就丟掉，由備用建議補滿；引號不成對不用，含引號線索不再包一層，`追查「…」` 不截斷線索。讀取舊團與還原快照時，`state` 缺少或型別損壞的陣列（`npcs`、`factions`、`hooks`、`log`、`next`、`scene`、`spent`、`facts`）補成空陣列；`combat`／`quest` 缺物件補 null，已存在物件內缺少的 `order`／`foes`／`truth`／`stages`／`known` 補空陣列，不覆寫已存在內容。舊團缺少 `log`／`next` 時以空記錄與備用下一步補齊。
- **快速操作**：倒地角色只能做 `death`，其他快速操作一律 409；`aid` 的目標不能是自己。`skip` 在輪到自己時可直接讓；輪到別人時未滿 90 秒回 409 且不推進戰鬥。角色沒有法術位時，`slot` 類道具不能買也不能用（409，不扣錢、不消耗）。coc 的「艾草安神包」是 `calm`，舊背包中同名物品也按 `calm` 結算。
- **結局回顧**：進行中 `view.epilogue` 為 null；結團後由已存紀錄純計算 `{title,lines}`，不呼叫模型、不另外存檔。每位有行動回合的角色一到兩句：名字、判定成敗次數、最關鍵的一次判定（優先自然 20／1，否則離門檻最近）與該回合玩家寫的完整行動、最後生死；陣營有變化才寫起訖；判定結果用門檻白話寫明方向。另列最多 3 筆非 reject 世界指令與結果、前情最後 3 筆（去掉句尾標點再以「；」相接）、結團時仍站著的敵人與 HP；有伏筆才分了結與未了列出；有委託則寫明是否完成，未完成寫 consequence，並交代真相（只有 ended 才出現）；truth 各句補齊句號後串接。委託結果與「真相：」兩行放在 lines 最前面，文字不變；回顧與保底收尾共用同一個委託結果格式化函式：缺 `goal` 的舊團用「這份委託」，沒有 `truth` 就省略「真相：」那一行。同名角色按角色 id 分開統計；沒有任何回合的角色不列。
- 判定成功給 xp 15、失敗 5。長休與短休擲 d20，15 以上觸發一則隨機事件，寫進 notice，並帶進下一回合的提示詞。
- 敘事 150–300 字（去空白後的字元數）。模型給的少於 150 或多於 300 就換下一個模型重寫一次；仍過長則截到 300 內最後一個句號，仍過短但 ≥80 就收下。
- 全部模型文字過 `vendor/opencc.mjs` 的 `toTW()` 轉台灣繁體。

## 免費池
端點 `https://api.kilo.ai/api/gateway/chat/completions`，不送 authorization。先問 `openrouter/free`，15 秒沒有合格答案就同時問 `kilo-auto/free`，先合格者勝；失敗立刻換下一個（最多三次），單次 75 秒、合計 100 秒，`reasoning.enabled=false`，`max_tokens` 8000。回應可能把 JSON 包在 ``` 裡或前後有雜訊，要取出最外層物件；`finish_reason` 為 length、空內容、壞 JSON、缺必要欄位都算失敗，換下一個。Turn.engine 存實際回應的 `model`。創角時三次都失敗就用 `plan=null`，engine 記 `規則引擎`；回合失敗就 failed，不假造敘事。

## 節流（滑動視窗，存資料庫）
GM 回合與創角都算：每位玩家 3 次/分、40 次/時；每團 6 次/分；全站 30 次/分；同一 IP 12 次/分。另：新玩家每 IP 每小時 10 位、開團每人每天 8 個。IP 只存加鹽雜湊。超限回 429、`code:'throttled'`、`wait` 秒數。
輸入上限：行動與指令 300 字、背景 120 字、名字 16 字、標題 40 字、自訂世界每欄 600 字；請求 16 KB。

## 進行中的回合
- 有回合或創角在等模型時，`end` 回 409 `busy`；`delete` 照做，之後的模型回覆不得寫回。
- 回合失敗還原角色時，保留期間其他玩家新加入的角色。同一玩家在原角色生死未定的回合未完成前不能補創新角色（409 `death_pending`），因此還原不會多出他的替身；生死已定或回合結束後可照常創角。
- 回合改動角色前，先把還原點存進團的 `undo`（不對外輸出、不進提示詞）；完成就刪除。失敗時還原，再依序用原骰值重做期間的快速操作（`skip` 除外）；重做不了、或用藥在還原後已無作用的，該操作失效（物品退回），並用 `event` notice 告知。
- 從資料庫冷載入時仍在 `judging`／`narrating` 的回合，代表執行它的伺服器已重啟：立刻還原並記為失敗，不扣額。
