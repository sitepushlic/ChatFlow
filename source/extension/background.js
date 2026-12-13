if(typeof importScripts==='function')importScripts('watchdog.js','core.js','studio-core.js');
const W=globalThis.ChatFlowWatchdog;
const allowed = sender => {try{return sender.frameId === 0 && sender.tab?.id != null && typeof sender.url === 'string' && new URL(sender.url).origin === 'https://chatgpt.com';}catch{return false;}};
// A same-document SPA navigation may leave sender.url at the previous route.
// A browser-provided tab URL may refine it only within the same project.
function checkpointUrl(sender){const C=globalThis.ChatFlowCore,source=C?.route(sender.url),tab=C?.route(sender.tab?.url);return source&&tab&&source.project===tab.project?tab.canonical:sender.url;}
// A browser-reported route alias is useful only for preserving an in-flight
// transfer checkpoint. It does not authorize requests for another project.
function runUrl(st,sender){const u=sender.tab?.url||sender.url,C=globalThis.ChatFlowCore,r=C?.route(u);return r||C?.transferRouteWait(st,u)||C?.workRouteWait(st,u)?u:checkpointUrl(sender);}
function runScope(st,url){return (globalThis.ChatFlowCore?.transferRouteWait(st,url)||globalThis.ChatFlowCore?.workRouteWait(st,url))?st.project:contextScope(url);}
const stateKey=id=>'chatflow:'+id, watchKey=id=>'chatflow-watch:'+id;
const activePhases=new Set(['active','waiting','sending','handoff','rollover']);
const get=async k=>(await chrome.storage.session.get(k))[k]||null;
const put=(k,v)=>chrome.storage.session.set({[k]:v});
// Keep a bounded, local checkpoint for an explicitly started cycle when the
// extension itself is updated and Chrome clears storage.session. Never start a
// new cycle from a preference alone. Same tab and verified route are required.
const backupKey=id=>'chatflow-run-backup:'+id, documentKey=id=>'chatflow-document:'+id;
const backupTTL=24*60*60*1000;
async function checkpointState(id,st,url){
 if(!W||!chrome.storage.local?.get||!chrome.storage.local?.remove)return;
 const k=backupKey(id),r=W.route(url),hold=globalThis.ChatFlowCore?.workRouteWait(st,url)||globalThis.ChatFlowCore?.transferRouteWait(st,url);
 if(hold&&activePhases.has(st.phase)){if(hold.target)await chrome.storage.local.set({[k]:{at:Date.now(),route:hold.target,state:st}});return;}
 if(!st?.armed||!r||st.project!==r.project){await chrome.storage.local.remove(k);return;}
 // Paused/finished states are saved too: a reload must never clear a stop.
 if(activePhases.has(st.phase)&&!W.matches(st,url)&&!(r.project===st.project&&!r.chat&&st.chat))return;
 const old=(await chrome.storage.local.get(k))[k];
 await chrome.storage.local.set({[k]:{at:Date.now(),route:r.canonical,state:st}});
 if(!old){const all=await chrome.storage.local.get(null);const keys=Object.keys(all).filter(x=>x.startsWith('chatflow-run-backup:')).sort((a,b)=>(all[b].at||0)-(all[a].at||0));if(keys.length>30)await chrome.storage.local.remove(keys.slice(30));}
}
// Save the confirmed target's preferences before acknowledging the state update.
// This survives a reload, a pause, or loss of the session store immediately
// after the first command. Only the exact browser-confirmed target can inherit.
function validPreferences(f){return !!f&&Number.isInteger(f.turns)&&f.turns>=1&&f.turns<=200&&(f.countTransfer===undefined||typeof f.countTransfer==='boolean')&&[f.work,f.resume].every(v=>typeof v==='string'&&v.length<=500&&!/[\r\n\u0000-\u001f]/.test(v));}
function validRecovery(v){return !!v&&typeof v.refresh==='boolean'&&typeof v.transfer==='boolean'&&[v.refreshMinutes,v.transferMinutes].every(n=>Number.isInteger(n)&&n>=1&&n<=120);}
async function checkpointTransferPreferences(tabId,st,sender){
 const f=st?.preferenceTransfer,C=globalThis.ChatFlowCore;if(!f?.target||!C||!chrome.storage.local?.get)return;
 const target=C.route(f.target),origin=C.route(f.from),source=C.route(sender.url);if(!target?.chat||!origin?.chat||target.canonical===origin.canonical||target.project!==origin.project||source?.project!==target.project||st.project!==target.project||f.project!==target.project||st.chat!==target.chat||!validRecovery(f.value)||!validPreferences(f.preferences))return;
 let tabUrl=sender.tab.url;try{if(chrome.tabs.get)tabUrl=(await chrome.tabs.get(tabId)).url||tabUrl;}catch{return;}
 if(C.route(tabUrl)?.canonical!==target.canonical)return;
 await serial('recovery',async()=>{const key='chatflow-recovery:'+target.canonical,profileKey='chatflow-project-preferences:'+target.project;const existing=(await chrome.storage.local.get(key))[key];if(existing?.inheritedFrom===origin.canonical)return;const saved={value:f.value,preferences:f.preferences,at:Date.now(),inheritedFrom:origin.canonical};const updates={[key]:saved};if(!(await chrome.storage.local.get(profileKey))[profileKey])updates[profileKey]=saved;await chrome.storage.local.set(updates);});
}
async function restoreCheckpoint(id,url){
 if(!W||!chrome.storage.local?.get)return null;
 const k=backupKey(id),b=(await chrome.storage.local.get(k))[k],r=W.route(url);
 if(!b||b.state?.owner!==id||b.state?.armed!==true||!Number.isFinite(b.at)||Date.now()-b.at>backupTTL||Date.now()<b.at)return null;
 const hold=globalThis.ChatFlowCore?.workRouteWait(b.state,url)||globalThis.ChatFlowCore?.transferRouteWait(b.state,url);if(hold?.target&&b.route===hold.target)return b.state;
 if(!r||b.state.project!==r.project)return null;
 const exact=b.route===r.canonical;const migration=activePhases.has(b.state.phase)&&['rollover','sending'].includes(b.state.phase)&&W.matches(b.state,url);
 if(!exact&&!migration)return null;
 if(activePhases.has(b.state.phase)&&!W.matches(b.state,url)&&!(r.project===b.state.project&&!r.chat&&b.state.chat))return null;
 return b.state;
}
// Tab IDs are browser-session scoped. Do not silently resume after restarting
// Chrome, where an ID could refer to a different tab. Page/extension refresh is
// distinct from restarting the browser.
let startupCleanup=Promise.resolve();
chrome.runtime.onStartup?.addListener(()=>{startupCleanup=(async()=>{if(!chrome.storage.local?.get)return;const all=await chrome.storage.local.get(null);const keys=Object.keys(all).filter(k=>k.startsWith('chatflow-run-backup:'));if(keys.length)await chrome.storage.local.remove(keys);})().catch(()=>{});});
// Serialize state writes, pulse handling and watchdog decisions for each tab.
const queues=new Map();
function serial(id,fn){const prior=queues.get(id)||Promise.resolve();const next=prior.catch(()=>{}).then(fn);queues.set(id,next);next.finally(()=>{if(queues.get(id)===next)queues.delete(id);}).catch(()=>{});return next;}
// Independent tasks are explicitly configured in separate, existing chats.
// This ledger is durable, not tied to Chrome's transient tab/session IDs.
const independentKey='chatflow-independent-v1';
async function independentDB(){const raw=(await chrome.storage.local.get(independentKey))[independentKey];return raw?.schema===1?raw:{schema:1,blocked:{},queues:{}};}
const saveIndependent=db=>chrome.storage.local.set({[independentKey]:db});
function independentRoute(url){return globalThis.ChatFlowCore?.route(url);}
function independentSender(sender){const a=independentRoute(sender.url),b=independentRoute(sender.tab?.url||sender.url);return a&&b?.chat&&a.project===b.project?b:null;}
function blockedKey(db,r){if(!r?.chat)return null;return Object.keys(db.blocked).find(k=>independentRoute(k)?.chat===r.chat)||null;}
function independentView(db,r,avail){const q=db.queues[r.canonical],blocked=!!blockedKey(db,r);const eligible=!blocked&&!!avail?.enabled&&Object.values(db.queues).some(q=>q.active&&q.revision===avail.rev&&!q.tasks.some(t=>t.status==='running')&&q.tasks.find(t=>t.status==='queued'&&!blockedKey(db,independentRoute(t.route)))?.route===r.canonical);return {blocked,tasks:q?.tasks.map(({route,prompt,status})=>({route,prompt,status}))||[],active:!!q?.active,eligible};}
function cleanIndependentTasks(r,items,st){
 const C=globalThis.ChatFlowCore;if(!Array.isArray(items)||items.length>12)throw Error('До 12 независимых задач.');
 const seen=new Set(),forbidden=new Set([C.initial,C.resumeText,C.safeFollowup,st?.prompts?.work,st?.prompts?.resume,st?.pending?.text].filter(Boolean).map(C.normalize));
 return items.map(v=>{const target=independentRoute(v?.route),prompt=typeof v?.prompt==='string'?v.prompt.trim():'';
  // An explicitly preapproved task may live in a sibling chat of the same
  // project. Isolation is by conversation identity and exact prompt, not by
  // project boundary; only the blocked source conversation is quarantined.
  if(!target?.chat||target.canonical!==v.route||target.chat===r.chat||seen.has(target.chat))throw Error('Для каждой задачи нужен отдельный существующий чат.');
  if(!prompt||prompt.length>500||/[\r\n\u0000-\u001f]/.test(prompt)||forbidden.has(C.normalize(prompt))||/^(?:продолж(?:ай|и|ить)|возобнови|continue|resume)(?:\b|\s|$)/iu.test(prompt))throw Error('Нужна конкретная самостоятельная задача, а не команда продолжения.');
  seen.add(target.chat);return {route:target.canonical,prompt,status:'queued'};
 });
}
// All ledger changes are serialized. A task is reserved before any DOM click.
async function independentWork(message,sender){
 const r=independentSender(sender);if(!r)return {ok:false,error:'Адрес чата не подтверждён.'};
 const avail=await availability(),db=await independentDB(),st=await get(stateKey(sender.tab.id));
 if(message.type==='independent-get')return {ok:true,...independentView(db,r,avail)};
 if(message.type==='independent-save'){
  if(!avail.enabled||blockedKey(db,r)||activePhases.has(st?.phase)||db.queues[r.canonical]?.active)return {ok:false,error:'Останови цикл до настройки очереди.'};
  const tasks=cleanIndependentTasks(r,message.tasks,st);if(!db.queues[r.canonical]&&Object.keys(db.queues).length>=50)return {ok:false,error:'Достигнут предел 50 очередей.'};
  for(const task of tasks){if(blockedKey(db,independentRoute(task.route))||Object.entries(db.queues).some(([source,q])=>source!==r.canonical&&q.tasks.some(t=>independentRoute(t.route)?.chat===independentRoute(task.route)?.chat)))return {ok:false,error:'Этот чат уже зарезервирован или заблокирован.'};}
  db.queues[r.canonical]={active:false,revision:avail.rev,tasks};await saveIndependent(db);return {ok:true,...independentView(db,r,avail)};
 }
 if(message.type==='independent-claim'){
  if(!avail.enabled||blockedKey(db,r)||st?.armed||st&&st.phase!=='idle'||st?.independentRun)return {ok:false};const doc=sender.documentId?await get(documentKey(sender.tab.id)):null;if(doc&&doc!==sender.documentId)return {ok:false};
  for(const [source,q] of Object.entries(db.queues)){
   if(!q.active||q.revision!==avail.rev||q.tasks.some(t=>t.status==='running'))continue;
   const task=q.tasks.find(t=>t.status==='queued'&&!blockedKey(db,independentRoute(t.route)));
   if(task?.route!==r.canonical)continue;
   const tabs=await chrome.tabs.query({url:'https://chatgpt.com/*'});if(tabs.some(t=>t.id!==sender.tab.id&&independentRoute(t.url)?.chat===r.chat))return {ok:false};
   const cfg=await readContext(r.project);if(cfg.enabled||cfg.blocked)return {ok:false};
   task.status='running';task.tab=sender.tab.id;task.claimedAt=Date.now();await saveIndependent(db);
   return {ok:true,task:{source,route:task.route,prompt:task.prompt}};
  }
  return {ok:false};
 }
 return {ok:false};
}
async function independentState(st,old,sender){
 if(!chrome.storage.local?.get||!globalThis.ChatFlowCore)return {ok:true};
 const actual=independentRoute(sender.tab?.url||sender.url);const r=independentSender(sender)||(actual?.chat===st.chat&&actual?.project===st.project&&!st.independentRun?actual:null)||(st.terminalStop?.status==='SAFETY'&&actual?.chat&&st.safetyBlocked===actual.canonical?actual:null);if(!r)return st.independentRun&&activePhases.has(st.phase)?{ok:false,revoked:true,error:'Адрес независимой задачи изменился.'}:{ok:true};
 const db=await independentDB(),avail=await availability(),blocked=blockedKey(db,r);let changed=false;
 const transfer=st.preferenceTransfer,origin=independentRoute(transfer?.from);if(!st.independentRun&&st.phase==='waiting'&&st.pending?.kind==='resume'&&st.pending.confirmed===true&&transfer?.target===r.canonical&&origin?.chat&&origin.project===r.project&&origin.chat!==r.chat&&!blocked&&!blockedKey(db,origin)&&st.project===r.project&&st.chat===r.chat){const q=db.queues[origin.canonical];if(q&&!q.active&&!db.queues[r.canonical]&&q.tasks.every(t=>t.status==='queued')){db.queues[r.canonical]=q;delete db.queues[origin.canonical];changed=true;}}
 if(activePhases.has(st.phase)&&blocked)return {ok:false,revoked:true,error:'Задача заблокирована. Автоматический повтор запрещён.'};
 // The old warning's chat is quarantined permanently; clearing UI state is not permission.
 const safety=st.terminalStop?.status==='SAFETY'&&st.terminalStop.route===new URL(r.canonical).pathname&&st.chat===r.chat&&(st.project===r.project||st.safetyBlocked===r.canonical);
 if(safety&&!blocked){db.blocked[r.canonical]={at:Date.now(),noticeAttempted:false};changed=true;const source=Object.keys(db.queues).find(k=>independentRoute(k)?.chat===r.chat),q=source&&db.queues[source];if(q&&st.armed&&avail.enabled&&st.project===r.project){q.active=true;q.revision=avail.rev;q.sourceTab=sender.tab.id;const C=globalThis.ChatFlowCore,blockedPrompts=new Set([old?.pending?.text,st.prompts?.work,st.prompts?.resume,old?.prompts?.work,old?.prompts?.resume].filter(Boolean).map(C.normalize));for(const t of q.tasks)if(blockedPrompts.has(C.normalize(t.prompt)))t.status='blocked';}}
 const run=st.independentRun,prev=old?.independentRun;
 if(run){const q=db.queues[run.source],task=q?.tasks.find(t=>t.route===r.canonical&&t.prompt===run.prompt);
  if(activePhases.has(st.phase)&&(!q?.active||q.revision!==avail.rev||run.route!==r.canonical||task?.status!=='running'||task.tab!==sender.tab.id))return {ok:false,revoked:true,error:'Независимая задача больше не зарезервирована.'};
  if(task?.status==='running'&&task.tab===sender.tab.id&&!activePhases.has(st.phase)){
   task.status=safety?'blocked':st.phase==='done'&&run.completed?'done':'paused';changed=true;
   if(task.status==='paused'&&!st.armed){for(const t of q.tasks)if(t.status==='queued')t.status='paused';q.active=false;}
  }
 }else if(prev){const q=db.queues[prev.source],task=q?.tasks.find(t=>t.route===prev.route&&t.status==='running'&&t.tab===sender.tab.id);if(task){task.status='paused';q.active=false;changed=true;}}
 if(!st.armed&&db.queues[r.canonical]?.active&&db.queues[r.canonical].sourceTab===sender.tab.id){const q=db.queues[r.canonical];for(const t of q.tasks)if(t.status==='queued')t.status='paused';if(!q.tasks.some(t=>t.status==='running'))q.active=false;changed=true;}
 for(const q of Object.values(db.queues))if(q.active){for(const t of q.tasks)if(t.status==='queued'&&blockedKey(db,independentRoute(t.route))){t.status='blocked';changed=true;}if(!q.tasks.some(t=>['queued','running'].includes(t.status))){q.active=false;changed=true;}}
 if(changed)await saveIndependent(db);return {ok:true,kick:changed};
}
async function openIndependentTargets(){
 if(!chrome.storage.local?.get||!chrome.tabs.query||!chrome.tabs.create||!globalThis.ChatFlowCore)return;
 await serial('independent',async()=>{const avail=await availability();if(!avail.enabled)return;const db=await independentDB(),tabs=await chrome.tabs.query({url:'https://chatgpt.com/*'});let changed=false;
  for(const q of Object.values(db.queues)){
   if(!q.active||q.revision!==avail.rev)continue;
   for(const t of q.tasks)if(t.status==='running'&&Date.now()-t.claimedAt>=120000){const st=await get(stateKey(t.tab));const exists=tabs.some(tab=>tab.id===t.tab&&independentRoute(tab.url)?.canonical===t.route);const backup=(await chrome.storage.local.get(backupKey(t.tab)))[backupKey(t.tab)];const current=st?.independentRun||backup?.state?.independentRun;if(!exists||current?.route!==t.route){t.status='paused';q.active=false;changed=true;}}
   if(!q.active||q.tasks.some(t=>t.status==='running'))continue;
   let t=q.tasks.find(t=>t.status==='queued'&&!blockedKey(db,independentRoute(t.route)));if(t&&!Number.isFinite(t.eligibleAt)){t.eligibleAt=Date.now();changed=true;}if(t&&Date.now()-t.eligibleAt>=120000){t.status='paused';changed=true;t=q.tasks.find(t=>t.status==='queued'&&!blockedKey(db,independentRoute(t.route)));if(t)t.eligibleAt=Date.now();}if(!t){if(!q.tasks.some(t=>t.status==='running')){q.active=false;changed=true;}continue;}if(t.opened||tabs.some(tab=>independentRoute(tab.url)?.chat===independentRoute(t.route)?.chat))continue;
   // Open a preconfigured EXISTING conversation, never a project root or new chat.
   t.opened=true;await saveIndependent(db);try{const tab=await chrome.tabs.create({url:t.route,active:false});if(tab?.id!=null)tabs.push({...tab,url:t.route});}catch{t.status='paused';q.active=false;changed=true;}
  }if(changed)await saveIndependent(db);
 });
}

// Read-only attention monitor. No page actions or automatic retries.
const attentionKey='chatflow-attention';
// A native notification is best-effort; do not allow a stalled Chrome API to
// block saving a chat state. The indicator is committed before native delivery.
async function boundedAttention(call){
 if(typeof setTimeout!=='function')return await call();
 let timer;try{return await Promise.race([Promise.resolve().then(call),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('timeout')),2500);})]);}finally{clearTimeout(timer);}
}
const audioKey='chatflow-alert-audio',audioTimeKey='chatflow-alert-audio-time';
async function playAttentionSound(force=false){
 // This is a local bundled sound, not microphone access or an external page.
 if(!chrome.offscreen?.createDocument||!chrome.runtime.getContexts||!chrome.runtime.sendMessage)return 'audio-unavailable';
 try{
  const enabled=(await chrome.storage.local.get(audioKey))[audioKey]!==false;
  if(!force&&!enabled)return 'audio-muted';
  const previous=await get(audioTimeKey),now=Date.now();
  if(!force&&Number.isFinite(previous)&&now-previous<5000)return 'audio-coalesced';
  await put(audioTimeKey,now);
  const url=chrome.runtime.getURL('alert-sound.html');
  const found=await boundedAttention(()=>chrome.runtime.getContexts({contextTypes:['OFFSCREEN_DOCUMENT'],documentUrls:[url]}));
  if(!found.length)await boundedAttention(()=>chrome.offscreen.createDocument({url:'alert-sound.html',reasons:['AUDIO_PLAYBACK'],justification:'Play a short local alert for a stopped or completed ChatFlow cycle, even when the browser is minimized.'}));
  const reply=await boundedAttention(()=>chrome.runtime.sendMessage({target:'chatflow-offscreen-audio',type:'attention-sound'}));
  return reply?.ok?'audio-started':'audio-error';
 }catch{return 'audio-error';}
}
function attentionSummary(db){const entries=Object.values(db[attentionKey]||{});return {count:entries.length,unconfirmed:entries.filter(v=>!v.notified).length};}
async function broadcastAttention(tabs,summary){await Promise.allSettled(tabs.map(tab=>boundedAttention(()=>chrome.tabs.sendMessage(tab.id,{type:'attention-update',value:summary}))));}
async function focusAttentionTab(tab){if(chrome.windows.get){const w=await chrome.windows.get(tab.windowId);if(w.state==='minimized')await chrome.windows.update(tab.windowId,{state:'normal'});}await chrome.windows.update(tab.windowId,{focused:true});await chrome.tabs.update(tab.id,{active:true});}

const watchAlerts={offline:'Нет сети',route:'Адрес чата изменился','no-pulse':'Нет связи со вкладкой',protected:'Отправка или восстановление заблокированы',slow:'Нет прогресса',exhausted:'Исчерпан лимит восстановления',failed:'Обновление не удалось'};
function attentionFor(st,w,now){
 if(!st?.armed)return null;
 if(st.phase==='done')return {code:'done',label:'Работа завершена'};
 if(st.phase==='paused')return {code:'paused:'+(st.terminalStop?.status||''),label:({BLOCKED:'BLOCKED — работа заблокирована',NEED_USER:'NEED_USER — требуется твоё действие',SAFETY:'Ответ заблокирован системой безопасности',NETWORK_INTERRUPTED:'Генерация прервана после сбоя сети',STREAM_ERROR:'Ошибка в потоке сообщений — ответ не восстановлен',NETWORK_ERROR:'Ответ не восстановлен после сетевой ошибки',UI_DIALOG:'Открыто диалоговое окно',UI_EDITOR:'Редактор недоступен',PROJECT_LOAD:'Страница проекта не загрузилась — требуется внимание',UI_UNSTABLE:'Не подтверждено завершение ответа',DELIVERY_UNKNOWN:'Доставка запроса не подтверждена',AMBIGUOUS:'Противоречивый статус'})[st.terminalStop?.status]||'Работа приостановлена — открой чат'};
 if(!activePhases.has(st.phase))return null;
 if(w?.status==='slow'&&!['offline','waiting','error','verify'].includes(w.net)&&(w.cause==='refresh-disabled'||w.cause==='transfer-priority')){
   if(!(w.awaiting&&w.stallElapsed>=Math.min(st.recoveryPolicy?.transferMinutes||30,st.recoveryPolicy?.refreshMinutes||10)*60000))return null;
 }
 if(!w&&Number.isFinite(st.started)&&now-st.started>=120000)return {code:'no-pulse',label:watchAlerts['no-pulse']};
 if(w&&Number.isFinite(w.lastSeen)&&now-w.lastSeen>=180000)return {code:'no-pulse',label:watchAlerts['no-pulse']};
 if(['route','exhausted','failed'].includes(w?.status))return {code:w.status,label:watchAlerts[w.status]};
 if(w?.net==='offline')return {code:'offline',label:'Нет сети'};
 if(['waiting','error','verify'].includes(w?.net))return {code:'network-recovery',label:'Ошибка связи или потока — идёт восстановление'};
 if(watchAlerts[w?.status])return {code:w.status,label:watchAlerts[w.status]};
 return null;
}
async function refreshAttention(){
 if(!chrome.action||!chrome.tabs.query||!chrome.storage.session?.get)return;
 return serial('attention',async()=>{
  const enabled=(await availability()).enabled;
  const db=await chrome.storage.session.get(null), previous=db[attentionKey]||{};
  const blocked=chrome.storage.local?.get&&globalThis.ChatFlowCore?await serial('independent',async()=> (await independentDB()).blocked):{};
  const tabs=await chrome.tabs.query({url:'https://chatgpt.com/*'}), next={}, jobs=[], fresh=[];
  for(const tab of tabs){
   const st=db[stateKey(tab.id)],w=db[watchKey(tab.id)];
   if(!enabled||!st)continue;
   const issue=attentionFor(st,w,Date.now());if(!issue)continue;
   const tabRoute=W?.route(tab.url),route=tabRoute?.canonical;
   // A route mismatch is itself a problem. Do not silently drop a stopped
   // armed tab just because the project landing page / alias is still loading.
   const matched=route&&(W.matches(st,tab.url)||st.attentionRoute===route||(st.chat===tabRoute?.chat&&st.project===tabRoute?.project));
   const actualRoute=route||null;
   const actualIssue=matched||issue.code==='route'?issue:{code:'route',label:'Адрес чата изменился — требуется внимание'};
   const key=String(tab.id), token=(actualRoute||'unknown')+'|'+actualIssue.code;
   const prior=previous[key]?.token===token?previous[key]:null;const durable=actualIssue.code==='paused:SAFETY'&&blocked[blockedKey({blocked},tabRoute)];
   if(!prior&&!durable?.noticeAttempted)fresh.push({tab,st});
   next[key]={token,route:actualRoute,code:actualIssue.code,notified:prior?.notified===true||durable?.notified===true,attempts:durable?.noticeAttempted?Math.max(1,prior?.attempts||0):prior?.attempts||0,lastAttempt:prior?.lastAttempt||0};
   if(!durable?.noticeAttempted&&!next[key].notified&&next[key].attempts<3&&(!prior||Date.now()-next[key].lastAttempt>=60000))jobs.push({key,tab,st,issue:actualIssue});
  }
  await put(attentionKey,next);
  const n=Object.keys(next).length,text=!enabled?'OFF':n?String(Math.min(n,99)):'';
  // Explicit per-tab counts: clearing a tab override with null is not portable.
  const badgeJobs=[boundedAttention(()=>chrome.action.setBadgeText({text})),boundedAttention(()=>chrome.action.setBadgeBackgroundColor({color:n?'#b42318':'#146b58'})),boundedAttention(()=>chrome.action.setTitle?.({title:n?'ChatFlow: требуют внимания '+n+' чатов':'ChatFlow'}))];
  for(const tab of tabs){badgeJobs.push(boundedAttention(()=>chrome.action.setBadgeText({tabId:tab.id,text})),boundedAttention(()=>chrome.action.setBadgeBackgroundColor({tabId:tab.id,color:n?'#b42318':'#146b58'})));}
  await Promise.allSettled(badgeJobs);
  const summary=()=>attentionSummary({[attentionKey]:next});
  if(JSON.stringify(previous)!==JSON.stringify(next))await broadcastAttention(tabs,summary());
  await Promise.allSettled(Object.keys(previous).filter(key=>!next[key]).map(key=>boundedAttention(()=>chrome.notifications?.clear?.('chatflow-'+key))));
  await Promise.allSettled(jobs.map(async({key,tab,st,issue})=>{
   const item=next[key];item.attempts++;item.lastAttempt=Date.now();
   const noticeKey=blockedKey({blocked},independentRoute(item.route)),durable=issue.code==='paused:SAFETY'&&blocked[noticeKey];
   if(durable){const reserved=await serial('independent',async()=>{const db=await independentDB(),b=db.blocked[noticeKey];if(!b||b.noticeAttempted)return false;b.noticeAttempted=true;await saveIndependent(db);return true;});if(!reserved)return;}
   let detail='notification-error';
   try{
    if(!chrome.notifications?.create){detail='notification-unavailable';throw Error('missing');}
    const permission=await boundedAttention(()=>chrome.notifications.getPermissionLevel?.());
    if(permission==='denied'){detail='notification-denied';throw Error('denied');}
    const result=await boundedAttention(()=>chrome.notifications.create('chatflow-'+key,{type:'basic',iconUrl:chrome.runtime.getURL('icons/cf128.png'),title:'ChatFlow · '+issue.label,message:String(tab.title||'Рабочий чат').slice(0,120),priority:2,requireInteraction:true}));
    if(!result)throw Error('empty notification id');
    item.notified=true;detail='notification-accepted';
   }catch(e){if(e?.message==='timeout')detail='notification-timeout';}
   if(durable&&item.notified)await serial('independent',async()=>{const db=await independentDB();if(db.blocked[noticeKey]){db.blocked[noticeKey].notified=true;await saveIndependent(db);}});
   backgroundDiagnostic(tab.id,'notification',detail,st);
  }));
  if(jobs.length){await put(attentionKey,next);await broadcastAttention(tabs,summary());}
  if(fresh.length&&chrome.offscreen?.createDocument){const outcome=await playAttentionSound();for(const {tab,st} of fresh)backgroundDiagnostic(tab.id,'notification',outcome,st);}
 });
}
async function badge(){try{await refreshAttention();}catch{}}
chrome.notifications?.onClicked?.addListener(notificationId=>{
 if(!/^chatflow-\d+$/.test(notificationId))return;
 const id=Number(notificationId.slice(9));
 (async()=>{const a=(await get(attentionKey))?.[String(id)];if(!a)return;const tab=await chrome.tabs.get(id);if(new URL(tab.url).origin!=='https://chatgpt.com'||(W?.route(tab.url)?.canonical||null)!==a.route)return;await focusAttentionTab(tab);})().catch(()=>{});
});
async function pulse(id,message,sender){
 if(!(await availability()).enabled)return {ok:false};
 const p=message.pulse, state=await get(stateKey(id));
 const doc=sender.documentId?await get(documentKey(id)):null;if(doc&&doc!==sender.documentId)return {ok:false};
 const actual=checkpointUrl(sender);
 if(!W||!activePhases.has(state?.phase)||!p||!W.matches(state,actual)||W.route(actual)?.canonical!==p.route||typeof p.signature!=='string'||!/^[a-f0-9]{1,8}$/.test(p.signature)||typeof p.safe!=='boolean'||typeof p.busy!=='boolean'||!activePhases.has(p.phase))return {ok:false};
 const old=await get(watchKey(id));const next=W.accept(old,{route:p.route,signature:p.signature,safe:p.safe,busy:p.busy,phase:p.phase,net:['offline','waiting','error','verify'].includes(p.net)?p.net:'',reason:typeof p.reason==='string'?p.reason.slice(0,350):'',allowBusy:p.allowBusy===true,awaiting:p.awaiting===true,stallElapsed:Number.isFinite(p.stallElapsed)?Math.max(0,Math.min(86400000,p.stallElapsed)):0},Date.now());
 // Only confirmed forward progress releases the bounded recovery budget. UI changes alone do not.
 if(old&&(old.checkpointAt!==state.checkpoint?.at||old.chat!==state.chat)){next.recoveries=0;delete next.recoveredAt;}
 next.checkpointAt=state.checkpoint?.at;next.chat=state.chat;
 next.status=old&&old.route===p.route&&old.signature===p.signature?old.status||'ok':'ok';
 await put(watchKey(id),next);if(old?.status!==next.status||old?.net!==next.net)await badge(id,next.status);return {ok:true};
}
// Content scripts receive only their own approved card through the worker.
if(chrome.storage.local?.setAccessLevel)chrome.storage.local.setAccessLevel({accessLevel:'TRUSTED_CONTEXTS'}).catch(()=>{});
const studioKey='studioDB';
const ctxKey=scope=>'chatflow-context:'+scope;
const cfgDefault=()=>({enabled:false,card:'',rev:0});
function contextScope(url){return globalThis.ChatFlowCore?.route(url)?.project||null;}
const studioLinkReason='Связь со Studio отозвана. Откройте Studio и заново передайте действующую попытку.';
const legacyFields=c=>/^Проект: [\s\S]+?\nID проекта: ([a-zA-Z0-9_-]{1,80})\nID задачи: ([a-zA-Z0-9_-]{1,80})\nID попытки: ([a-zA-Z0-9_-]{1,80})\nПопытка: [0-9]+\n/u.exec(c);
const legacyCard=c=>!!legacyFields(c);
function sameLink(a,b){return !!a&&!!b&&a.project===b.project&&a.task===b.task&&a.run===b.run;}
function validLink(l){return l&&['project','task','run'].every(k=>typeof l[k]==='string'&&/^[a-zA-Z0-9_-]{1,80}$/.test(l[k]))&&typeof l.revoked==='boolean';}
function liveLink(db,l){const p=db.projects.find(x=>x.id===l.project);return !!p&&!p.paused&&p.tasks.some(t=>t.id===l.task&&t.run===l.run&&t.state==='running');}
async function readStudio(){const S=globalThis.Studio;return S.validate((await chrome.storage.local.get(studioKey))[studioKey]||S.empty());}
async function readContext(scope){
 const v=(await chrome.storage.local.get(ctxKey(scope)))[ctxKey(scope)];if(!v)return cfgDefault();const C=globalThis.ChatFlowCore,c=C.contextConfig(v);if(!Number.isSafeInteger(v.rev)||v.rev<0)throw Error('Некорректная ревизия карточки.');const cfg={...c,rev:v.rev},progress=C.portableProgress({...cfg,project:scope},v.progressNote);
 if(v.link!==undefined){if(!validLink(v.link))throw Error('Повреждена связь со Studio.');cfg.link={...v.link};if(v.link.revoked||!liveLink(await readStudio(),v.link))cfg.blocked=studioLinkReason;}
 else if(legacyCard(cfg.card))cfg.blocked='Старая карточка Studio без подтверждённой связи. Передайте задачу заново или явно отключите связь.';
 if(progress){const {url,...fields}=progress;cfg.progressNote={project:scope,rev:v.rev,url,fields};}return cfg;
}
async function runProblem(st,scope){
 if(!globalThis.ChatFlowCore||!chrome.storage.local?.get)return '';
 if(!st?.project)return st?.contextRun?.enabled?'Нет области карточки.':'';
 if(scope&&scope!==st.project)return 'Рабочая область изменилась.';
 const cfg=await readContext(st.project),run=st.contextRun;
 if(cfg.blocked)return cfg.blocked;
 if(!run?.enabled)return cfg.enabled?'Карточка изменилась. Обновите её и запустите цикл вручную.':'';
 if(!cfg.enabled||cfg.rev!==run.rev||cfg.card!==run.card||run.project!==st.project||((cfg.link||run.link)&&!sameLink(cfg.link,run.link)))return 'Карточка или попытка изменена. Повторный запуск требует подтверждения.';
 return '';
}
function pausedState(st,reason){const next={...st,phase:'paused',reason};if(st.pending?.clicked&&!st.pending.confirmed){const p=st.pending;next.uncertain={route:p.route,users:p.users,assist:p.assist,text:p.text,userId:p.userId||'',answerId:p.answerId||''};}for(const k of ['pending','payload','network','retryDraft','retryAt','resumeRouteSince','transferRouteWait'])delete next[k];return next;}
async function stopStored(id,st,reason){backgroundDiagnostic(id,'background-stop',reason==='Рабочая область изменилась.'?'scope-changed':'revoked',st);const next=pausedState(st,reason);await put(stateKey(id),next);try{const tab=await chrome.tabs.get(id);await checkpointState(id,next,tab.url);}catch{}await chrome.storage.session.remove(watchKey(id));await badge(id,'idle');}
// All changes to the task database and bound cards are committed in one local-storage write.
async function commitStudio(next,invalidateAll){const all=await chrome.storage.local.get(null),updates={[studioKey]:next};for(const [k,v] of Object.entries(all)){if(!k.startsWith('chatflow-context:')||!validLink(v?.link)||(!invalidateAll&&v.link.revoked))continue;if(!invalidateAll&&liveLink(next,v.link))continue;if(!Number.isSafeInteger(v.rev)||v.rev>=Number.MAX_SAFE_INTEGER)throw Error('Некорректная ревизия связи.');const rev=v.rev+1;const changed={enabled:v.enabled,card:v.card,rev,link:{...v.link,revoked:true}};if(!invalidateAll&&v.progressNote)changed.progressNote={...v.progressNote,rev};updates[k]=changed;}await chrome.storage.local.set(updates);}
// Persist only the bounded, unverified summary from the confirmed completed turn.
// Revision and sender checks prevent writing progress into a replaced card or another project.
async function saveProgress(scope,message,sender){
 const C=globalThis.ChatFlowCore,r=C.route(sender.url),st=await get(stateKey(sender.tab.id)),cp=st?.checkpoint;
 if(!r?.chat||r.project!==scope||st?.owner!==sender.tab.id||st?.project!==scope||!['waiting','handoff'].includes(st.phase)||!st.pending?.confirmed||!st.contextRun?.enabled||st.contextRun.project!==scope||cp?.url!==r.canonical||cp.status!=='CONTINUE'||!Number.isFinite(message.at)||cp.at!==message.at||cp.answerId!==message.answerId)throw Error('Нет подтверждённого завершённого ответа для этой карточки.');
 const cfg=await readContext(scope);const problem=await runProblem(st,scope);if(problem)throw Error(problem);
 const next={enabled:true,card:cfg.card,rev:cfg.rev,...(cfg.link?{link:cfg.link}:{})};
 if(st.progressNote){const report=C.portableProgress({...cfg,project:scope},st.progressNote);if(!report||report.url!==r.canonical)throw Error('Отчёт не соответствует текущему чату.');const {url,...fields}=report;next.progressNote={project:scope,rev:cfg.rev,url,fields};}
 await chrome.storage.local.set({[ctxKey(scope)]:next});return {saved:!!next.progressNote};
}

async function saveContext(scope,value,rev,link=null,detach=false){
 const old=await readContext(scope);if(rev!==old.rev||rev>=Number.MAX_SAFE_INTEGER)throw Error('Карточка изменена в другом окне. Обновите её.');
 if(!link&&!detach&&(old.link||old.blocked))throw Error('Сначала явно отключите связь со Studio.');if(detach&&!(old.link||old.blocked))throw Error('Нет связи со Studio.');
 const next={...globalThis.ChatFlowCore.contextConfig(value),rev:old.rev+1};
 const fields=legacyFields(next.card);if(!link&&fields){const db=await readStudio(),p=db.projects.find(x=>x.id===fields[1]),t=p?.tasks.find(x=>x.id===fields[2]&&x.run===fields[3]);if(!next.enabled||!t||globalThis.Studio.capsule(p,t)!==next.card)throw Error('Вставленная карточка Studio устарела или изменена. Передайте действующую карточку из Studio.');link={project:p.id,task:t.id,run:t.run,revoked:false};}
 if(link){const all=await chrome.storage.local.get(null);if(Object.entries(all).some(([k,v])=>k.startsWith('chatflow-context:')&&k!==ctxKey(scope)&&validLink(v?.link)&&!v.link.revoked&&sameLink(v.link,link)))throw Error('Эта попытка уже связана с другим рабочим проектом. Сначала отключите прежнюю связь.');next.link=link;if(sameLink(old.link,link)&&old.card===next.card&&old.progressNote)next.progressNote={...old.progressNote,rev:next.rev};}
 await chrome.storage.local.set({[ctxKey(scope)]:next});return next;
}
function studioSender(sender){return typeof chrome.runtime.getURL==='function'&&sender.id===chrome.runtime.id&&sender.url===chrome.runtime.getURL('studio.html');}
// Read-only overview: never exposes command drafts or raw task cards.
async function studioOverview(db){
 const [local,session,tabs]=await Promise.all([chrome.storage.local.get(null),chrome.storage.session.get(null),chrome.tabs.query({url:'https://chatgpt.com/*'})]);
 const links=[];
 for(const [key,v] of Object.entries(local)){
  if(!key.startsWith('chatflow-context:')||!validLink(v?.link))continue;
  const scope=key.slice('chatflow-context:'.length),link=v.link;
  if(!db.projects.some(p=>p.id===link.project&&p.tasks.some(t=>t.id===link.task)))continue;
  const cfg=await readContext(scope);
  const live=cfg.enabled&&!cfg.blocked&&liveLink(db,link);
  const workers=tabs.filter(t=>contextScope(t.url)===scope).map(t=>{
   const st=session[stateKey(t.id)],w=session[watchKey(t.id)];
   const bound=st?.project===scope&&sameLink(st.contextRun?.link,link)&&st.contextRun?.rev===cfg.rev;
   const current=st?.project===scope&&sameLink(st.contextRun?.link,link);
   return {id:t.id,title:String(t.title||'ChatGPT').slice(0,200),phase:current?(bound&&live?st.phase:activePhases.has(st.phase)?'stale':st.phase):'unbound',reason:current?String(cfg.blocked||(!bound?'Ревизия карточки изменилась':st.reason||w?.reason||'')).slice(0,350):'',watch:bound&&live&&activePhases.has(st.phase)&&w?.phase===st.phase?String(w.status||'').slice(0,40):'',round:current&&Number.isSafeInteger(st.round)?st.round:0};
  });
  links.push({scope,link:{...link},live,reason:cfg.blocked||'',progress:cfg.progressNote||null,workers});
 }
 return {db,links};
}
async function studioWork(m){
 const S=globalThis.Studio;const old=await readStudio();
 if(m.type==='read')return old;
 if(m.type==='studio-overview')return studioOverview(old);
 if(m.type==='studio-tabs'){const tabs=await chrome.tabs.query({url:'https://chatgpt.com/*'});return tabs.filter(t=>globalThis.ChatFlowCore.route(t.url)?.chat).map(t=>({id:t.id,title:String(t.title||'ChatGPT').slice(0,200),scope:contextScope(t.url)}));}
 if(m.type==='studio-link'){
   if(m.rev!==old.rev)throw Error('Проект изменился. Обновите Studio.');const p=old.projects.find(x=>x.id===m.project),t=p?.tasks.find(x=>x.id===m.task&&x.run===m.run);const card=S.capsule(p,t);
   if(!Number.isInteger(m.tab))throw Error('Некорректная вкладка');const tab=await chrome.tabs.get(m.tab);const route=globalThis.ChatFlowCore.route(tab.url);if(!route?.chat||route.project!==m.scope)throw Error('Вкладка сменила проект. Передача отменена.');
   return serial('context:'+route.project,async()=>{const states=await chrome.storage.session.get(null);if(Object.entries(states).some(([k,v])=>/^chatflow:\d+$/.test(k)&&v?.project===route.project&&activePhases.has(v.phase)))throw Error('Сначала остановите диспетчер этого проекта.');const current=await readContext(route.project);return saveContext(route.project,{enabled:true,card},current.rev,{project:p.id,task:t.id,run:t.run,revoked:false});});
 }
 let next;if(m.type==='import'){if(m.rev!==old.rev)throw Error('Данные изменились; обновите страницу');next=S.validate(m.data);next.rev=old.rev+1;}else if(m.type==='apply'){next=S.apply(old,m.action)}else throw Error('Неизвестное действие');await commitStudio(next,m.type==='import');return next;
}
// Global user-controlled availability, independent from each chat's run state.
const availabilityKey='chatflow-availability';
async function availability(){const v=(await chrome.storage.local?.get?.(availabilityKey))?.[availabilityKey];return {enabled:v?.enabled!==false,rev:Number.isSafeInteger(v?.rev)&&v.rev>=0?v.rev:0};}
function popupSender(sender){if(!chrome.runtime.getURL||!chrome.runtime.id||sender.id!==chrome.runtime.id)return false;const base=chrome.runtime.getURL('popup.html');return sender.url===base||sender.url===base+'?view=dashboard';}
function disabledRun(st){return {...pausedState(st,'ChatFlow выключен пользователем. Запусти цикл вручную после включения.'),armed:false};}
async function updateAvailability(enabled){
 const prev=await availability();if(prev.enabled===enabled)return prev;
 const next={enabled,rev:prev.rev+1};await chrome.storage.local.set({[availabilityKey]:next});
 // Invalidate all old runs, including their durable refresh checkpoints.
 const all=await chrome.storage.session.get(null);
 for(const [k,v] of Object.entries(all)){if(/^chatflow:\d+$/.test(k)&&v&&activePhases.has(v.phase))await put(k,disabledRun(v));if(k.startsWith('chatflow-watch:'))await chrome.storage.session.remove(k);}
 const local=await chrome.storage.local.get(null);const backups=Object.keys(local).filter(k=>k.startsWith('chatflow-run-backup:'));if(backups.length)await chrome.storage.local.remove(backups);
 const tabs=await chrome.tabs.query({url:'https://chatgpt.com/*'});
 await Promise.allSettled(tabs.map(async tab=>{if(tab.id==null)return;try{await chrome.action?.setBadgeText({tabId:tab.id,text:enabled?'':'OFF'});}catch{}try{await chrome.tabs.sendMessage(tab.id,{type:'availability-changed',value:next});}catch{}}));
 try{await chrome.action?.setBadgeText({text:enabled?'':'OFF'});}catch{}
 await badge();return next;
}
// A separate bounded local ring survives reloads, tab closure and session loss.
// Never accept free-form text, raw URLs, message content or arbitrary fields.
const diagnosticKey='chatflow-diagnostics-v1';
const diagnosticCodes=new Set(['phase','manual-stop','done','route-stop','safety-stop','storage-stop','storage-recovered','other-stop','route-hold','route-restored','route-identity-observed','work-click','report-eligible','report-queued','report-restored','report-not-eligible','report-cancelled','report-draft-protected','report-wait-editor','report-preflight','report-reserved','report-click','tick-error','pulse','background-stop','background-reject','reply-reassociated','reply-identity-wait','completion-hold','rollover-intent','rollover-rejected','preflight-retry','preflight-rejected','preflight-intent','report-completed','notification','network-interrupted','network-recovery-request','task-safety-blocked','independent-claimed','independent-completed']);
const diagnosticDetails=new Set(['','route-unrecognized','route-timeout','origin-timeout','lease','storage','safety','quota','delivery','editor','button','network','foreign-message','project-load','dialog','answer','other','report-timeout','not-armed','route-changed','context-limit','evidence-changed','stale-document','revoked','scope-changed','type-error','reference-error','plugin-selected','editor-before-fill','editor-remounted','preflight-changed','attachments','draft-changed','tail-changed','editor-focus','dispatcher-error','stall','threshold','manual','editor-write','transcript-unrecognized','pending-missing','history-not-loaded','generation-interrupted','no-progress','editor-busy','request-identity','tail-missing','notification-error','notification-unavailable','notification-denied','notification-timeout','notification-accepted','audio-unavailable','audio-muted','audio-coalesced','audio-started','audio-error','revalidate']);
async function appendDiagnostic(tabId,data){
 if(!chrome.storage.local?.get||!diagnosticCodes.has(data?.code))return {ok:false};
 const clean={at:Date.now(),version:chrome.runtime.getManifest?.().version||'0.6.36',tab:tabId,code:data.code,detail:diagnosticDetails.has(data.detail)?data.detail:''};
 for(const k of ['phase','route','pending','terminal']){const allowed={phase:['idle','active','waiting','sending','handoff','rollover','paused','done'],route:['standalone','project-chat','project-root','unknown'],pending:['','work','resume','handoff'],terminal:['','SAFETY','BLOCKED','NEED_USER','DONE','AMBIGUOUS','LIMIT','UI_EDITOR','UI_UNSTABLE','UI_DIALOG','DELIVERY_UNKNOWN','ROUTE_HOLD','PROJECT_LOAD','NETWORK','NETWORK_ERROR','STREAM_ERROR','NETWORK_INTERRUPTED','UNMARKED']}[k];if(allowed.includes(data[k]))clean[k]=data[k];}
 if(typeof data.shape==='string'&&data.shape.length<=100&&/^(?:(?:g|c|project|chat|share|work|codex|apps|new|project-id|id)(?:\/(?:g|c|project|chat|share|work|codex|apps|new|project-id|id))*)?$/.test(data.shape))clean.shape=data.shape;
 for(const k of ['project','chat','expectedProject','expectedChat','observedChat','originChat'])if(typeof data[k]==='string'&&/^[0-9a-f]{0,8}$/.test(data[k]))clean[k]=data[k];
 for(const k of ['armed','clicked','clickInvoked','confirmed','reportQueued','reportReserved','online','busy','editor','after','finalFeedback','requestIdPresent','replyIdPresent','requestTextMatches','transferEnabled','pluginSelected','countTransfer','contextNotice','contextTextSeen','contextActionSeen','contextPairSeen','contextNativeSeen','contextInTurn','contextRejected'])if(typeof data[k]==='boolean')clean[k]=data[k];
 for(const k of ['total','rolls','round','users','answers','expectedUsers','threshold','transferMinutes','editorCount','rollVerified'])if(Number.isSafeInteger(data[k])&&data[k]>=0&&data[k]<=100000)clean[k]=data[k];
 if(['managed','custom','default'].includes(data.commandSource))clean.commandSource=data.commandSource;
 for(const k of ['stallMs','sinceSendMs'])if(Number.isSafeInteger(data[k])&&data[k]>=0&&data[k]<=864000000)clean[k]=data[k];
 const old=(await chrome.storage.local.get(diagnosticKey))[diagnosticKey];
 const cutoff=clean.at-7*86400000;const list=Array.isArray(old)?old.filter(x=>x&&Number.isFinite(x.at)&&x.at>=cutoff).slice(-1499):[];
 list.push(clean);await chrome.storage.local.set({[diagnosticKey]:list});return {ok:true};
}
function backgroundDiagnostic(id,code,detail,st){serial('diagnostics',()=>appendDiagnostic(id,{code,detail,phase:st?.phase,armed:!!st?.armed,clicked:!!st?.pending?.clicked,confirmed:!!st?.pending?.confirmed,pending:st?.pending?.kind||'',terminal:st?.terminalStop?.status||''})).catch(()=>{});}
chrome.runtime.onMessage.addListener((message, sender, reply) => {
  if(popupSender(sender)&&message?.type==='attention-audio-test'){serial('attention',()=>playAttentionSound(true)).then(status=>reply({ok:status==='audio-started',status}),()=>reply({ok:false,status:'audio-error'}));return true;}
  if(popupSender(sender)&&['availability-get','availability-set','panel-show'].includes(message?.type)){
    serial('studio',async()=>{if(message.type==='availability-get')return {ok:true,value:await availability()};if(message.type==='availability-set'){if(typeof message.enabled!=='boolean')return {ok:false};return {ok:true,value:await updateAvailability(message.enabled)};}if(!Number.isInteger(message.tabId)||!(await availability()).enabled)return {ok:false};const tab=await chrome.tabs.get(message.tabId);if(new URL(tab.url).origin!=='https://chatgpt.com')return {ok:false};const r=await chrome.tabs.sendMessage(tab.id,{type:'panel-show'});return {ok:r?.ok===true};}).then(reply,()=>reply({ok:false}));return true;
  }
  if(studioSender(sender)){serial('studio',()=>studioWork(message)).then(data=>reply({ok:true,data}),e=>reply({ok:false,error:String(e.message||e)}));return true;}
  if (!allowed(sender)) return;
  if(message?.type==='availability-get'){availability().then(value=>reply({ok:true,value}),()=>reply({ok:false}));return true;}
  if(message?.type==='attention-get'){chrome.storage.session.get(attentionKey).then(db=>reply({ok:true,value:attentionSummary(db)}),()=>reply({ok:false}));return true;}
  if(message?.type==='open-dashboard'){Promise.resolve().then(()=>chrome.tabs.create({url:chrome.runtime.getURL('popup.html')+'?view=dashboard'})).then(()=>reply({ok:true}),()=>reply({ok:false}));return true;}
  if(['context-get','context-save','context-progress','context-check','context-unlink'].includes(message?.type)){
    let scope=contextScope(sender.url);if(!scope&&!(message.type==='context-get'&&message.route)){reply({ok:false,error:'Неподдерживаемый чат'});return;}
    serial('studio',async()=>{if(message.type==='context-get'){if(message.route){const C=globalThis.ChatFlowCore,source=C.route(sender.url),target=C.route(message.route),doc=sender.documentId?await get(documentKey(sender.tab.id)):null;let tabUrl=sender.tab.url;try{if(chrome.tabs.get)tabUrl=(await chrome.tabs.get(sender.tab.id)).url||tabUrl;}catch{throw Error('Маршрут недоступен');}if(!target||C.route(tabUrl)?.canonical!==target.canonical||(doc&&doc!==sender.documentId)||(source?.project!==target.project&&!(doc&&doc===sender.documentId&&(!source||source.chat===target.chat))))throw Error('Не подтверждён текущий адрес карточки');scope=target.project;}return readContext(scope);}if(message.type==='context-progress')return saveProgress(scope,message,sender);if(message.type==='context-check'){const st=await get(stateKey(sender.tab.id));if(!activePhases.has(st?.phase))throw Error(st?.reason||'Цикл уже остановлен.');const problem=await runProblem(st,scope);if(problem)throw Error(problem);return true;}const states=await chrome.storage.session.get(null);if(Object.entries(states).some(([k,v])=>/^chatflow:\d+$/.test(k)&&v?.project===scope&&activePhases.has(v.phase)))throw Error('Остановите цикл этого проекта перед изменением карточки.');return message.type==='context-unlink'?saveContext(scope,{enabled:false,card:''},message.rev,null,true):saveContext(scope,message.value,message.rev);}).then(data=>reply({ok:true,data}),e=>reply({ok:false,error:String(e.message||e)}));return true;
  }
  const tabId=sender.tab.id, key=stateKey(tabId);
  if(['independent-get','independent-save','independent-claim'].includes(message?.type)){serial('independent',()=>independentWork(message,sender)).then(reply,e=>reply({ok:false,error:String(e.message||e)}));return true;}
  if(message?.type==='diagnostic-event'){serial('diagnostics',()=>appendDiagnostic(tabId,message.data)).then(reply,()=>reply({ok:false}));return true;}
  if(['recovery-get','recovery-save'].includes(message?.type)){
    // During SPA navigation sender.url can still identify the project landing page.
    // Use the browser-reported current tab route, but only within the sender's
    // project and only if it matches the content script's expected chat exactly.
    serial('recovery',async()=>{
      const C=globalThis.ChatFlowCore,source=C?.route(sender.url);if(!C||!chrome.storage.local?.get)return {ok:false};
      const currentDoc=sender.documentId?await get(documentKey(tabId)):null;
      if(currentDoc&&currentDoc!==sender.documentId)return {ok:false};
      let r=source;
      if(message.route){
        const expected=C.route(message.route);if(!expected?.chat||(expected.project!==source?.project&&!(currentDoc&&currentDoc===sender.documentId&&(!source||source.chat===expected.chat))))return {ok:false};
        let tabUrl=sender.tab.url;try{if(chrome.tabs.get)tabUrl=(await chrome.tabs.get(tabId)).url||tabUrl;}catch{return {ok:false};}
        r=C.route(tabUrl||sender.url);if(!r?.chat||r.canonical!==expected.canonical)return {ok:false};
      }
      if(!r?.chat)return {ok:false};
      const k='chatflow-recovery:'+r.canonical,old=(await chrome.storage.local.get(k))[k]||{};
      const recentKey='chatflow-command-history:'+r.project;const recent=(await chrome.storage.local.get(recentKey))[recentKey]||{work:[],resume:[]};
      const profileKey='chatflow-project-preferences:'+r.project;
      if(message.type==='recovery-get'){
        // A renamed project can have an older durable key for this exact chat.
        // No project-wide profile and no fallback when candidate settings conflict.
        if(!old.value&&!old.preferences&&C.stableProjectId(r.project)){
          const all=await chrome.storage.local.get(null),matches=Object.entries(all).filter(([key,v])=>{if(!key.startsWith('chatflow-recovery:')||!validRecovery(v?.value)||!validPreferences(v?.preferences))return false;const a=C.route(key.slice('chatflow-recovery:'.length));return a?.chat===r.chat&&C.stableProjectId(a.project)===C.stableProjectId(r.project);});
          const variants=new Map(matches.map(([,v])=>[JSON.stringify([v.value,v.preferences]),v]));if(variants.size===1){const v=variants.values().next().value;return {ok:true,value:v.value,preferences:v.preferences,recent,fromProfile:true};}
        }
        return {ok:true,value:old.value||null,preferences:old.preferences||null,recent,fromProfile:false};
      }
      const v=message.value;if(!v||typeof v.refresh!=='boolean'||typeof v.transfer!=='boolean'||![v.refreshMinutes,v.transferMinutes].every(n=>Number.isInteger(n)&&n>=1&&n<=120))return {ok:false};
      const next={value:{refresh:v.refresh,refreshMinutes:v.refreshMinutes,transfer:v.transfer,transferMinutes:v.transferMinutes},at:Date.now()};
      if(old.preferences)next.preferences=old.preferences;if(old.inheritedFrom)next.inheritedFrom=old.inheritedFrom;
      if(message.preferences!==undefined){const f=message.preferences;if(!f||!Number.isInteger(f.turns)||f.turns<1||f.turns>200||(f.countTransfer!==undefined&&typeof f.countTransfer!=='boolean')||![f.work,f.resume].every(v=>typeof v==='string'&&v.length<=500&&!/[\r\n\u0000-\u001f]/.test(v)))return {ok:false};next.preferences={turns:f.turns,work:f.work,resume:f.resume,...(typeof f.countTransfer==='boolean'?{countTransfer:f.countTransfer}:{})};}
      // Preferences are durable user data, not a disposable history cache.
      for(const kind of ['work','resume']){const val=next.preferences?.[kind];const arr=Array.isArray(recent[kind])?recent[kind].filter(v=>typeof v==='string'&&v.length<=500):[];recent[kind]=val?[val,...arr.filter(x=>x!==val)].slice(0,12):arr.slice(0,12);}
      const updates={[k]:next,[recentKey]:recent};
      if(message.explicit===true&&!r.standalone&&validPreferences(next.preferences))updates[profileKey]=next;
      await chrome.storage.local.set(updates);return {ok:true};
    }).then(reply,()=>reply({ok:false}));return true;
  }
  if(['history-get','history-save','history-replace'].includes(message?.type)){
    const C=globalThis.ChatFlowCore,source=C?.route(sender.url);if(!C||!chrome.storage.local?.get){reply({ok:false});return;}
    serial('history',async()=>{
      const doc=sender.documentId?await get(documentKey(tabId)):null;if(doc&&doc!==sender.documentId)return {ok:false};
      let r=source;if(message.route){const target=C.route(message.route);if(!target?.chat||(target.project!==source?.project&&!(doc&&doc===sender.documentId&&(!source||source.chat===target.chat))))return {ok:false};let url=sender.tab.url;try{if(chrome.tabs.get)url=(await chrome.tabs.get(tabId)).url||url;}catch{return {ok:false};}r=C.route(url||sender.url);if(!r?.chat||r.canonical!==target.canonical)return {ok:false};}
      if(!r?.chat)return {ok:false};const hkey='chatflow-history:'+r.canonical;
      const old=(await chrome.storage.local.get(hkey))[hkey];
      const revision=Number.isSafeInteger(old?.revision)?old.revision:0;
      if(message.type==='history-get')return {ok:true,counter:old?.counter||null,revision};
      if((message.revision??0)!==revision)return {ok:false,stale:true};
      const replacing=message.type==='history-replace';if(replacing){const st=await get(stateKey(tabId)),doc=sender.documentId?await get(documentKey(tabId)):null;if(activePhases.has(st?.phase)||(doc&&doc!==sender.documentId))return {ok:false};}
      const c=message.counter;if(c?.chat!==r.chat||!Number.isSafeInteger(c.count)||c.count<0||c.count>100000||!Array.isArray(c.ids)||c.ids.length>400||!c.ids.every(v=>typeof v==='string'&&v.length<=200)||!Array.isArray(c.aliases)||c.aliases.length>400||!c.aliases.every(v=>Array.isArray(v)&&v.length===2&&v.every(k=>typeof k==='string'&&k.length<=200)))return {ok:false};
      // Do not store message bodies or URL parameters. Limit history metadata to 30 chats.
      if(!replacing&&old?.counter?.count>c.count)return {ok:true,revision};
      await chrome.storage.local.set({[hkey]:{counter:{chat:c.chat,count:c.count,ids:c.ids,aliases:c.aliases},at:Date.now(),revision:revision+(replacing?1:0)}});
      const all=await chrome.storage.local.get(null);const keys=Object.keys(all).filter(k=>k.startsWith('chatflow-history:')).sort((a,b)=>(all[b].at||0)-(all[a].at||0));
      if(keys.length>30)await chrome.storage.local.remove(keys.slice(30));return {ok:true,revision:revision+(replacing?1:0)};
    }).then(reply,()=>reply({ok:false}));return true;
  }
  if (message?.type === 'identity') {reply({tabId});return;}
  if (message?.type === 'state-get') {
    serial('studio',()=>serial(tabId,async()=>{await startupCleanup;let st=await get(key);if(!st){st=await restoreCheckpoint(tabId,sender.tab?.url||checkpointUrl(sender));if(st)await put(key,st);}if(sender.documentId)await put(documentKey(tabId),sender.documentId);const avail=await availability();if(!avail.enabled&&activePhases.has(st?.phase)){st=disabledRun(st);await put(key,st);await chrome.storage.local?.remove?.(backupKey(tabId));}if(activePhases.has(st?.phase)){const problem=await runProblem(st,runScope(st,runUrl(st,sender)));if(problem){await stopStored(tabId,st,problem);st=await get(key);}}let independent=null;if(chrome.storage.local?.get&&globalThis.ChatFlowCore){const r=independentSender(sender)||independentRoute(sender.tab?.url||sender.url);if(r){independent=await serial('independent',async()=>{const db=await independentDB();return independentView(db,r,avail);});if(independent.blocked){st={...(st||{owner:tabId}),project:r.project,chat:r.chat,phase:'paused',armed:true,safetyBlocked:r.canonical,terminalStop:{route:new URL(r.canonical).pathname,status:'SAFETY'},reason:'Задача заблокирована. Автоматический повтор запрещён.'};delete st.pending;delete st.safeReportQueue;await put(key,st);}}}return {state:st,availability:avail,independent};})).then(reply,()=>reply({error:true}));return true;
  }
  if (message?.type === 'state-put' && message.state?.owner===tabId) {
    if(JSON.stringify(message.state).length>120000){reply({ok:false});return;}
    serial('studio',()=>serial(tabId,async()=>{const old=await get(key);const avail=await availability();if((message.availabilityRev!==undefined&&message.availabilityRev!==avail.rev)||(activePhases.has(message.state.phase)&&(!avail.enabled||(message.availabilityRev??0)!==avail.rev)))return {ok:false,revoked:true,error:'ChatFlow отключён или изменено состояние активации.'};const currentDoc=sender.documentId?await get(documentKey(tabId)):null;if(currentDoc&&currentDoc!==sender.documentId){backgroundDiagnostic(tabId,'background-reject','stale-document',message.state);return {ok:false,stale:true};}if(activePhases.has(message.state.phase)){const problem=await runProblem(message.state,runScope(message.state,runUrl(message.state,sender)));if(problem){await stopStored(tabId,message.state,problem);return {ok:false,revoked:true,error:problem};}}const independent=await serial('independent',()=>independentState(message.state,old,sender));if(!independent.ok)return independent;await checkpointTransferPreferences(tabId,message.state,sender);await put(key,message.state);try{await checkpointState(tabId,message.state,runUrl(message.state,sender));}catch{try{await chrome.storage.local.remove(backupKey(tabId));}catch{}}if(W&&(!activePhases.has(message.state.phase)||!activePhases.has(old?.phase))){await chrome.storage.session.remove(watchKey(tabId));}if(old?.phase!==message.state.phase||old?.armed!==message.state.armed||old?.terminalStop?.status!==message.state.terminalStop?.status||old?.attentionRoute!==message.state.attentionRoute)await badge();return {ok:true,kick:independent.kick===true};})).then(v=>{reply({ok:v?.ok===true,...(!v?.ok?v:{})});if(v?.kick)openIndependentTargets().catch(()=>{});},()=>reply({ok:false}));return true;
  }
  if(message?.type==='watch-pulse'&&W){serial(tabId,()=>pulse(tabId,message,sender)).then(reply,()=>reply({ok:false}));return true;}
});
async function inspect(id){return serial('studio',()=>serial(id,async()=>{
 if(!(await availability()).enabled)return;
 const s=await get(stateKey(id));if(!activePhases.has(s?.phase))return;
 let tab;try{tab=await chrome.tabs.get(id);}catch{return;}
 const problem=await runProblem(s,runScope(s,tab.url));if(problem){await stopStored(id,s,problem);return;}
 const w=await get(watchKey(id));const d=W.decision(s,w,tab,Date.now(),globalThis.navigator?.onLine);
 if(!w){await badge(id,d.status);return;}
 if(d.status==='recover'){
   // Commit recovery budget before reload; never auto-send from the worker.
   const next={...w,recoveries:(w.recoveries||0)+1,status:'reloaded',recoveredAt:Date.now(),cause:d.cause};
   await put(watchKey(id),next);await badge(id,'recover');
   try{const current=await chrome.tabs.get(id);if(current.url!==tab.url||current.status==='loading')throw Error('route or loading changed');await chrome.tabs.reload(id);}catch{next.status='failed';await put(watchKey(id),next);await badge(id,'failed');}
 }else if(w.status!==d.status){await put(watchKey(id),{...w,status:d.status,cause:d.cause});await badge(id,d.status);}
}));}
if(W&&chrome.alarms){
 const name='chatflow-watchdog';
 const ensure=async()=>{try{if(!await chrome.alarms.get(name))await chrome.alarms.create(name,{periodInMinutes:1});}catch{}};
 ensure();chrome.runtime.onStartup?.addListener(ensure);chrome.runtime.onInstalled?.addListener(ensure);
 chrome.alarms.onAlarm.addListener(async alarm=>{if(alarm.name!==name)return;try{const all=await chrome.storage.session.get(null);await Promise.allSettled(Object.keys(all).filter(k=>/^chatflow:\d+$/.test(k)).map(k=>inspect(Number(k.split(':')[1]))));await badge();await openIndependentTargets();}catch{}});
}
chrome.tabs.onRemoved.addListener(id=>{serial(id,async()=>{if(chrome.storage.local?.get&&globalThis.ChatFlowCore)await serial('independent',async()=>{const db=await independentDB();let changed=false;for(const q of Object.values(db.queues))for(const t of q.tasks)if(t.status==='running'&&t.tab===id){t.status='paused';q.active=false;changed=true;}if(changed)await saveIndependent(db);});await chrome.storage.session.remove(stateKey(id));await chrome.storage.session.remove(documentKey(id));if(chrome.storage.local?.remove)await chrome.storage.local.remove(backupKey(id));if(W)await chrome.storage.session.remove(watchKey(id));await badge();}).catch(()=>{});});

chrome.tabs.onUpdated?.addListener((id,change)=>{if(change.url||change.status==='complete')badge();});
