(async function(){
'use strict';
if(document.getElementById('chatflow-host'))return;
let startupAttempts=0,startupTimer=null,startupBusy=false;
let contextLost=false,tickTimer;
let dispatcherFailures=0;
let retireContext=()=>{contextLost=true;};
async function initialize(){
const C=globalThis.ChatFlowCore;
// Reloading an extension invalidates the old document's Chrome API context.
// This is terminal for this script instance, not a transient network failure.
async function runtimeMessage(message){
  if(contextLost)return null;
  let timer;
  try{const task=chrome.runtime.sendMessage(message);if(!['identity','state-get','recovery-get','context-get','history-get','availability-get','independent-get','attention-get'].includes(message.type))return await task;return await Promise.race([task,new Promise((_,reject)=>{timer=window.setTimeout(()=>reject(Error('Хранилище не ответило на чтение')),8000);})]);}
  catch(e){if(/extension context invalidated/i.test(String(e?.message||e))){retireContext();return null;}throw e;}finally{if(timer!==undefined)window.clearTimeout(timer);}
}
async function startupRequest(type){for(let i=0;i<5;i++){try{const v=await runtimeMessage({type});if(v&&!v.error)return v;}catch{}if(contextLost)return null;if(i<4)await new Promise(r=>setTimeout(r,300*(i+1)));}return null;}
const id=await startupRequest('identity');
if(!id||id.tabId==null)return false;
let availability={enabled:true,rev:0};let s,independentView=null;try{const reply=await startupRequest('state-get');if(!reply||reply.error||!Object.hasOwn(reply,'state'))return false;s=reply.state;independentView=reply.independent||null;if(reply.availability)availability=reply.availability;}catch{return false;}
if(!s||s.owner!==id.tabId)s={owner:id.tabId,phase:'idle',log:[],total:0,round:0,rolls:0,missing:0};
delete s.safeReportQueue;delete s.safeReportRequest;
if(s.terminalStop?.status==='SAFETY'&&s.terminalStop.route===location.pathname){s.safetyBlocked=C.route(location.href)?.canonical;s.phase='paused';delete s.pending;}
if(s.armed===undefined)s.armed=['active','waiting','sending','rollover','handoff'].includes(s.phase);
// Restore an active run in the same project after navigation/reload. Never re-click a pending command.
if(s.phase==='rollover'&&s.payload){s.phase='paused';s.reason='Обновление версии. Запусти диспетчер заново.';delete s.payload;}
if(['active','waiting','sending','rollover','handoff'].includes(s.phase)){s.started=Date.now();if(s.pending){s.pending.at=Date.now();if(s.pending.clicked&&!Number.isFinite(s.pending.sentAt)){s.pending.sentAt=Date.now();delete s.stallClock;}}if(s.phase==='rollover')s.rollStarted=Date.now();}
let writingDraft=false;
let approvedDraft=s.retryDraft&&s.retryDraft.route===location.pathname?{...s.retryDraft}:null;
if(s.phase==='sending'&&!s.pending?.clicked){
  const p=s.pending;const r=C.route(location.href);
  if(p&&r&&p.route===location.pathname&&r.project===s.project){
    approvedDraft=unsentCheckpoint(p);s.retryDraft={...approvedDraft};s.phase=p.kind==='resume'?'rollover':'active';s.reason='Страница обновилась до нажатия. Проверяем состояние перед отправкой.';delete s.pending;
  }else{s.phase='paused';s.reason='Маршрут изменился до отправки. Проверь черновик.';delete s.pending;}
}

// DOM identity is only valid in this document; never serialize a node.
let beforeUserNode=null, confirmedUserNode=null, transferUserNode=null;
let passiveTail=null, tailMissingSince=null, emptyStartPermit=null, rollEvidenceRestored=false;
function pinTail(r,x){tailMissingSince=null;passiveTail=x?.users?{route:r.canonical,userId:x.userId,user:C.normalize(x.user),answerId:x.after&&!x.stop?x.answerId:'',answer:x.after&&!x.stop?C.normalize(x.answer):''}:null;}
function tailAvailable(r,x){
  const a=passiveTail;if(!a||a.route!==r.canonical){pinTail(r,x);return true;}
  if(!x.users)return false;
  if(a.userId&&x.userId&&a.userId!==x.userId)return false;
  if(a.user!==C.normalize(x.user))return false;
  if(a.answerId&&x.answerId&&a.answerId!==x.answerId&&a.answer!==C.normalize(x.answer))return false;
  return true;
}
let lastPulse=-Infinity;
// A fresh safety stop may request one read-only report, never a work retry.
let autoReport=null,safeReportBusy=false;
let diagnosticLast="", diagnosticAt=-Infinity;
// The scroll scan is document-local; never reuse an old "complete" flag after reload.
let historyScan=null, historyChecked=null, historyFailed=null, historyRestoring=null, historyRoute=null, historyScrolled=false, historyRetryAt=0, historyRetryCount=0, historyManualKey=null, historyDeadline=null, historyAnchor=null, historyManualDraft=null, historyReplacePending=null;
const HISTORY_BUDGET=90000, HISTORY_MAX_RETRIES=1;
let stallWatch=null,editorWaitNotified=false,dialogWaitNotified=false;
const MINUTE=60000;
const policyDefaults={refresh:true,refreshMinutes:10,transfer:true,transferMinutes:30};
function policy(value){return {refresh:typeof value?.refresh==='boolean'?value.refresh:true,refreshMinutes:C.bounded(value?.refreshMinutes,1,120,10),transfer:typeof value?.transfer==='boolean'?value.transfer:true,transferMinutes:C.bounded(value?.transferMinutes,1,120,30)};}
let recentCommands={work:[],resume:[]};
let policyScope=null,policyLoading=false,policySeq=0,policyError='',policyRetryAt=0;
const policyEdits=new Map();
function currentPolicy(){return policy(s.recoveryPolicy);}
function showPolicy(){const v=currentPolicy(),r=C.route(location.href),locked=running()||lockBusy||policyLoading||!!s.technicalHold;for(const [id,val] of [['busyRecovery',v.refresh],['stallTransfer',v.transfer]])if($(id)){$(id).checked=val;$(id).disabled=locked||(id==='stallTransfer'&&!!r?.standalone);}for(const [id,val,on] of [['refreshMinutes',v.refreshMinutes,v.refresh],['transferMinutes',v.transferMinutes,v.transfer]])if($(id)){$(id).value=String(val);$(id).disabled=locked||!on||(id==='transferMinutes'&&!!r?.standalone);}if($('recoveryStatus'))$('recoveryStatus').textContent=policyLoading?'Загрузка настроек…':policyError||'Настройки сохранены для этого чата. Менять после остановки.';}
function preferences(r){const p=s.prompts?.project===r.project?s.prompts:null;return {turns:C.bounded(s.turns,1,200,C.defaults.turns),work:p?.work||'',resume:p?.resume||'',...(typeof s.countTransfer==='boolean'?{countTransfer:s.countTransfer}:{})};}
async function savePreferences(r,explicit=false){if(!r?.chat)return false;const result=await runtimeMessage({type:'recovery-save',route:r.canonical,value:currentPolicy(),preferences:preferences(r),explicit});return result?.ok===true;}
// Freeze the source settings before navigation. A pause is not permission to
// replace them with defaults while a new chat's durable settings are pending.
function transferredPreferences(r){const f=s.preferenceTransfer;return f?.target===r?.canonical&&f.project===r.project?f:null;}
function applyPreferenceBundle(r,f){s.recoveryPolicy=policy(f.value);s.turns=C.bounded(f.preferences?.turns,1,200,C.defaults.turns);s.prompts={project:r.project,work:C.command(f.preferences?.work,''),resume:C.command(f.preferences?.resume,'')};if(typeof f.preferences?.countTransfer==='boolean')s.countTransfer=f.preferences.countTransfer;else delete s.countTransfer;}
// Only same-tab source settings may initialize a new, unconfigured chat.
// A known target always wins; never inherit a project-wide last-writer profile.
function manualSource(r){const from=C.route(s.preferencesScope);return r&&!r.standalone&&!policyEdits.has(from?.canonical)&&from?.chat&&from.project===r.project&&from.canonical!==r.canonical&&s.recoveryScope===from.canonical?from:null;}
function rememberManualRoot(r){const from=manualSource(r);if(!r?.chat&&from&&!running()){if(s.manualPreferences?.from!==from.canonical){s.manualPreferences={from:from.canonical,project:from.project,value:currentPolicy(),preferences:preferences(from)};persist();}}else if(s.manualPreferences&&r?.project!==s.manualPreferences.project){delete s.manualPreferences;persist();}}
function manualInheritance(r,result){if(result.preferences||result.value||!r?.chat)return null;const from=manualSource(r);if(!from)return null;const x=snap();if(x.assist||x.users>1)return null;const saved=s.manualPreferences;return saved?.from===from.canonical&&saved.project===r.project?saved:{from:from.canonical,project:r.project,value:currentPolicy(),preferences:preferences(from)};}
async function loadPolicy(){
 const r=C.route(location.href);rememberManualRoot(r);if(!r?.chat||policyLoading||Date.now()<policyRetryAt)return;
 const edit=policyEdits.get(r.canonical);
 if(edit){
  applyPreferenceBundle(r,edit);policyScope=r.canonical;s.preferencesScope=r.canonical;s.recoveryScope=r.canonical;
  $('roll').value=String(s.turns);syncPromptFields(true);
  await saveEditedPreferences(r);return;
 }
 if(policyScope===r.canonical)return;
 const seq=++policySeq;recentCommands={work:[],resume:[]};policyLoading=true;policyError='';
 showPolicy();render();
 try{
   const result=await runtimeMessage({type:'recovery-get',route:r.canonical});
   if(seq!==policySeq||C.route(location.href)?.canonical!==r.canonical)return;
   if(result?.ok!==true)throw Error('storage');
   // Re-evaluate the current state AFTER the asynchronous read. In particular,
   // a transfer may have been paused between the request and its reply.
   const inherited=transferredPreferences(r)||manualInheritance(r,result),isRun=running()&&s.project===r.project&&s.chat===r.chat&&s.preferencesScope===r.canonical;
   const known=s.preferencesScope===r.canonical&&s.recoveryScope===r.canonical;
   const f=result.preferences;recentCommands=result.recent||{work:[],resume:[]};
   if(inherited){applyPreferenceBundle(r,inherited);}
   else if(!isRun){s.recoveryPolicy=policy(result.value||(known?currentPolicy():policyDefaults));if(f){s.turns=C.bounded(f.turns,1,200,C.defaults.turns);s.prompts={project:r.project,work:C.command(f.work,''),resume:C.command(f.resume,'')};if(typeof f.countTransfer==='boolean')s.countTransfer=f.countTransfer;else delete s.countTransfer;}else if(!known){s.turns=C.defaults.turns;delete s.prompts;delete s.countTransfer;}}
   else{s.recoveryPolicy=currentPolicy();}
   s.recoveryScope=r.canonical;s.preferencesScope=r.canonical;policyScope=r.canonical;policyRetryAt=0;
   $('roll').value=String(C.bounded(s.turns,1,200,C.defaults.turns));syncPromptFields(true);
   if(inherited||isRun||result.fromProfile||!result.value||!f){if(!await savePreferences(r)){policyScope=null;policyRetryAt=Date.now()+5000;policyError='Настройки пока не записаны. Повторим после восстановления связи.';}}
   if(C.route(location.href)?.canonical!==r.canonical){policyScope=null;return;}
   if(inherited&&policyScope===r.canonical&&s.preferenceTransfer===inherited)delete s.preferenceTransfer;
   if(policyScope===r.canonical)delete s.manualPreferences;
   persist();
 }catch{
   if(seq===policySeq&&C.route(location.href)?.canonical===r.canonical){policyScope=null;policyRetryAt=Date.now()+5000;policyError='Хранилище настроек временно недоступно. Повторим автоматически.';}
 }finally{if(seq===policySeq){policyLoading=false;showPolicy();render();}}
}
async function changePolicy(e){
 if(e?.isTrusted!==true||running()||lockBusy||policyLoading||s.technicalHold)return;
 const r=C.route(location.href);if(!r?.chat||policyScope!==r.canonical)return;
 s.recoveryPolicy=policy({refresh:$('busyRecovery').checked,refreshMinutes:$('refreshMinutes').value,transfer:$('stallTransfer').checked,transferMinutes:$('transferMinutes').value});
 showPolicy();
 await saveEditedPreferences(r);
}
async function saveEditedPreferences(r){
 if(transferredPreferences(r))delete s.preferenceTransfer;
 const value=currentPolicy();
 policyEdits.set(r.canonical,{value,preferences:preferences(r)});
 policyLoading=true;policyError='';showPolicy();render();
 try{
  if(!await savePreferences(r,true))throw Error('storage');
  policyEdits.delete(r.canonical);policyRetryAt=0;
  if(C.route(location.href)?.canonical!==r.canonical)return false;
  s.preferencesScope=r.canonical;s.recoveryScope=r.canonical;
  s.recoverBusy=value.refresh;s.stallTransfer=value.transfer&&!r.standalone;
  await persist();
  return true;
 }catch{
  policyRetryAt=Date.now()+5000;
  policyError='Настройки пока не записаны. Повторим после восстановления связи.';
  return false;
 }finally{policyLoading=false;showPolicy();render();}
}
function stallLabel(){const v=currentPolicy(),r=C.route(location.href),options=[];if(v.refresh)options.push('обновление '+v.refreshMinutes+' мин');if(v.transfer&&!r?.standalone)options.push('новый чат '+v.transferMinutes+' мин');return options.length?options.join(' · '):'автовосстановление выключено';}
function paintStall(){const last=s.lastTransfer,r=C.route(location.href),el=$('lastTransfer');if(el){el.hidden=!last||last.project!==r?.project||!(last.target===r.canonical||last.from===r.canonical||running()&&s.phase==='rollover');if(!el.hidden)el.textContent='Последний перенос: '+last.reason;}if($('recoverySummary'))$('recoverySummary').textContent='При зависании: '+stallLabel()+'.';if($('stallInfo')){const a=$('stallInfo');a.hidden=!stallWatch||!running();if(!a.hidden)a.textContent='Без изменений: '+Math.max(0,Math.floor((Date.now()-stallWatch.since)/MINUTE))+' мин · '+stallLabel();}}
function clearStall(){stallWatch=null;if(s.stallClock){delete s.stallClock;persist();}}
let historyInfo='Проверяем историю…';
let startBusy=false,lockBusy=false, stableKey='', stableSince=0, inflight=false, leaseRelease=null, saveQueue=Promise.resolve(true), saveFailed=false, persistRunner=null, persistRevision=0, persistedRevision=0, persistWaiters=[], persistBackoff=1000, emptySince=null, dialogSince=null, epoch=0;
const host=document.createElement('div');host.id='chatflow-host';document.documentElement.append(host);
const shadow=host.attachShadow({mode:'open'});
shadow.innerHTML=`<style>
:host{all:initial;position:fixed;right:16px;bottom:16px;z-index:2147483647;font:14px/1.45 system-ui,-apple-system,Segoe UI,sans-serif;color:#e5eaf4;--bg:#111827;--surface:#1c2637;--line:#354258;--muted:#a9b8cb;--ink:#eef3fb;--accent:#5eead4}*{box-sizing:border-box}[hidden]{display:none!important}section{width:350px;max-width:calc(100vw - 32px);max-height:calc(100vh - 32px);overflow:auto;background:var(--bg);border:1px solid var(--line);border-radius:18px;box-shadow:0 12px 40px #0007;padding:15px}header,.row,.buttons{display:flex;align-items:center;gap:8px}header{justify-content:space-between;margin-bottom:12px}.brand{font-size:17px;font-weight:750;letter-spacing:-.4px}.version{font-size:10px;font-weight:500;color:var(--muted);margin-left:4px}small,.hint{display:block;color:var(--muted);font-size:11px;line-height:1.55}button,input,textarea{font:inherit}button{background:var(--surface);color:var(--ink);border:1px solid var(--line);border-radius:9px;padding:8px 11px;min-height:36px;font-weight:650;cursor:pointer}button:disabled{opacity:.42;cursor:default}button:focus-visible,input:focus-visible,textarea:focus-visible,summary:focus-visible{outline:2px solid var(--accent);outline-offset:2px}#min{min-height:30px;padding:2px 10px;font-size:17px}#state{font-size:13px;font-weight:700;color:#a7f3d0;margin-bottom:5px;overflow-wrap:anywhere}#state[data-phase="paused"]{color:#fde68a}#state[data-phase="idle"]{color:var(--ink)}#reason{color:var(--muted);font-size:12px;line-height:1.45;overflow-wrap:anywhere}#reason:empty{display:none}.statusbox{background:var(--surface);border:1px solid var(--line);border-radius:12px;padding:11px 12px;margin-bottom:10px}.counter{display:flex;align-items:center;justify-content:space-between;margin-top:12px;font-size:12px;color:var(--muted)}#count{font-size:22px;font-weight:750;color:var(--ink);font-variant-numeric:tabular-nums}#scopeHint{margin-top:5px}.buttons{margin:9px 0;flex-wrap:wrap}#start{background:#087e68;border-color:#0b9178;flex:1;min-height:43px}#stop{background:#442b35;border-color:#79444f;min-height:43px}#new{width:100%;min-height:38px}label{display:flex;justify-content:space-between;align-items:center;gap:8px;margin:9px 0;font-size:12px}input{width:68px;background:#0b1220;color:var(--ink);border:1px solid var(--line);border-radius:7px;padding:6px}input[type=checkbox]{width:19px!important;height:19px;accent-color:#087e68}input.command{width:100%;margin:4px 0 8px}label.commandLabel{display:block;margin-bottom:0}textarea{width:100%;min-height:120px;resize:vertical;background:#0b1220;color:var(--ink);border:1px solid var(--line);border-radius:9px;padding:9px}details{border-top:1px solid var(--line);padding:10px 0 0;margin-top:10px}summary{cursor:pointer;font-size:13px;font-weight:650;color:var(--ink)}details p{font-size:12px;color:var(--muted);margin:8px 0}#contextStatus{display:block;color:var(--accent);margin-top:8px;overflow-wrap:anywhere}#log{font:11px/1.45 ui-monospace,monospace;max-height:115px;overflow:auto;white-space:pre-wrap;overflow-wrap:anywhere;color:var(--muted);margin-top:8px}#contextSave{background:#087e68}#contextUnlink{font-size:11px}#contextDetails .buttons button{flex:1;font-size:12px}.quick{border:1px solid var(--line);border-radius:10px;padding:0 10px;margin:10px 0}.quick label{margin:7px 0}.footerhint{margin-top:10px;font-size:10px}#contextDetails>small{margin:7px 0}@media(prefers-color-scheme:light){:host{--bg:#fff;--surface:#f0f4f8;--line:#cbd5e1;--muted:#52647a;--ink:#17263a;--accent:#087e68;color:var(--ink)}input,textarea{background:#fff}#state{color:#087e68}#state[data-phase="paused"]{color:#925500}#start,#contextSave,#stop{color:#fff}}#dashboardOpen{font-size:11px;min-height:30px;padding:4px 8px}#settings{padding-top:10px}#settings>details{padding-left:9px}#settings>summary{font-size:12px}.secondary{font-size:10px;font-weight:400;color:var(--muted)}.progressTrack{height:5px;border-radius:4px;background:var(--line);overflow:hidden;margin:6px 0}.progressTrack i{height:100%;display:block;background:var(--accent);border-radius:4px}.transferHint{text-align:center;margin-top:3px}#dashboardFeedback{margin-top:8px;color:#fde68a}@media(max-height:500px){section{padding:10px}.statusbox{padding:8px}.counter{margin-top:4px}}
/* Readable, self-contained header in either theme. */
section{color:var(--ink)}header{display:flex;flex-wrap:wrap;gap:8px;align-items:center;justify-content:space-between;padding:0 0 10px;border-bottom:1px solid var(--line);margin:0 0 12px;color:var(--ink)}header .brand{display:flex;flex-wrap:wrap;align-items:baseline;gap:6px;min-width:0;font-size:19px;line-height:1.35;color:var(--ink);font-weight:750;letter-spacing:0}header .version{font-size:12px;color:var(--muted);font-weight:600;margin:0}header .row{flex-shrink:0;gap:6px}#dashboardOpen,#min{font-size:13px;font-weight:650;min-height:36px;padding:7px 10px;color:var(--ink);background:var(--surface)}#min{font-size:19px;line-height:1;min-width:36px}#start,#stop,#contextSave{color:#fff}#start:disabled{opacity:1;background:var(--surface);color:var(--ink);border-color:var(--line)}#stop:disabled{opacity:1;background:var(--surface);color:var(--muted);border-color:var(--line)}#state{font-size:14px}#reason,small,.hint{font-size:12px}.secondary{font-size:12px}#settings>summary{font-size:14px}#dashboardFeedback{color:var(--ink)}@media(max-width:365px){header .row{width:100%;justify-content:flex-end}}
#globalAttention{width:100%;margin:0 0 10px;padding:10px;font-weight:750;color:#fff;background:#a12525;border-color:#a12525;text-align:left}#launcher[data-attention="true"]{background:#a12525!important}</style><button id="launcher" hidden title="Открыть ChatFlow" aria-label="Открыть ChatFlow" style="background:#087e68;color:white;border:0;border-radius:22px;min-width:52px;box-shadow:0 4px 16px #0005">CF</button><section id="panel"><header><span class="brand">ChatFlow <span class="version">0.6.36</span></span><div class="row"><button id="dashboardOpen" title="Открыть центр управления рабочими чатами">Все чаты</button><button id="min" title="Свернуть панель" aria-label="Свернуть или развернуть панель">−</button></div></header><button id="globalAttention" hidden role="status" aria-live="polite"></button><div id="body"><div class="statusbox"><div id="state" role="status"></div><div id="reason"></div><div class="counter"><span>Найдено ответов</span><b id="count">0</b></div><div class="progressTrack" id="progressTrack" hidden aria-hidden="true"><i id="progressFill"></i></div><small id="scopeHint">Перенос работает в проекте.</small></div><div id="manualRecovery" hidden><small>Проверь последнее сообщение. Если ты уже отправил запрос вручную, подтверди его здесь. Можно возобновить цикл прямо во время генерации; повторной отправки не будет. История и настройки не сбрасываются.</small><button id="confirmManual" style="width:100%;margin:8px 0">Запрос проверен — возобновить</button></div><div class="buttons"><button id="start">Запустить цикл</button><button id="stop">Остановить</button></div><div class="quick"><label for="countTransfer">Перенос по числу ответов<input id="countTransfer" type="checkbox" checked></label><small>Если выключен, новый чат только при исчерпании контекста, настроенном зависании или ручном переносе.</small><label for="roll">Новый чат после N ответов<input id="roll" type="number" min="1" max="200" step="1" value="7"></label><small><span id="historyBrief">Счётчик видимых ответов</span></small></div><button id="new">Новый чат после ответа</button><small id="recoverySummary" class="transferHint"></small><small id="lastTransfer" class="transferHint" hidden></small><small id="stallInfo" class="transferHint" hidden></small><details id="settings"><summary>Настройки <span class="secondary">· карточка, команды, диагностика</span></summary><details id="contextDetails"><summary>Задание для нового чата <span style="font-weight:400;color:var(--muted)">(необязательно)</span></summary><p>Для обычного продолжения оставьте выключенным. Включите, если новому чату нужно передать подробное задание и проверять статус работы.</p><label for="contextEnabled">Передавать карточку задания<input id="contextEnabled" type="checkbox"></label><label class="commandLabel" for="contextCard">Текст задания (без паролей и ключей)</label><textarea id="contextCard" maxlength="12000" placeholder="Что сделать?&#10;Где лежат файлы?&#10;С чего продолжить?&#10;Какие ограничения соблюдать?"></textarea><small id="contextStatus"></small><small id="progressStatus" style="display:block;overflow-wrap:anywhere"></small><div class="buttons"><button id="contextSave">Сохранить</button><button id="contextReload">Загрузить карточку</button><button id="contextUnlink" hidden>Отвязать от Studio</button></div><small>Сохранение не запускает цикл. Карточка действует для текущего проекта; при изменении очищается предыдущая сводка. Studio можно открыть через значок расширения.</small></details><details><summary>Команды и восстановление</summary><label class="commandLabel" for="workPrompt">Что писать в текущем чате</label><input id="workPrompt" class="command" type="text" maxlength="500" autocomplete="off" placeholder="Продолжай разработку без микроэтапов"><select id="workPreset" aria-label="Шаблон текущего чата" style="width:100%;max-width:100%;font:inherit;margin:5px 0;color:var(--ink,inherit);background:var(--panel,Canvas)"></select><label class="commandLabel" for="resumePrompt">Что писать в новом чате</label><input id="resumePrompt" class="command" type="text" maxlength="500" autocomplete="off" placeholder="Прочитай последний чат,Продолжай разработку без микроэтапов"><select id="resumePreset" aria-label="Шаблон нового чата" style="width:100%;max-width:100%;font:inherit;margin:5px 0;color:var(--ink,inherit);background:var(--panel,Canvas)"></select><small>Шаблоны и недавние команды этого проекта. Выбор сохраняется, но не отправляется. Пустые поля — стандартные команды. Менять команды можно после остановки.</small><div class="quick" id="recoverySettings"><label for="busyRecovery">Обновлять страницу при зависании<input id="busyRecovery" type="checkbox"></label><label for="refreshMinutes">Через сколько минут<input id="refreshMinutes" type="number" min="1" max="120" step="1" value="10"></label><small>Обновление может прервать генерацию.</small><hr style="border:0;border-top:1px solid var(--line);margin:10px 0"><label for="stallTransfer">Создавать новый чат при зависании<input id="stallTransfer" type="checkbox"></label><label for="transferMinutes">Через сколько минут<input id="transferMinutes" type="number" min="1" max="120" step="1" value="30"></label><small>Только внутри проекта. Если оба таймера сработают одновременно, приоритет у нового чата.</small><small id="recoveryStatus" role="status"></small></div><small>При потере сети ждём восстановления. Черновики и неподтверждённые отправки защищены.</small></details><details id="independentDetails"><summary>Независимые задачи после блокировки</summary><p>Заранее укажи отдельные существующие чаты других проектов (или обычные чаты) и точные самостоятельные задания. Одна строка: адрес чата | задание. Не используй команды «продолжай» или перенос старого задания. Очередь активируется после предупреждения, по одной задаче, без подтверждения.</p><textarea id="independentTasks" rows="6" maxlength="12000" placeholder="https://chatgpt.com/c/… | Проверь тесты модуля X"></textarea><button id="independentSave" style="width:100%">Сохранить независимые задачи</button><small id="independentStatus" role="status" aria-live="polite"></small></details><details><summary>Диагностика и сброс</summary><small id="historyInfo">Проверяем историю…</small><div class="buttons"><button id="recount">Пересчитать историю</button><button id="reset">Сброс состояния</button></div><small>При выключенном цикле чат не прокручивается. Автопрокрутка отключена во всех рабочих циклах. Полный пересчёт только по кнопке при остановленном цикле; повторное нажатие отменяет пересчёт.</small><div id="log"></div></details></details><div id="safetyHelp" hidden><small>Текущая задача заблокирована и не повторяется. Если заранее сохранены независимые задачи, они запускаются отдельно. Без них очередь на паузе.</small></div><small id="dashboardFeedback" role="status" hidden></small></div></section>`;
const $=x=>shadow.getElementById(x);
const phases={idle:'Готов',active:'Ожидает завершения ответа',waiting:'Ожидает ответ',sending:'Отправляет команду',handoff:'Готовит перенос',rollover:'Открывает новый чат',paused:'Пауза',done:'Завершено'};
const running=()=>!contextLost&&availability.enabled&&['active','waiting','sending','handoff','rollover'].includes(s.phase);
function promptFor(project){const p=s.prompts?.project===project?s.prompts:null;const work=C.command(p?.work,C.initial),resume=C.command(p?.resume,C.resumeText);const cfg=s.contextRun?.project===project?s.contextRun:null;return cfg?.enabled?{work:C.managedPrompt(cfg,C.command(p?.work,'Продолжи выполнение текущего задания без повторения завершённого'),!s.contextStarted,s.progressNote),resume:C.managedPrompt(cfg,C.command(p?.resume,'Восстанови состояние по карточке и продолжи текущее задание'),true,s.progressNote)}:{work,resume};}
let contextScope=null,contextCfg={enabled:false,card:'',rev:0},contextDirty=false,contextLoading=false,contextError='',contextSeq=0;
function contextMessage(){if(!$("contextStatus"))return;const cfg=s.contextRun?.enabled&&running()?s.contextRun:contextCfg;const tag=contextLoading?'Загрузка карточки…':contextError||cfg.blocked|| (contextDirty?'Есть несохранённые изменения.':cfg.enabled?'Карточка включена · версия '+cfg.rev:'Карточка выключена');$('contextStatus').textContent=tag;const progressCfg={...cfg,project:C.route(location.href)?.project};const report=C.portableProgress(progressCfg,running()?s.progressNote:contextCfg.progressNote);if($('progressStatus'))$('progressStatus').textContent=report?'Последняя сводка модели (не проверена): '+report.next:'Последняя сводка: нет';if($('scopeHint'))$('scopeHint').textContent=cfg.enabled?'Перенос с карточкой задания':C.route(location.href)?.standalone?'Обычный чат · без автоматического переноса':'Перенос без карточки';for(const k of ['contextEnabled','contextCard','contextSave','contextReload','contextUnlink'])$(k).disabled=running()||lockBusy||contextLoading;const linked=!!(contextCfg.link||contextCfg.blocked);$('contextUnlink').hidden=!linked;for(const k of ['contextEnabled','contextCard','contextSave'])if(linked)$(k).disabled=true;}
async function loadContext(force=false){const scope=C.route(location.href)?.project||null;if(!force&&contextScope===scope)return;const seq=++contextSeq;contextScope=scope;contextCfg={enabled:false,card:'',rev:0};contextDirty=false;contextError='';contextLoading=!!scope;contextMessage();try{if(scope){const res=await runtimeMessage({type:'context-get',route:C.route(location.href)?.canonical});if(seq!==contextSeq||C.route(location.href)?.project!==scope)return;if(!res?.ok)throw Error(res?.error||'Карточка недоступна');if(res?.ok===true){contextCfg={...C.contextConfig(res.data),rev:res.data.rev,...(res.data.link?{link:res.data.link}:{}),...(res.data.blocked?{blocked:res.data.blocked}:{})};const note=res.data.progressNote;if(C.portableProgress({...contextCfg,project:scope},note))contextCfg.progressNote=note;}}if(seq===contextSeq){$('contextEnabled').checked=contextCfg.enabled;$('contextCard').value=contextCfg.card;}}catch(e){if(seq===contextSeq)contextError='Не удалось загрузить карточку: '+String(e.message||e);}finally{if(seq===contextSeq){contextLoading=false;contextMessage();}}}
async function saveContext(e){if(e?.isTrusted!==true||running()||lockBusy||inflight||contextLoading)return;const scope=C.route(location.href)?.project;if(!scope||contextScope!==scope)return;try{const value=C.contextConfig({enabled:$('contextEnabled').checked,card:$('contextCard').value});contextLoading=true;contextMessage();const res=await runtimeMessage({type:'context-save',value,rev:contextCfg.rev});if(C.route(location.href)?.project!==scope)return;if(!res?.ok)throw Error(res?.error||'Карточка не сохранена');contextCfg={...C.contextConfig(res.data),rev:res.data.rev,...(res.data.link?{link:res.data.link}:{}),...(res.data.blocked?{blocked:res.data.blocked}:{})};contextDirty=false;contextError='';$('contextCard').value=contextCfg.card;}catch(e){contextError=String(e.message||e);}finally{contextLoading=false;contextMessage();}}
async function unlinkContext(e){if(e?.isTrusted!==true||running()||lockBusy||inflight||contextLoading||!(contextCfg.link||contextCfg.blocked))return;if(!confirm('Отключить связь со Studio и очистить карточку этого проекта? Само задание и принятые результаты в Studio сохранятся.'))return;const scope=contextScope;contextLoading=true;contextMessage();try{const res=await runtimeMessage({type:'context-unlink',rev:contextCfg.rev});if(C.route(location.href)?.project!==scope)return;if(!res?.ok)throw Error(res?.error||'Связь не отключена');await loadContext(true);}catch(e){contextError=String(e.message||e);}finally{contextLoading=false;contextMessage();}}
function projectGate(answer){const managed=!!s.contextRun?.enabled;const status=C.stopStatus(answer)||C.managedStatus(answer);if(status==='SAFETY')return markSafety(answer,snap());if(status==='CONTINUE'||(!managed&&status==='UNMARKED')||(managed&&!s.contextStarted&&status==='UNMARKED'))return false;const reasons={SAFETY:'Ответ заблокирован системой безопасности. Автоматическая отправка остановлена. Ниже — команда для разрешённых независимых задач.',BLOCKED:'Модель сообщила BLOCKED. Проверь причину в ответе. Автоматический повтор и перенос запрещены; после устранения причины возобнови цикл вручную.',NEED_USER:'Требуется конкретное действие пользователя. Проверь ответ.',DONE:'Модель сообщила о завершении задачи. Цикл на паузе до твоего решения.',AMBIGUOUS:'Противоречивые статусы в ответе. Нужна проверка.',UNMARKED:'Проектный режим: нет однозначного статуса результата. Нужна проверка; автоматический повтор запрещён.'};s.terminalStop={route:location.pathname,hash:C.fingerprint(answer),status};halt(reasons[status]||reasons.UNMARKED,status==='DONE');return true;}

const presets={work:[['Обычное продолжение',C.initial],['GeoLog / NEXT','Продолжи по актуальному NEXT. Максимум за проход, без микроэтапов.'],['Git / main','Продолжи с main по NEXT.md. Не повторяй принятые проверки. Максимум за проход, без микроэтапов.'],['Studio / NEXT.md','Продолжи по актуальному NEXT.md. Максимум полезной работы за проход, без микроэтапов и повторения принятых проверок.'],['Axel-Filter / WORK','WORK. Продолжи с main по NEXT.md. Максимум за проход, без микроэтапов.']],resume:[['Обычное продолжение',C.resumeText],['GeoLog / HEAD + HANDOFF','Возобнови по актуальному HEAD и NEXT.md. Проверь незавершённый HANDOFF. Продолжи разработку, максимум за проход, без микроэтапов и повторения принятых проверок.'],['Studio / main','Продолжи разработку AI-Development-Studio с актуального main. Прочитай AGENTS.md, NEXT.md и STATE.md. Восстанови незавершённую работу предыдущего сеанса. Продолжай разработку Manual-only интерфейса с последующим официальным подключением ChatGPT. Сравнительные испытания отложены. Максимум работы за проход, без микроэтапов и повторения принятых проверок. Сохраняй изменения, доказательства и следующий этап в Git.'],['Axel-Filter / ECC-GPT','Восстанови контекст проекта sitepushlic/Axel-Filter по актуальному main, AGENTS.md, STATE.md, NEXT.md, docs/CHAT_HANDOFF.md и docs/DATA.md. Продолжи разработку по NEXT.md. Максимум за проход, без микроэтапов и повторения принятых проверок. При блокерах выполняй независимые задачи, разрабатывай альтернативные решения. Не отправляй пользователя искать материалы. Реализация, тестирование, исправление, коммит в Git, обновление STATE.md и NEXT.md обязательны при выполнении рабочего пакета.']]};
function rememberCommand(key,value){if(!C.command(value,''))return;const old=Array.isArray(recentCommands[key])?recentCommands[key]:[];recentCommands[key]=[value,...old.filter(x=>x!==value)].slice(0,12);}
function refreshPresets(){for(const key of ['work','resume']){const el=$(key+'Preset');if(!el)continue;const options=[['Выбрать команду…',''],...presets[key],...(Array.isArray(recentCommands[key])?recentCommands[key]:[]).filter(v=>C.command(v,'')&&!presets[key].some(p=>p[1]===v)).map(v=>['Недавняя: '+v.slice(0,75),v])];el.replaceChildren();for(const [label,value] of options){const op=document.createElement('option');op.textContent=label;op.value=value;el.append(op);}el.value='';}}
let promptUIProject;
function syncPromptFields(force=false){const r=C.route(location.href),hold=running()&&(C.transferRouteWait(s,location.href)||C.workRouteWait(s,location.href)),scope=hold||(!r?.chat&&manualSource(r))?s.preferencesScope:r?.canonical,project=hold?s.project:r?.project;if(!force&&promptUIProject===scope)return;promptUIProject=scope;const p=s.prompts?.project===project&&s.preferencesScope===scope?s.prompts:null;if($('workPrompt'))$('workPrompt').value=p?.work||'';if($('resumePrompt'))$('resumePrompt').value=p?.resume||'';refreshPresets();}
async function changePrompt(field,key,e){if(e?.isTrusted!==true||running()||lockBusy||inflight||policyLoading||s.technicalHold)return;const r=C.route(location.href),project=r?.project;if(!r?.chat||policyScope!==r.canonical)return;const value=$(field).value.trim();if(value.length>500||/[\r\n\u0000-\u001f]/.test(value)){syncPromptFields(true);s.reason='Команда должна быть одной строкой до 500 символов.';render();return;}const previous=s.prompts?.project===project?s.prompts:{project};s.prompts={...previous,[key]:value};rememberCommand(key,value);refreshPresets();await saveEditedPreferences(r);}

function settlePersistWaiters(through,ok){const keep=[];for(const waiter of persistWaiters){if(waiter.revision<=through)waiter.resolve(ok);else keep.push(waiter);}persistWaiters=keep;}
function runPersistFlush(){if(persistRunner||contextLost)return;persistRunner=flushPersistQueue().catch(()=>{if(!contextLost){saveFailed=true;render();}}).finally(()=>{persistRunner=null;if(!contextLost&&persistedRevision<persistRevision)runPersistFlush();});}
async function flushPersistQueue(){
 while(!contextLost&&persistedRevision<persistRevision){
  const revision=persistRevision,snapshot=JSON.parse(JSON.stringify(s)),activationRev=availability.rev;let reply=null,timer;
  try{reply=await Promise.race([runtimeMessage({type:'state-put',state:snapshot,availabilityRev:activationRev}),new Promise((_,reject)=>{timer=window.setTimeout(()=>reject(Error('storage timeout')),8000);})]);}catch{}finally{if(timer!==undefined)window.clearTimeout(timer);}
  if(reply?.ok===true){persistedRevision=revision;persistBackoff=1000;if(saveFailed){saveFailed=false;diagnostic('storage-recovered');render();}settlePersistWaiters(revision,true);continue;}
  if(reply?.revoked){if(running())halt(reply.error||'Карточка отозвана.');persistedRevision=revision;settlePersistWaiters(revision,false);continue;}
  if(contextLost)break;
  if(!saveFailed){saveFailed=true;diagnostic('storage-stop');render();}
  await new Promise(resolve=>window.setTimeout(resolve,persistBackoff));persistBackoff=Math.min(30000,persistBackoff*2);
 }
 if(contextLost)settlePersistWaiters(Infinity,false);
}
function persist(){if(contextLost)return Promise.resolve(false);const revision=++persistRevision;let resolve;const result=new Promise(r=>{resolve=r;});persistWaiters.push({revision,resolve});saveQueue=result;runPersistFlush();return result;}
function render(){ if(contextLost)return; if($('scopeHint'))$('scopeHint').textContent=(running()?s.contextRun?.enabled:contextCfg.enabled)?'Перенос с карточкой задания':C.route(location.href)?.standalone?'Обычный чат · без автоматического переноса':'Перенос без карточки';$('state').setAttribute?.('data-phase',s.phase);$('state').textContent=(phases[s.phase]||s.phase)+(s.routeHold?' · проверка адреса':s.technicalHold?' · автовосстановление':s.armed&&!running()?' · цикл на паузе':'')+' · команд '+(s.total||0)+' · переносов '+(s.rolls||0);$('reason').textContent=saveFailed?'Хранилище временно недоступно. Запись повторяется автоматически; отправка ждёт сохранения. '+(s.reason||''):s.reason||'';if($('safetyHelp'))$('safetyHelp').hidden=s.safetyBlocked!==C.route(location.href)?.canonical&&s.terminalStop?.status!=='SAFETY';$('log').textContent=(s.log||[]).slice(-12).join('\n');$('log').scrollTop=$('log').scrollHeight;const currentRoute=C.route(location.href);const routeBlocked=!!currentRoute?.chat&&((!!s.safetyBlocked&&C.route(s.safetyBlocked)?.chat===currentRoute.chat)||s.independentRun?.route===currentRoute.canonical);$('start').disabled=false;$('start').title=routeBlocked?'Нажми, чтобы увидеть причину запрета повтора':s.routeHold?'Вернуться к подтверждённому адресу исходного чата':saveFailed?'Повторить сохранение и запуск':'';const recovery=!!s.uncertain&&s.uncertain.route===location.pathname&&!running();if($('manualRecovery'))$('manualRecovery').hidden=!recovery;if($('confirmManual'))$('confirmManual').disabled=!recovery||lockBusy||policyLoading||inflight;$('start').textContent=startBusy?'Проверяем запуск…':s.routeHold?'Вернуться к рабочему чату':running()?'Цикл включён':s.armed?'Возобновить цикл':'Запустить цикл';$('stop').disabled=!s.armed&&!running()&&!lockBusy&&!startBusy;$('new').disabled=!!s.routeHold||!!s.independentRun||!!C.route(location.href)?.standalone||!['active','waiting'].includes(s.phase);$('reset').disabled=running()||s.safetyBlocked===C.route(location.href)?.canonical||s.independentRun?.route===C.route(location.href)?.canonical&&!s.independentRun.completed;$('roll').disabled=!!C.route(location.href)?.standalone||running()||lockBusy||policyLoading||!!s.technicalHold||s.countTransfer===false;if($('countTransfer')){$('countTransfer').checked=s.countTransfer!==false;$('countTransfer').disabled=!!C.route(location.href)?.standalone||running()||lockBusy||policyLoading||!!s.technicalHold;}$('count').textContent=(historyScan||historyRestoring||historyFailed||s.historyIncomplete?'≥ ':'')+String(historyManualDraft?.count??s.round??0)+(C.route(location.href)?.standalone?'':' / '+String(C.bounded($('roll').value,1,200,C.defaults.turns)));if($('progressTrack')&&$('progressFill')){const r=C.route(location.href);$('progressTrack').hidden=!r?.chat||!!r.standalone;$('progressFill').style.width=Math.max(0,Math.min(100,(s.round||0)/C.bounded($('roll').value,1,200,C.defaults.turns)*100))+'%';}if($('historyInfo'))$('historyInfo').textContent=historyInfo;paintStall();for(const k of ['busyRecovery','refreshMinutes','stallTransfer','transferMinutes']){const el=$(k);if(el)el.disabled=running()||lockBusy||policyLoading||!!s.technicalHold||(k==='refreshMinutes'&&!$('busyRecovery').checked)||(['stallTransfer','transferMinutes'].includes(k)&&!!C.route(location.href)?.standalone)||(k==='transferMinutes'&&!$('stallTransfer').checked);}if($('historyBrief'))$('historyBrief').textContent=historyScan||historyRestoring||historyManualKey?('Загружаем историю · найдено '+(historyManualDraft?.count??s.round??0)+' ответов.'):historyFailed?'История не проверена · пересчёт по кнопке.':historyChecked?(historyScrolled?(s.historyIncomplete?'История проверена частично · число не меньше указанного.':'Учтена доступная история; полное число не гарантировано.'):'Учтены только видимые ответы · полное число неизвестно.'):running()?'Учтены видимые и сохранённые ответы · без автопрокрутки. Полное число не гарантировано.':'Учтены видимые и сохранённые ответы · без автопрокрутки. Полное число не гарантировано.';if($('historyBrief')&&running()&&C.route(location.href)?.chat&&!C.route(location.href)?.standalone)$('historyBrief').textContent+=' Для автопереноса подтверждено: '+verifiedRollCount(C.route(location.href),null)+' / '+C.bounded($('roll').value,1,200,C.defaults.turns)+'.';if($('independentSave')){$('independentSave').disabled=running()||s.safetyBlocked===C.route(location.href)?.canonical||!!independentView?.active||!!s.independentRun;$('independentTasks').disabled=$('independentSave').disabled;}if($('recount'))$('recount').textContent=historyManualKey?'Отменить пересчёт':'Пересчитать историю';syncPromptFields();for(const key of ['workPrompt','resumePrompt','workPreset','resumePreset','recount'])if($(key))$(key).disabled=running()||lockBusy||policyLoading||(key!=='recount'&&!!s.technicalHold);contextMessage();}
// Diagnostics contain metadata only, never prompts, replies, credentials or URLs.
function stopDetail(reason){
  const t=String(reason||'');
  if(/Появил(?:ся|ось).*плагин|выбран плагин|выбрано приложение/i.test(t))return 'plugin-selected';
  if(/Поле ввода изменилось перед заполнением/i.test(t))return 'editor-before-fill';
  if(/Редактор изменился/i.test(t))return 'editor-remounted';
  if(/Обстановка изменилась перед отправкой|История.*изменилась после подготовки|Черновик изменён после подготовки|Пользователь изменил подготовленный черновик/i.test(t))return 'preflight-changed';
  if(/Ошибка диспетчера/i.test(t))return 'dispatcher-error';
  if(/чат изменился|маршрут изменился/i.test(t))return 'route-changed';
  if(/не удалось заполнить поле|поле ввода не прошло проверку/i.test(t))return 'editor-write';
  if(/распознаны ответы, но не запросы/i.test(t))return 'transcript-unrecognized';
  if(/потеряно состояние команды/i.test(t))return 'pending-missing';
  if(/история существующего чата не загрузилась/i.test(t))return 'history-not-loaded';
  if(/генерация прервана/i.test(t))return 'generation-interrupted';
  if(/повторная ошибка без завершённого ответа/i.test(t))return 'no-progress';
  if(/ошибка длины|длины контекста/i.test(t))return 'context-limit';
  if(/страница нового чата уже содержит сообщения/i.test(t))return 'foreign-message';
  if(/на странице нового чата неожиданно идёт генерация/i.test(t))return 'editor-busy';
  if(/не удалось подтвердить последний запрос/i.test(t))return 'request-identity';
  if(/последнее сообщение не удалось подтвердить/i.test(t))return 'tail-missing';
  if(/отправка не выполнена:/i.test(t))return 'button';
  if(/не удалось подтвердить исходный проект/i.test(t))return 'route-unrecognized';
  if(/остановлено пользователем/i.test(t))return 'manual';
  if(/Адрес текущего проекта изменился или не распознан/.test(t))return 'route-unrecognized';
  if(/Адрес нового чата не восстановился/.test(t))return 'route-timeout';
  if(/Рабочий чат не вернулся/.test(t))return 'origin-timeout';
  if(/блокировк.*проекта|Другой диспетчер/.test(t))return 'lease';
  if(/не удалось сохранить состояние/i.test(t))return 'storage';
  if(/безопасности/.test(t))return 'safety';
  if(/лимит ChatGPT/i.test(t))return 'quota';
  if(/доставк|отправка не подтверждена/i.test(t))return 'delivery';
  if(/редактор|поле ввода|черновик|вложение/i.test(t))return 'editor';
  if(/кнопка отправки/i.test(t))return 'button';
  if(/потоке сообщений|ошибка сети|сервера/i.test(t))return 'network';
  if(/другое сообщение|чужое сообщение/i.test(t))return 'foreign-message';
  if(/загрузилась|страница проекта/i.test(t))return 'project-load';
  if(/диалоговое окно/i.test(t))return 'dialog';
  if(/ответ/i.test(t))return 'answer';
  return 'other';
}
function diagnostic(code,x=null,detail=''){
  if(contextLost)return;
  const r=C.route(location.href),p=s.pending;
  const shape=location.pathname.split('/').filter(Boolean).slice(0,8).map(v=>/^(g|c|project|chat|share|work|codex|apps|new)$/.test(v)?v:/^g-p-[a-zA-Z0-9-]+$/.test(v)?'project-id':'id').join('/');
  const data={code,detail,shape,phase:s.phase,armed:!!s.armed,route:r?(r.standalone?'standalone':r.chat?'project-chat':'project-root'):'unknown',project:r?C.fingerprint(r.project):'',chat:r?.chat?C.fingerprint(r.chat):'',expectedProject:s.project?C.fingerprint(s.project):'',expectedChat:s.chat?C.fingerprint(s.chat):'',observedChat:p?.observedChat?C.fingerprint(p.observedChat):'',originChat:p?.originChat?C.fingerprint(p.originChat):'',pending:p?.kind||'',clicked:!!p?.clicked,clickInvoked:!!p?.clickInvoked,confirmed:!!p?.confirmed,terminal:s.terminalStop?.status||'',total:s.total||0,rolls:s.rolls||0,round:s.round||0,reportQueued:!!autoReport,reportReserved:!!s.safeReportRequest,online:navigator.onLine!==false};
  Object.assign(data,{rollVerified:r?.chat?verifiedRollCount(r,x):0,countTransfer:s.countTransfer!==false,threshold:C.bounded(s.turns,1,200,C.defaults.turns),transferMinutes:currentPolicy().transferMinutes,transferEnabled:currentPolicy().transfer,stallMs:Math.max(0,Math.floor(stallWatch?Date.now()-stallWatch.since:0)),sinceSendMs:Math.max(0,Math.floor(Number.isFinite(p?.sentAt)?Date.now()-p.sentAt:0))});
  if(x)Object.assign(data,{contextNotice:x.contextNotice,contextTextSeen:x.contextTextSeen,contextActionSeen:x.contextActionSeen,contextPairSeen:x.contextPairSeen,contextNativeSeen:x.contextNativeSeen,contextInTurn:x.contextInTurn,contextRejected:x.contextRejected,editorCount:editorCandidates().length,pluginSelected:hasSelectedPlugin(composer()),users:x.users,answers:x.assist,busy:!!x.stop,editor:!!x.composer,after:!!x.after,finalFeedback:!!x.finalFeedback,requestIdPresent:!!x.userId,replyIdPresent:!!x.answerId,expectedUsers:p?.confirmedUsers??0,requestTextMatches:!!p&&C.normalize(x.user)===C.normalize(p.text)});
  if(p){const prefs=s.prompts?.project===s.project?s.prompts:null;data.commandSource=s.contextRun?.enabled?'managed':(p.kind==='resume'?prefs?.resume:prefs?.work)?'custom':'default';}
  const sig=JSON.stringify({...data,stallMs:0,sinceSendMs:0}),now=Date.now();if(sig===diagnosticLast&&now-diagnosticAt<30000)return;diagnosticLast=sig;diagnosticAt=now;
  runtimeMessage({type:'diagnostic-event',data}).catch(()=>{});
}
function event(msg){s.log=(s.log||[]).concat(new Date().toLocaleTimeString()+' '+msg).slice(-50);persist();render();}
function release(){if(leaseRelease){leaseRelease();leaseRelease=null;}}
function halt(reason,done=false,manual=false,technical=null){if(contextLost)return;diagnostic(manual?'manual-stop':done?'done':/Адрес|Маршрут|адрес|маршрут/.test(reason)?'route-stop':/безопасности/.test(reason)?'safety-stop':/сохранить состояние/.test(reason)?'storage-stop':'other-stop',null,stopDetail(reason));cancelHistory();emptyStartPermit=null;emptySince=null;dialogSince=null;completionWait=null;deliveryWait=null;if(manual){autoReport=null;delete s.safeReportQueue;delete s.startRetry;s.armed=false;delete s.terminalStop;delete s.terminalOverride;}epoch++;if(technical&&!manual&&!done)s.technicalHold=technical;else delete s.technicalHold;stallWatch=null;delete s.stallClock;delete s.stallFrom;approvedDraft=null;delete s.retryDraft;delete s.retryAt;if(s.pending?.clicked&&!s.pending.confirmed)s.uncertain={route:s.pending.route,users:s.pending.users,assist:s.pending.assist,text:s.pending.text,userId:s.pending.userId||'',answerId:s.pending.answerId||''};s.phase=done?'done':'paused';s.reason=reason;const stoppedRoute=C.route(location.href);if(stoppedRoute?.project===s.project)s.attentionRoute=stoppedRoute.canonical;delete s.rollOrigin;delete s.payload;delete s.pending;delete s.network;delete s.transportRecovery;delete s.resumeRouteSince;delete s.transferRouteWait;delete s.routeHold;delete s.replyHold;diagnostic('phase');release();event(reason);}
function lease(project,timeoutMs=5000){return new Promise(resolve=>{if(!navigator.locks){resolve(false);return;}let settled=false,acquired=false,controller,timer;const settle=value=>{if(settled)return;settled=true;if(timer!==undefined)window.clearTimeout(timer);resolve(value);};try{controller=new AbortController();timer=window.setTimeout(()=>{if(acquired)return;controller.abort();settle(false);},timeoutMs);const request=navigator.locks.request('chatflow:'+(C.stableProjectId(project)||project),{ifAvailable:true,signal:controller.signal},async lock=>{if(!lock){settle(false);return;}acquired=true;if(settled)return;await new Promise(r=>{leaseRelease=r;settle(true);});});Promise.resolve(request).catch(()=>settle(false));}catch{settle(false);}});}
function visible(el){return !!el&&el.isConnected&&el.getClientRects().length>0&&getComputedStyle(el).visibility!=='hidden'&&getComputedStyle(el).display!=='none';}
function first(selectors,scope=document){for(const sel of selectors){const e=[...scope.querySelectorAll(sel)].find(visible);if(e)return e;}return null;}
function main(){return document.querySelector('main')||document;}
// ChatGPT may render a hidden textarea alongside the visible ProseMirror editor.
// Restrict candidates to actual editable controls, never an editor wrapper.
function editable(e){return visible(e)&&!e.disabled&&!e.readOnly&&e.getAttribute('aria-disabled')!=='true'&&e.getAttribute('aria-readonly')!=='true'&&(e instanceof HTMLTextAreaElement||e.isContentEditable===true);}
function editorCandidates(){
  const selectors=['#prompt-textarea','[data-testid="prompt-textarea"]','[data-testid="prompt-textarea"] [contenteditable="true"]','[contenteditable="true"].ProseMirror','form [contenteditable="true"][role="textbox"]','[data-type="unified-composer"] [contenteditable="true"]','form textarea[name="prompt"]'];
  const items=[...new Set(selectors.flatMap(q=>[...document.querySelectorAll(q)]))].filter(e=>editable(e)&&!e.closest('[data-message-author-role]')&&!actualClosest(e,'[data-dil-response], [data-turn], [data-search-result-target], [role="dialog"], dialog, aside, nav, [hidden], [aria-hidden="true"], [inert]'));
  // Prefer one real visible editor, even when the hidden backing textarea has the same id.
  return items.filter(e=>!items.some(other=>other!==e&&other.contains?.(e)));
}
function blockingDialog(){return !!first(['[role="dialog"][aria-modal="true"]','dialog[open]']);}
function composer(){const items=editorCandidates();return items.length===1?items[0]:null;}
function scopeOf(e){return e?.closest('form')||e?.closest('[data-type="unified-composer"]')||e?.closest('[data-testid="composer"]')||main();}
// Only explicit submit identifiers/labels; never guess from color, SVG, or position.
const SEND_SELECTORS=['button#composer-submit-button','button[data-testid="send-button"]','button[data-testid="composer-submit-button"]','button[aria-label="Send prompt"]','button[aria-label="Send message"]','button[aria-label="Send"]','button[aria-label="Отправить сообщение"]','button[aria-label="Отправить запрос"]','button[aria-label="Отправить"]','button[title="Send prompt"]','button[title="Send message"]','button[title="Send"]','button[title="Отправить"]','button[title="Отправить сообщение"]','button[title="Отправить запрос"]'];
function isSendControl(b,e){
  if(!visible(b)||b.closest('[data-message-author-role]')||(b.closest('[role="dialog"]')||actualClosest(b,'aside,nav,[role="menu"],[role="listbox"]'))||actualClosest(b,'[data-dil-response], [data-turn], [data-search-result-target], [hidden], [aria-hidden="true"]'))return false;
  if(e){const form=e.closest('form');const other=b.form||b.closest('form');if(other&&other!==form)return false;}
  const t=(b.getAttribute('data-testid')||'').toLowerCase();
  const label=[b.getAttribute('aria-label'),b.getAttribute('title')].filter(Boolean).join(' ');
  return !/stop|voice|dictat|microphone|record|cancel|останов|голос|диктов|микрофон|запис|отмен/i.test(t+' '+label);
}
function sendControl(e){
  if(!e)return {button:null,why:'нет редактора'};
  // Some composer versions place the submit button beside rather than inside the form.
  const scopes=[scopeOf(e)];let parent=scopes[0]?.parentElement;
  for(let i=0;parent&&i<6&&parent!==document.body&&parent!==document.documentElement;i++,parent=parent.parentElement)scopes.push(parent);
  for(const scope of new Set(scopes)){
    const candidates=[...new Set(SEND_SELECTORS.flatMap(q=>[...scope.querySelectorAll(q)]))].filter(b=>isSendControl(b,e));
    if(candidates.length>1)return {button:null,why:'несколько кнопок отправки'};
    if(candidates.length===1)return {button:candidates[0],why:''};
  }
  return {button:null,why:'кнопка отправки не найдена в редакторе'};
}
function sendButton(e){return sendControl(e).button;}
function canSend(b,e){return !!b&&isSendControl(b,e)&&!b.disabled&&b.getAttribute('aria-disabled')!=='true'&&!b.closest('[inert]')&&getComputedStyle(b).pointerEvents!=='none';}
function sendDiagnostic(e){
  if(!e)return 'Редактор не найден';
  const scope=scopeOf(e);const buttons=[...scope.querySelectorAll('button')].filter(visible);
  const info=buttons.map(b=>[b.getAttribute('id'),b.getAttribute('data-testid'),b.getAttribute('aria-label'),b.getAttribute('title')].filter(Boolean).join('/')).filter(v=>/send|submit|отправ|stop|останов|voice|голос/i.test(v)).slice(0,8).map(v=>v.slice(0,100));
  return 'Диагностика: '+sendControl(e).why+'; '+(info.join('; ')||'известные признаки кнопок не найдены')+'.';
}
function stopButton(){
  const explicit=['button[data-testid="stop-button"]','button[aria-label="Stop generating"]','button[aria-label="Stop streaming"]','button[aria-label="Stop responding"]','button[aria-label="Остановить генерацию"]','button[aria-label="Остановить ответ"]','[data-testid="stop-generating-button"]','[data-testid="thinking-indicator"]','[data-message-author-role="assistant"][aria-busy="true"]'];
  const generic=['button[aria-label="Остановить"]','button[aria-label="Stop"]'];
  // The composer may be mounted outside the conversation's main element.
  return first(explicit,main())||first(explicit,document)||first(generic,scopeOf(composer()))||first(generic,main());
}
// Historical turns may have content-visibility:auto/hidden or no layout box at all.
// Do NOT require viewport visibility for historical counting; exclude explicitly hidden
// branches, editors and overlays, and prefer the semantic conversation-turn wrapper.
const TURN_WRAPPER='[data-testid^="conversation-turn-"], [data-turn="user"], [data-turn="assistant"]';
function isRole(e,role){return e?.getAttribute('data-message-author-role')===role||e?.getAttribute('data-turn')===role;}
function actualClosest(e,selector){const x=e?.closest?.(selector);return x?.matches?.(selector)?x:null;}
function historyAllowed(e){if(!e||!e.isConnected||actualClosest(e,'[hidden], [aria-hidden="true"], [inert], [role="dialog"], dialog, aside, nav, [contenteditable="true"]'))return false;
  // A CSS-hidden non-turn ancestor can be an inactive branch. Explicit semantic turn wrappers
  // can be hidden for virtualization; keep those in history, as well as content-visibility:hidden.
  for(let n=e;n?.nodeType===1&&n!==document.body&&n!==document.documentElement;n=n.parentElement){if(getComputedStyle(n).display==='none'&&!n.matches(TURN_WRAPPER))return false;}return true;
}
function follows(a,b){return !!(a&&b&&(a.compareDocumentPosition(b)&Node.DOCUMENT_POSITION_FOLLOWING));}
function getText(el){return (el?.innerText||el?.textContent||'').trim();}
function contentMedia(el){return [...(el?.querySelectorAll?.('img[src], video[src], audio[src], a[download][href]')||[])].filter(n=>historyAllowed(n)&&!actualClosest(n,'button, [role="button"]')&&n.getAttribute('aria-hidden')!=='true'&&!!(n.getAttribute('src')||n.getAttribute('href')));}
function hasContent(el){return !!String(el?.textContent??el?.innerText??'').trim()||contentMedia(el).length>0;}
function plainAnswerText(node){const text=getText(node);const raw=String(node?.textContent||'').trim();return raw.includes('\n')&&C.normalize(raw)===C.normalize(text)?raw:text;}
// Feedback-only wrappers can include the actual reply AND the native action bar.
// Do not let a Copy/feedback label hide the explicit final status. Limit this
// extraction to the independently recognized native-feedback fallback.
function feedbackAnswerText(node){
  const actions=[...node.querySelectorAll('button')].filter(b=>feedbackKind(b)||/^(?:copy|copy-response|copy-turn-action-button|copy-response-button)$/.test(b.getAttribute('data-testid')||'')||/^(?:copy|copy response|копировать|копировать ответ)$/.test(C.normalize(b.getAttribute('aria-label')||b.getAttribute('title')||'').toLowerCase()));
  if(!actions.length)return plainAnswerText(node);
  function read(n){
    if(n.nodeType===3)return n.nodeValue||'';
    if(n.nodeType!==1||actions.includes(n)||n.hidden||n.getAttribute('aria-hidden')==='true')return '';
    const display=getComputedStyle(n).display;if(display==='none')return '';
    if(n.tagName==='BR')return '\n';
    const nested=actions.some(b=>n.contains(b));
    const text=nested?[...n.childNodes].map(read).join(''):plainAnswerText(n);
    if(!text.trim())return '';
    return /^(?:block|flex|grid|table|list-item|flow-root)/.test(display)?'\n'+text+'\n':text;
  }
  return read(node).trim();
}
function answerText(entry){
  const nodes=entry?.fragments||[entry?.node];
  const text=[...new Set(nodes.map(node=>entry?.idx!=null?feedbackAnswerText(node):plainAnswerText(node)).filter(Boolean))].join('\n');
  if(text)return text;
  const media=nodes.flatMap(contentMedia);if(!media.length)return '';const mark=media.map(n=>{const src=n.getAttribute('src')||n.getAttribute('href')||'';return [n.tagName,src.length,src.slice(0,128),src.slice(-128),n.getAttribute('alt')||''];});return '[Медиа-ответ:'+C.fingerprint(JSON.stringify(mark))+']';
}

// Additional reply marker observed in the user's browser, not inferred from old fixtures.
const OBSERVED_REPLY='[data-dil-response]';
function observedReplyId(e){return e?.getAttribute('data-dil-message-id')||'';}
function messageId(e){return e?.getAttribute('data-message-id')||e?.closest?.('[data-message-id]')?.getAttribute('data-message-id')||observedReplyId(e)||'';}
function observedReplies(scope,users=[]){
  const byId=new Map();
  let userIndex=-1;
  for(const node of scope.querySelectorAll(OBSERVED_REPLY)){
    if(!historyAllowed(node)||actualClosest(node.parentElement,OBSERVED_REPLY))continue;
    while(userIndex+1<users.length&&follows(users[userIndex+1].key,node))userIndex++;
    const id=observedReplyId(node),key=id||node,prior=byId.get(key);
    const hasText=hasContent(node);
    if(!prior){byId.set(key,{key:node,node,id,hasText,userIndex});continue;}
    // Same ID under a different request is ambiguous. Keep the original
    // association and never borrow text from the other request.
    if(prior.userIndex!==userIndex||!hasText)continue;
    if(!prior.hasText){Object.assign(prior,{key:node,node,hasText});continue;}
    (prior.fragments??=[prior.node]).push(node);
  }
  return [...byId.values()];
}
function roleNodes(role,scope){
  const raw=[...scope.querySelectorAll('[data-message-author-role="'+role+'"]')].filter(historyAllowed);
  const wrappers=[...scope.querySelectorAll(TURN_WRAPPER)].filter(historyAllowed);
  const byContainer=new Map();
  for(const node of raw){
    const w=actualClosest(node,TURN_WRAPPER);
    // Do not collapse a generic container that holds both roles.
    const own=w?.getAttribute('data-turn')||w?.getAttribute('data-message-author-role');
    const single=w&&(own===role||(!own&&!w.querySelector?.('[data-message-author-role="'+(role==='user'?'assistant':'user')+'"]')));
    const key=single?w:node;
    if(!byContainer.has(key)||(!messageId(byContainer.get(key))&&messageId(node)))byContainer.set(key,node);
  }
  for(const w of wrappers){if(isRole(w,role)&&!byContainer.has(w)&&!actualClosest(w.parentElement,'[data-turn="'+role+'"]'))byContainer.set(w,w);}
  // If nested role markers remain without a semantic wrapper, use the outer marker.
  const entries=[...byContainer.entries()].filter(([key])=>![...byContainer.keys()].some(other=>other!==key&&other.contains?.(key)));
  entries.sort(([a],[b])=>a===b?0:follows(a,b)?-1:1);
  return mergeRoles([],entries.map(([key,node])=>({key,node,id:messageId(node)||messageId(key),hasText:hasContent(node)})));
}
// User bubble structure captured in DevTools: items-end > leading-relaxed >
// data-search-result-target > ... > div.text-size-chat.whitespace-pre-wrap[dir=auto].
const OBSERVED_USER='[data-search-result-target] div.text-size-chat.whitespace-pre-wrap[dir="auto"]';
function observedUsers(scope){
  const byBubble=new Map();
  for(const node of scope.querySelectorAll(OBSERVED_USER)){
    if(!historyAllowed(node)||actualClosest(node,OBSERVED_REPLY)||actualClosest(node,'[data-message-author-role="assistant"], [data-turn="assistant"]'))continue;
    const target=actualClosest(node,'[data-search-result-target]');
    const textWrapper=actualClosest(target?.parentElement,'.text-size-chat.leading-relaxed');
    const bubble=actualClosest(textWrapper?.parentElement,'.items-end');
    if(!target||!textWrapper||!bubble||!String(node.textContent??'').trim())continue;
    // One bubble per search target, not one per paragraph.
    if(!byBubble.has(target))byBubble.set(target,{key:target,node:target,id:messageId(target),hasText:true});
  }
  return [...byBubble.values()];
}
// A completed native-format reply can have no DIL/legacy role marker.
// A pair of explicit good/bad feedback controls is stronger evidence than
// a generic copy icon (also present on user messages). Never infer a reply
// solely from an idle composer or from a mismatch in the counts.
function feedbackKind(b){
  const test=(b.getAttribute('data-testid')||'').toLowerCase();
  const label=C.normalize(b.getAttribute('aria-label')||b.getAttribute('title')||'').toLowerCase();
  if(/^(?:good-response|thumbs-up|like-response)(?:-turn-action-button|-button)?$/.test(test)||/^(?:good response|like response|thumbs up|хороший ответ|хороший отклик|нравится|положительная оценка|полезный ответ)$/.test(label))return 'good';
  if(/^(?:bad-response|thumbs-down|dislike-response)(?:-turn-action-button|-button)?$/.test(test)||/^(?:bad response|dislike response|thumbs down|плохой ответ|плохой отклик|не нравится|отрицательная оценка|бесполезный ответ)$/.test(label))return 'bad';
  return '';
}
function mergeRoles(a,b){
  const sameNode=(a,b)=>a===b||a.contains?.(b)||b.contains?.(a);
  const out=[];for(const v of [...a,...b]){
    const i=out.findIndex(w=>sameNode(w.key,v.key)||(w.id&&v.id&&w.id===v.id));
    if(i<0)out.push(v);
    else if(!out[i].hasText&&v.hasText)out[i]=v;
    else if(v.fragments&&sameNode(out[i].key,v.key))out[i]={...out[i],fragments:v.fragments};
  }
  return out.sort((x,y)=>x.key===y.key?0:follows(x.key,y.key)?-1:1);
}
function feedbackReplies(us,as){
  const results=[];if(!us.length)return results;
  const controls=[...document.querySelectorAll('button[data-testid],button[aria-label],button[title]')].filter(b=>historyAllowed(b)&&feedbackKind(b)&&!actualClosest(b,OBSERVED_REPLY+', [data-message-author-role], [data-turn], form'));
  const good=controls.filter(b=>feedbackKind(b)==='good'),bad=controls.filter(b=>feedbackKind(b)==='bad');
  for(const g of good){
    let footer=g.parentElement;
    for(let i=0;footer&&i<6&&!bad.some(b=>footer.contains(b));i++)footer=footer.parentElement;
    if(!footer||footer===document.body||!historyAllowed(footer)||!bad.some(b=>footer.contains(b)))continue;
    // Find a local response wrapper containing text outside the toolbar, but
    // never a container spanning any user message, composer, or another pair.
    let wrapper=footer;
    for(let i=0;wrapper&&i<8;i++,wrapper=wrapper.parentElement){
      if(wrapper===document.body||wrapper===document.documentElement||!historyAllowed(wrapper)||us.some(u=>wrapper.contains(u.key)||u.key.contains(wrapper))||wrapper.querySelector('#prompt-textarea, [contenteditable="true"], form')||good.filter(b=>wrapper.contains(b)).length!==1||bad.filter(b=>wrapper.contains(b)).length!==1)break;
      if(as.some(a=>wrapper.contains(a.key)||a.key.contains(wrapper)))break;
      // Text from the answer, not the action bar or button labels.
      const clone=wrapper.cloneNode(true);for(const n of clone.querySelectorAll('button, [role="button"], svg, [hidden], [aria-hidden="true"]'))n.remove();
      const text=C.normalize(clone.textContent);if(!text)continue;
      const idx=us.findLastIndex(u=>follows(u.key,wrapper));if(idx<0)break;
      const next=us[idx+1];if(next&&!follows(wrapper,next.key))break;
      // Never inflate a turn that already has a recognized answer.
      if(as.some(a=>follows(us[idx].key,a.key)&&(!next||follows(a.key,next.key))))break;
      if(results.some(a=>a.key.contains(wrapper)||wrapper.contains(a.key)||a.idx===idx))break;
      results.push({key:wrapper,node:wrapper,id:messageId(wrapper),hasText:true,idx});break;
    }
  }
  return results;
}
function transcript(){
  const scope=main();let us=roleNodes('user',scope),as=roleNodes('assistant',scope);
  if(scope!==document){us=mergeRoles(us,roleNodes('user',document));as=mergeRoles(as,roleNodes('assistant',document));}
  const observedU=observedUsers(document);
  // One chat may contain both old and new rendering formats. Keep the union,
  // not whichever representation has the larger number of messages.
  us=mergeRoles(us,observedU);
  const observed=observedReplies(document,us);
  as=mergeRoles(as,observed);
  const feedback=feedbackReplies(us,as);as=mergeRoles(as,feedback);
  return {us,as,observed,observedU,feedback};
}
function completedTurns(us,as,busy){
  const turns=[];let j=0;
  for(let i=0;i<us.length;i++){
    const u=us[i],next=us[i+1];let answer=null;
    while(j<as.length&&!follows(u.key,as[j].key))j++;
    while(j<as.length&&(!next||follows(as[j].key,next.key))){if(as[j].hasText)answer=as[j];j++;}
    if(answer&&!(busy&&i===us.length-1)){
      const aid=observedReplyId(answer.node)||observedReplyId(answer.node?.querySelector?.(OBSERVED_REPLY))||answer.id;
      turns.push({user:u.id||'',reply:aid?'dil-answer:'+aid:''});
    }
  }
  return turns;
}
function snap(){
  const {us,as,observed,observedU,feedback}=transcript(),u=us.at(-1),a=as.at(-1);const after=!!(u&&a&&follows(u.key,a.key));const stop=!!stopButton();const completed=completedTurns(us,as,stop||!!networkSignal()||s.network?.kind==='verify');
  const provisional=observed.filter(v=>v.hasText).length;
  historyInfo='Найдено в DOM: запросов '+us.length+', блоков ответов '+as.length+', завершённых пар '+completed.length+(stop?' · генерация':'')+'. История, не загруженная сайтом, не учитывается.';
  if(observed.length||observedU.length)historyInfo+=' Новый формат: '+observedU.length+' запросов, '+provisional+' уникальных непустых ответов.';
  historyInfo+=' По кнопкам оценки: '+feedback.length+'. Последний запрос: '+(after?'ответ найден':stop?'генерация':'ответ не распознан')+'.';
  if(!us.length&&observed.length)historyInfo+=' Запросы не распознаны; завершённые пары пока не подтверждены.';
  if($('progressTrack')&&$('progressFill')){const r=C.route(location.href);$('progressTrack').hidden=!r?.chat||!!r.standalone;$('progressFill').style.width=Math.max(0,Math.min(100,(s.round||0)/C.bounded($('roll').value,1,200,C.defaults.turns)*100))+'%';}if($('historyInfo'))$('historyInfo').textContent=historyInfo;
  const finalFeedback=!!(after&&a&&(feedback.some(f=>f.key===a.key)||[a.key,a.key.parentElement,a.key.parentElement?.parentElement].some(w=>w&&w!==document.body&&w!==document.documentElement&&!us.some(t=>w.contains?.(t.key))&&[...w.querySelectorAll('button')].filter(b=>visible(b)).some(b=>feedbackKind(b)==='good')&&[...w.querySelectorAll('button')].filter(b=>visible(b)).some(b=>feedbackKind(b)==='bad'))));
  const previousAnswer= u ? as.findLast(v=>follows(v.key,u.key)) : null;
  return {previousAnswerId:previousAnswer?.id||'',finalFeedback,users:us.length,assist:as.length,user:getText(u?.node),answer:answerText(a),after,stop,composer:!!composer(),userId:u?.id||'',answerId:a?.id||'',completed,historyNodes:[...us,...as].filter(v=>v.hasText).map(v=>v.key),userNode:u?.key||null,answerNode:a?.key||null,unrecognizedUsers:!us.length&&as.length>0};
}
// Per-chat union of stable message IDs survives DOM virtualization and reloads.
// A missing ID falls back to the largest observed count and a confirmed new turn.
function syncCounter(chat,x,min=0){
  if(!chat)return false;
  const draft=historyManualDraft?.chat===chat;const before=JSON.stringify(draft?historyManualDraft:s.counter||null);const old=draft?historyManualDraft:s.counter?.chat===chat?s.counter:{chat,ids:[],count:0};
  const ids=new Set(old.ids);const aliases=new Map(old.aliases||[]);
  // When the same observed DIL answer gains a stable user ID, reconcile
  // the fallback key instead of counting the same completed turn twice.
  for(const t of x.completed||[]){
    if(t.user&&t.reply){const oldUser=aliases.get(t.reply);if(oldUser&&oldUser!==t.user)ids.delete(oldUser);aliases.set(t.reply,t.user);ids.delete(t.reply);}
  }
  const keys=(x.completed||[]).map(t=>t.user||aliases.get(t.reply)||t.reply||null);
  for(const key of keys)if(key)ids.add(key);
  const visibleCount=new Set(keys.filter(Boolean)).size+keys.filter(v=>!v).length;
  const count=Math.max(old.count||0,ids.size,visibleCount,min);
  const next={chat,ids:[...ids].slice(-400),aliases:[...aliases].slice(-400),count};if(draft)historyManualDraft=next;else{s.counter=next;s.round=count;}
  return before!==JSON.stringify(next);
}

// Rollover is a destructive decision. A cached union of IDs is useful for
// displaying history but can overcount after a branch change or remount. Only
// current completed pairs and individually confirmed completions in this run
// may advance the automatic threshold.
function visibleCompleted(x){
  const pairs=x?.completed||[],users=new Set(),replies=new Set();let n=0;
  for(const t of pairs){if((t.user&&users.has(t.user))||(t.reply&&replies.has(t.reply)))continue;if(t.user)users.add(t.user);if(t.reply)replies.add(t.reply);n++;}return n;
}
function verifiedRollCount(r,x){return Math.max(visibleCompleted(x),s.rollEvidence?.chat===r?.chat&&Number.isSafeInteger(s.rollEvidence.count)?s.rollEvidence.count:0);}
function observeRollCount(r,x,minimum=0){
  if(!r?.chat)return 0;const count=Math.max(verifiedRollCount(r,x),minimum);if(s.rollEvidence?.chat!==r.chat||s.rollEvidence.count!==count){s.rollEvidence={chat:r.chat,count};persist();}return count;
}
function historyScroller(x){
  // Some conversation layouts use an overflow:hidden programmatic viewport.
  // Inspect BOTH recognized message anchors; never choose the sidebar/editor.
  const candidates=[];
  const anchors=[x.userNode,x.answerNode].filter(n=>n?.isConnected);
  for(const anchor of anchors){
    for(let el=anchor?.parentElement;el&&el!==document.documentElement;el=el.parentElement){
      // A scrollable message bubble or answer code block is not the transcript.
      if(!anchors.every(n=>el.contains(n))||candidates.includes(el)||!el.clientHeight||!visible(el)||actualClosest(el,'aside,nav,form,[role="dialog"]'))continue;
      if(/^(auto|scroll|overlay|hidden)$/.test(getComputedStyle(el).overflowY)&&el.scrollHeight>el.clientHeight+3)candidates.push(el);
    }
  }
  const doc=document.scrollingElement;
  // Prefer an actual conversation viewport over document scroll or clipping wrappers.
  return candidates.find(el=>/^(auto|scroll|overlay)$/.test(getComputedStyle(el).overflowY))||candidates[0]||(doc&&doc.clientHeight>0&&doc.scrollHeight>doc.clientHeight+3?doc:null);
}
function bottomOf(el){return Math.max(0,el.scrollHeight-el.clientHeight);}
function scrollHistory(el,top){if(Math.abs(el.scrollTop-top)>1)el.scrollTo({top,behavior:'instant'});}
// Ignore older DOM hydration and transient message identifiers when timing the latest answer.
function tailSignature(x){return JSON.stringify([C.normalize(x.user),C.normalize(x.answer),!!x.after]);}
function matchesTail(a,x){return !!(x.users&&x.after&&x.answer&&a.tailSignature===tailSignature(x)&&(!a.tailId||!x.userId||a.tailId===x.userId)&&(!a.tailReplyId||!x.answerId||a.tailReplyId===x.answerId));}
// Traverse already mounted, recognized messages without spending one second per
// screenful inside a long answer. Never jump across a large unmounted gap.
function historyStepTop(el,x){
  const pos=el.scrollTop, stride=Math.max(1,Math.floor(el.clientHeight*.7));
  const origin=el===document.scrollingElement?0:el.getBoundingClientRect().top+el.clientTop;
  const ranges=(x.historyNodes||[]).filter(n=>n.isConnected&&el.contains(n)).map(n=>{
    const r=n.getBoundingClientRect();return [r.top-origin+pos,r.bottom-origin+pos];
  }).filter(([a,b])=>Number.isFinite(a)&&Number.isFinite(b)&&b>a).sort((a,b)=>b[1]-a[1]);
  let covered=pos;
  // Only extend the covered range through mounted message rectangles. Small
  // layout margins may join rectangles; a missing region still gets sampled.
  for(const [a,b] of ranges){if(a<=covered+8&&b>=covered-8)covered=Math.min(covered,a);}
  return Math.max(0,Math.floor(Math.min(pos-stride,covered-stride)));
}
function historyKey(x){return JSON.stringify([x.users,x.assist,x.userId,x.answerId,(x.completed||[]).map(t=>[t.user,t.reply])]);}
function currentChatKey(r){return r?.chat?r.canonical:null;}
let historyCacheRequest=null, lastHistorySaved='';
function cacheRev(r){return s.historyRevision?.chat===r.chat&&Number.isSafeInteger(s.historyRevision.rev)?s.historyRevision.rev:0;}
async function restoreHistory(r){
  const key=currentChatKey(r);if(!key||historyCacheRequest===key)return;
  historyCacheRequest=key;
  try{const res=await runtimeMessage({type:'history-get',route:r.canonical});if(currentChatKey(C.route(location.href))!==key||!res?.ok||!res.counter)return;
    const c=res.counter;if(c.chat!==r.chat)return;
    if(historyReplacePending===key)return;const rev=Number.isSafeInteger(res.revision)?res.revision:0,previous=cacheRev(r);
    const local=s.counter?.chat===r.chat?s.counter:null;s.historyRevision={chat:r.chat,rev};
    if(!local||rev>previous||c.count>=local.count){s.counter=c;s.round=c.count;syncCounter(r.chat,snap());persist();render();}
  }catch{/* scan still works without the cache */}
}
function saveHistory(r){
  if(!r?.chat||s.counter?.chat!==r.chat||historyManualDraft||historyReplacePending===r.canonical)return;
  const sig=r.canonical+'|'+JSON.stringify(s.counter);
  if(sig===lastHistorySaved)return;lastHistorySaved=sig;
  runtimeMessage({type:'history-save',route:r.canonical,counter:s.counter,revision:cacheRev(r)}).then(v=>{if(!v?.ok&&lastHistorySaved===sig)lastHistorySaved='';},()=>{if(lastHistorySaved===sig)lastHistorySaved='';});
}
function commitManualHistory(r){
  if(historyManualDraft?.chat!==r.chat)return;
  const counter=historyManualDraft;historyManualDraft=null;s.counter=counter;s.round=counter.count;
  const key=r.canonical,revision=cacheRev(r);historyReplacePending=key;lastHistorySaved=key+'|'+JSON.stringify(counter);
  runtimeMessage({type:'history-replace',route:r.canonical,counter,revision}).then(res=>{
    if(historyReplacePending===key)historyReplacePending=null;if(C.route(location.href)?.canonical!==key)return;
    if(res?.ok&&Number.isSafeInteger(res.revision)){s.historyRevision={chat:r.chat,rev:res.revision};persist();}
    else if(!running()){s.reason='Пересчёт завершён; не удалось обновить постоянный кэш. Текущий счётчик сохранён в состоянии вкладки.';persist();render();}
  },()=>{if(historyReplacePending===key)historyReplacePending=null;});
}
function cancelHistory(){
  historyManualDraft=null;
  if(historyScan||historyRestoring||historyManualKey){s.historyIncomplete=true;historyChecked=null;historyScrolled=false;}
  historyScan=null;historyRestoring=null;historyManualKey=null;historyFailed=null;historyRetryAt=0;historyRetryCount=0;historyDeadline=null;historyAnchor=null;
}
function prepareHistory(r){
  const key=currentChatKey(r);if(historyRoute===key)return;
  cancelHistory();historyRoute=key;historyScrolled=false;historyChecked=null;delete s.historyIncomplete;
  if(key)restoreHistory(r);
}
function failHistory(r,why){
  const manual=historyManualKey===currentChatKey(r);
  historyScan=null;historyRestoring=null;s.historyIncomplete=true;
  if(historyRetryCount>=HISTORY_MAX_RETRIES||Date.now()>=(historyDeadline??Infinity)){
    historyManualKey=null;historyManualDraft=null;historyFailed=null;historyDeadline=null;historyAnchor=null;
    
    s.reason=why+' Пересчёт остановлен.';persist();render();return false;
  }
  historyFailed=currentChatKey(r);historyRetryAt=Date.now()+5000;historyRetryCount++;
  s.reason=why+' Одна повторная попытка.';persist();render();return false;
}
function beginRestore(scan,ok,partial=false){
  if(scan.el.isConnected)scrollHistory(scan.el,bottomOf(scan.el));historyScan=null;historyRestoring={...scan,ok,partial,restoreAt:Date.now(),restoreKey:'',restoreStable:Date.now()};
}
// A scan is bounded per invocation, not per retry. A partial count can be used
// only after the actual last completed turn is restored and revalidated.
function historyGate(r,x){
  const key=currentChatKey(r);if(!key)return true;
  prepareHistory(r);
  if(running()||historyManualKey!==key)return false;
  if(historyChecked===key){if(!historyScrolled&&!x.stop&&historyScroller(x)){historyChecked=null;}else{saveHistory(r);return true;}}
  const now=Date.now();if(historyDeadline===null)historyDeadline=now+HISTORY_BUDGET;
  if(historyFailed===key){if(now>=historyDeadline)return failHistory(r,'Истекло время проверки истории.');if(now<historyRetryAt||x.stop||networkSignal()||blockingDialog())return false;historyFailed=null;render();}
  if(historyRestoring){const a=historyRestoring;if(!a.el.isConnected)return failHistory(r,'Контейнер истории изменился.');
    scrollHistory(a.el,bottomOf(a.el));
    if(syncCounter(r.chat,x)){saveHistory(r);persist();render();}
    const sig=tailSignature(x);if(sig!==a.restoreKey){a.restoreKey=sig;a.restoreStable=now;}
    if(now-a.restoreAt>20000)return failHistory(r,'Не удалось вернуться к последнему сообщению.');
    if(!matchesTail(a,x)||x.stop||now-a.restoreStable<2000||Math.abs(a.el.scrollTop-bottomOf(a.el))>4)return false;
    historyRestoring=null;if(!a.ok&&!a.partial)return failHistory(r,'Проверка истории прервана.');
    historyChecked=key;historyScrolled=true;historyManualKey=null;historyRetryCount=0;historyDeadline=null;historyAnchor=null;
    if(a.partial){s.historyIncomplete=true;event('Пересчёт ограничен по времени или запросу переноса. Последний ответ подтверждён; счётчик показывает нижнюю границу.');}else delete s.historyIncomplete;
    syncCounter(r.chat,x);if(historyManualDraft){if(a.partial)historyManualDraft=null;else commitManualHistory(r);}saveHistory(r);persist();render();return true;
  }
  if(historyScan){const a=historyScan;if(!a.el.isConnected)return failHistory(r,'Контейнер истории изменился.');
    if(x.stop||networkSignal()||blockingDialog()){beginRestore(a,false);return false;}
    if(syncCounter(r.chat,x)){saveHistory(r);persist();render();}
    const sig=(a.atTail?tailSignature(x):historyKey(x))+'|'+(a.atTail?'':a.el.scrollHeight);if(sig!==a.sig){a.sig=sig;a.stable=now;}
    if(a.atTail){scrollHistory(a.el,bottomOf(a.el));if(now-a.start>20000||now>=historyDeadline)return failHistory(r,'Не удалось подтвердить последний ответ перед пересчётом.');if(now-a.stable<2000||!x.users||!x.after||!x.answer||Math.abs(a.el.scrollTop-bottomOf(a.el))>4||historyAnchor&&!matchesTail(historyAnchor,x))return false;a.atTail=false;a.tailId=x.userId;a.tailReplyId=x.answerId;a.tailSignature=tailSignature(x);historyAnchor={tailId:a.tailId,tailReplyId:a.tailReplyId,tailSignature:a.tailSignature};}
    if(now>=historyDeadline||a.steps>600||s.manual){beginRestore(a,false,true);return false;}
    if(a.el.scrollTop>3){scrollHistory(a.el,historyStepTop(a.el,x));a.steps++;a.stable=now;return false;}
    scrollHistory(a.el,0);if(now-a.stable<15000)return false;
    beginRestore(a,true);return false;
  }
  if(x.stop||networkSignal()||blockingDialog())return false;
  const el=historyScroller(x);if(!el){if(historyAnchor&&!matchesTail(historyAnchor,x))return failHistory(r,'Последний ответ после изменения контейнера не подтверждён.');historyChecked=key;historyManualKey=null;historyRetryCount=0;historyDeadline=null;historyAnchor=null;delete s.historyIncomplete;if(historyManualDraft){syncCounter(r.chat,x);if(x.users&&x.after&&x.answer)commitManualHistory(r);else{historyManualDraft=null;s.historyIncomplete=true;}}saveHistory(r);persist();render();return true;}
  if(now>=historyDeadline)return failHistory(r,'Истекло время проверки истории.');
  scrollHistory(el,bottomOf(el));historyScan={el,start:now,stable:now,sig:'',steps:0,tailId:'',tailReplyId:'',tailSignature:'',atTail:true};
  s.historyIncomplete=true;persist();render();return false;
}
function stallSignature(r,x){return C.fingerprint(JSON.stringify([r.canonical,x.userId||C.fingerprint(x.user),x.answerId,C.fingerprint(x.answer),x.stop]));}
function stalled(r,x,alert){
  if(!['active','waiting','handoff'].includes(s.phase)||!x.users||networkSignal(alert)||s.network||blockingDialog()||C.limit(alert)||C.interruption(alert)||C.contextNotice(alert)){clearStall();return false;}
  const p=s.pending;
  if(s.phase!=='active'&&(!p?.confirmed||p.kind==='resume'&&s.chat!==r.chat||C.normalize(x.user)!==C.normalize(p.text)||(p.confirmedUserId&&x.userId&&p.confirmedUserId!==x.userId))){clearStall();return false;}
  // No timeout for completed replies or deliberate idle/paused states.
  const pendingResponse=x.stop||!x.after||!x.answer||(p?.answerId&&p.answerId===x.answerId);
  if(!pendingResponse){clearStall();return false;}
  const e=composer();if(!e||hasDraft(e)||hasAttachments(e)||historyScan||historyRestoring){clearStall();return false;}
  const now=Date.now(),sig=stallSignature(r,x);const floor=Number.isFinite(p?.sentAt)?p.sentAt:(Number.isFinite(s.runStartedAt)?s.runStartedAt:now);if(!Number.isFinite(s.runStartedAt)&&!Number.isFinite(p?.sentAt)){s.runStartedAt=now;delete s.stallClock;stallWatch=null;}
  if(!stallWatch&&s.stallClock?.sig===sig&&now-s.stallClock.seen<=120000&&now>=s.stallClock.seen)stallWatch={...s.stallClock,since:Math.max(s.stallClock.since,floor)};
  if(!stallWatch||stallWatch.sig!==sig||now-stallWatch.seen>120000||now<stallWatch.seen){stallWatch={sig,since:now,seen:now};s.stallClock={...stallWatch};persist();return false;}
  stallWatch.seen=now;if(!s.stallClock||now-s.stallClock.seen>=15000){s.stallClock={...stallWatch};persist();}const v=currentPolicy();return !r.standalone&&v.transfer&&now-stallWatch.since>=v.transferMinutes*MINUTE&&(!Number.isFinite(p?.sentAt)||now-p.sentAt>=v.transferMinutes*MINUTE);
}

const MESSAGE_REGION='[data-message-author-role], [data-turn], [data-dil-response], [data-search-result-target], [contenteditable="true"], pre, code';
// Recheck immediately before a send or transfer, not only in the polling loop.
function completedTerminal(x){if(!x?.after||x.stop||!x.answer||!C.stopStatus(x.answer))return false;const mark=s.terminalOverride;return !(mark?.route===location.pathname&&mark.hash===C.fingerprint(x.answer));}
function safetyEvidence(alert,x){
  if(C.safetyNotice(alert))return alert;
  if(x?.after&&x.answer&&C.safetyNotice(x.answer))return x.answer;
  // The actual warning can be a plain card without an assistant role or alert.
  // Look only for a visible exact title with its explanatory footer, after the
  // latest user turn. Never treat user quotes, hidden cards or code as alerts.
  const scope=main();
  const title=/^(?:Этот контент нельзя показать из соображений безопасности|This content (?:cannot|can.t) be (?:shown|displayed) (?:for safety reasons|due to safety concerns))[.!]?$/iu;
  const footer=/(?:Если вам кажется, что это ошибка|Если вы считаете, что это ошибка|If you think this is an error|If you believe this is an error)/iu;
  if(!/(?:нельзя показать из соображений безопасности|(?:shown|displayed) (?:for safety reasons|due to safety concerns))/iu.test(scope.textContent||scope.body?.textContent||''))return '';
  const excluded='aside,nav,form,pre,code,blockquote,[hidden],[aria-hidden="true"],[inert],[contenteditable="true"],[data-message-author-role="user"],[data-turn="user"],[data-search-result-target],#chatflow-host';
  for(const e of scope.querySelectorAll('div,span,p,strong,b,h2,h3,[role="heading"]')){
    if(!historyAllowed(e)||!visible(e)||actualClosest(e,excluded))continue;
    if(x?.userNode&&!follows(x.userNode,e))continue;
    const own=C.normalize(getText(e)).replace(/[*`]/g,'');
    if(own.length<=900&&footer.test(own)&&C.safetyNotice(own)&&!e.querySelector('form,#prompt-textarea,blockquote,pre,code,[data-message-author-role="user"],[data-turn="user"],[data-search-result-target]')&&(!x?.userNode||!e.contains(x.userNode)))return own;
    if(!title.test(own))continue;
    for(let n=e.parentElement,i=0;n&&i<5&&n!==document.body&&n!==document.documentElement;n=n.parentElement,i++){
      if(actualClosest(n,excluded)||n.querySelector('form,#prompt-textarea')||(x?.userNode&&n.contains(x.userNode)))break;
      const t=C.normalize(getText(n));if(t.length>900)break;
      if(footer.test(t)&&C.safetyNotice(t))return t;
    }
  }
  return '';
}
function markSafety(evidence,x,explicitStart=false){
  const r=C.route(location.href);if(!r?.chat){halt('Предупреждение безопасности; адрес задачи не подтверждён. Автоматизация остановлена.');return true;}
  if(explicitStart){s.project=r.project;s.chat=r.chat;s.armed=true;}else if(s.project===r.project){s.chat=r.chat;}else if(C.transferRouteWait(s,location.href)?.target&&C.route(C.transferRouteWait(s,location.href).target)?.chat===r.chat){s.project=r.project;s.chat=r.chat;}else{if(s.chat===r.chat)s.safetyBlocked=r.canonical;s.terminalStop={route:location.pathname,hash:C.fingerprint(evidence),status:'SAFETY'};halt('Предупреждение безопасности при неподтверждённом адресе. Автоматизация остановлена.');return true;}
  s.safetyBlocked=r.canonical;s.terminalStop={route:location.pathname,hash:C.fingerprint(evidence),status:'SAFETY'};
  autoReport=null;delete s.safeReportQueue;delete s.safeReportRequest;delete s.terminalOverride;
  diagnostic('task-safety-blocked',x,'safety');
  halt('Задача заблокирована системой безопасности. Повтор и перенос исключены; разрешена только заранее заданная независимая очередь.');return true;
}
function safetyGate(alert,x,explicitStart=false){
  const r=C.route(location.href),evidence=safetyEvidence(alert,x);
  if(evidence)return markSafety(evidence,x,explicitStart);
  if(r?.chat&&s.safetyBlocked&&C.route(s.safetyBlocked)?.chat===r.chat){s.terminalStop={route:location.pathname,status:'SAFETY'};halt('Задача заблокирована системой безопасности. Повтор исключён.');return true;}
  return false;
}
// Native length-limit UI: a compact pair of the exact localized sentence and
// the native new-chat action. Turn wrappers are not themselves message bodies.
// A real UI error can live inside an assistant turn or a message-ID wrapper.
// Do not accept authored content or a historical card; never click the control.
const NATIVE_LIMIT_SENTENCE=/^(?:вы достигли максимальной длины этого (?:обсуждения|разговора|диалога|чата|беседы), но можете продолжить (?:обсуждение|разговор|диалог|чат|беседу), начав новый (?:чат|разговор|диалог)[.!]?|you(?:’ve|'ve| have) reached the maximum length (?:for|of) this conversation, but you can keep talking by starting a new chat[.!]?)$/iu;
const NATIVE_LIMIT_ACTION=/^(?:начать новый чат|начать новый разговор|start (?:a )?new chat|start (?:a )?new conversation)$/iu;
const NOTICE_BLOCK='.markdown,pre,code,blockquote,form,[contenteditable="true"],aside,nav,[hidden],[aria-hidden="true"],[inert],[role="dialog"],dialog,#chatflow-host';
const USER_NOTICE_BLOCK='[data-message-author-role="user"],[data-turn="user"],[data-search-result-target]';
const NATIVE_LIMIT_BLOCK=USER_NOTICE_BLOCK+','+NOTICE_BLOCK;
const NATIVE_LIMIT_BODY='[data-message-author-role="assistant"],[data-turn="assistant"],[data-message-id],[data-dil-response]';
const NATIVE_LIMIT_MARK='[role="alert"],[data-testid="conversation-error"],[data-testid="conversation-limit"],[data-testid="context-limit"],[data-testid="error-message"],[data-testid="conversation-error-message"],[data-testid="conversation-length-error"],[data-testid="conversation-limit-error"]';
let nativeLimitTrace={contextTextSeen:false,contextActionSeen:false,contextPairSeen:false,contextNativeSeen:false,contextInTurn:false,contextRejected:false};
function nativeLimitText(e){return C.normalize(e.innerText??e.textContent).replace(/[\u200b\u200e\u200f\ufeff]/g,'').trim();}
function noticeVisible(e,excluded){
  if(!visible(e)||actualClosest(e,excluded))return false;
  for(let n=e;n;n=n.parentElement){
    const style=getComputedStyle(n);
    if(style.opacity==='0'||style.contentVisibility==='hidden')return false;
  }
  return true;
}
function nativeLimitVisible(e){return noticeVisible(e,NATIVE_LIMIT_BLOCK);}
function lastNoticeUser(){
  return [...document.querySelectorAll(USER_NOTICE_BLOCK)].filter(e=>historyAllowed(e)&&!actualClosest(e,'[data-message-author-role="assistant"],'+NOTICE_BLOCK)).at(-1);
}
function nativeLimitRed(e){const c=getComputedStyle(e).color.match(/\d+(?:\.\d+)?/g)?.slice(0,3).map(Number);return !!c&&c.length===3&&c[0]>=100&&c[0]-c[1]>=35&&c[0]-c[2]>=25;}
function nativeLimitErrorMark(text,card){
  // Recognize an explicit UI marker or error-colored text in an error-styled card.
  // CSS color alone is not enough inside authored message bodies.
  if(actualClosest(text,NATIVE_LIMIT_MARK)||actualClosest(card,NATIVE_LIMIT_MARK))return true;
  if(!nativeLimitRed(text))return false;
  for(let n=text;n;n=n.parentElement){
    const cls=String(n.getAttribute('class')||'');
    if(/(?:text|border|bg|surface)[\w:-]*(?:error|danger|destructive|red-\d{2,3})/i.test(cls))return true;
    const st=getComputedStyle(n),border=st.borderTopColor.match(/\d+(?:\.\d+)?/g)?.slice(0,3).map(Number);
    if(border?.length===3&&parseFloat(st.borderTopWidth)>0&&border[0]>=100&&border[0]-border[1]>=15&&border[0]-border[2]>=15)return true;
    if(n===card)break;
  }return false;
}
function nativeLimitCard(last){
  const trace={contextTextSeen:false,contextActionSeen:false,contextPairSeen:false,contextNativeSeen:false,contextInTurn:false,contextRejected:false};nativeLimitTrace=trace;
  // Cheap prefilter, no text is exported in diagnostics.
  const body=String(document.body?.textContent||'');if(!/(?:максимальн\s*ой\s+длин|maximum\s+length)/iu.test(body.replace(/[\u200b\u200e\u200f\ufeff]/g,'')))return '';
  const controls=[...document.querySelectorAll('button,a,[role="button"],[tabindex],[data-testid*="new-chat"],[data-testid*="new-conversation"]')].filter(b=>[getText(b),b.getAttribute('aria-label'),b.getAttribute('title')].some(v=>NATIVE_LIMIT_ACTION.test(C.normalize(v))));
  trace.contextActionSeen=controls.some(nativeLimitVisible);
  // Start at text, rather than assuming a particular action tag, ancestry depth,
  // child order, or wrapper identity. Choose the smallest matching text node.
  const candidates=[...document.querySelectorAll('div,span,p,[role="status"],[role="alert"]')].filter(e=>{const t=e.textContent||'';return t.length<=650&&NATIVE_LIMIT_SENTENCE.test(C.normalize(t).replace(/[\u200b\u200e\u200f\ufeff]/g,'').trim());});
  trace.contextTextSeen=candidates.some(e=>visible(e));
  for(const text of candidates){
    if(!nativeLimitVisible(text)||!NATIVE_LIMIT_SENTENCE.test(nativeLimitText(text))||(last&&!follows(last,text))){trace.contextRejected=true;continue;}
    // Avoid parent elements with hidden duplicate text or message content mixed in.
    if(candidates.some(e=>e!==text&&text.contains(e)&&nativeLimitVisible(e)&&NATIVE_LIMIT_SENTENCE.test(nativeLimitText(e))))continue;
    for(let n=text.parentElement,depth=0;n&&n!==document.body&&n!==document.documentElement&&depth<24;n=n.parentElement,depth++){
      if(!nativeLimitVisible(n)||n.querySelector('form,#prompt-textarea,[data-message-author-role="user"],[data-turn="user"],[data-search-result-target],pre,code,blockquote,.markdown,[contenteditable="true"]')||last&&n.contains(last))break;
      if((n.textContent||'').length>750||nativeLimitText(n).length>600)break;
      const buttons=controls.filter(b=>n.contains(b)&&!text.contains(b)&&nativeLimitVisible(b)&&(!last||follows(last,b)));
      if(buttons.length===0)continue;
      trace.contextPairSeen=true;
      const wrapped=!!actualClosest(n,NATIVE_LIMIT_BODY)||!!actualClosest(text,NATIVE_LIMIT_BODY);trace.contextInTurn||=wrapped;
      // A genuine card is compact, and does not have model reply feedback or
      // surrounding authored text. Exclude ambiguous nested/duplicate actions.
      const unique=buttons.filter(b=>!buttons.some(a=>a!==b&&a.contains(b)));
      if(unique.length!==1||n.querySelector('button[data-testid*="response-turn-action"],button[data-testid="copy-turn-action-button"]')){trace.contextRejected=true;break;}
      const action=unique[0],label=nativeLimitText(action);
      // Ignore accessibility-only children that do not appear in the visible UI.
      const whole=nativeLimitText(n),sentence=nativeLimitText(text);
      const rest=C.normalize(whole.replace(sentence,''));
      if(rest&&rest!==label&&!NATIVE_LIMIT_ACTION.test(rest)){trace.contextRejected=true;break;}
      if(wrapped&&!nativeLimitErrorMark(text,n)){trace.contextRejected=true;break;}
      // If the banner lives inside an actual DIL/markdown message text body,
      // require an explicit native error marker, not merely presentation color.
      if(actualClosest(text,'[data-d-text-flow],[data-d-component="text"]')&&!actualClosest(text,NATIVE_LIMIT_MARK)){trace.contextRejected=true;break;}
      trace.contextNativeSeen=true;return sentence;
    }
  }return '';
}
function uiAlerts(){
  const last=lastNoticeUser();
  const excluded=MESSAGE_REGION+','+NOTICE_BLOCK+', [data-message-id]';
  const selector='[role="alert"],[data-sonner-toast],'+NATIVE_LIMIT_MARK;
  const alerts=[];
  for(const e of document.querySelectorAll(selector)){
    if(!noticeVisible(e,excluded)||e.querySelector?.(excluded))continue;
    const text=(e.innerText??e.textContent??'').trim();
    if(C.contextNotice(text)){
      // Full native cards must pass the same pair/ambiguity checks even when
      // marked role=alert. Short direct errors may have no action at all.
      const stale=last&&(e.contains(last)||!follows(last,e));
      const card=e.querySelector?.('button,a,[role="button"],[tabindex],[data-testid*="new-chat"]')||
        text.split(/\n/).some(line=>NATIVE_LIMIT_SENTENCE.test(C.normalize(line)));
      if(stale||card){
        // A withheld context flag must not suppress a simultaneous hard stop.
        if(C.limit(text))alerts.push('Usage limit reached');
        if(C.safetyNotice(text))alerts.push('This content cannot be shown for safety reasons');
        continue;
      }
    }
    alerts.push(text);
  }
  const native=nativeLimitCard(last);if(native)alerts.push(native);
  return alerts.join('\n');
}
function networkSignal(alert=uiAlerts()){
  const kind=C.networkKind(alert,navigator.onLine);
  const stream=/^(?:ошибка в потоке сообщений|error in (?:the )?message stream)[.!…]?$/iu;
  if(kind==='error'&&String(alert).split('\n').some(t=>stream.test(C.normalize(t))))return 'stream';
  if(kind)return kind;
  // The actual disconnect card may have no role=alert. Only exact short UI
  // strings outside conversation content qualify, never a quote in a reply.
  const exact=/^(?:соединение прервано[.!]?\s*(?:ожидание полного ответа[.!]?)?|ожидание полного ответа[.!]?|connection interrupted[.!]?\s*(?:waiting for (?:the )?full response[.!]?)?|waiting for (?:the )?full response[.!]?|reconnecting(?:[.…]+)?|восстановление соединения(?:[.…]+)?)$/i;
  const exactError=/^(?:network error|network request failed|failed to fetch|service unavailable|bad gateway|gateway timeout|error in (?:the )?message stream|error generating a response|something went wrong|ошибка сети|сетевая ошибка|не удалось подключиться|ошибка генерации|ошибка в потоке сообщений|временная ошибка сервера|сервис временно недоступен|что-то пошло не так)[.!…]?$/i;
  if(!C.networkKind(document.body?.textContent||''))return '';
  for(const e of document.querySelectorAll('div,span,p,[role="status"]')){if(!e.children.length&&noticeVisible(e,MESSAGE_REGION+','+NOTICE_BLOCK+', [data-message-id]')){const t=C.normalize(e.innerText??e.textContent);if(exact.test(t))return 'waiting';if(stream.test(t))return 'stream';if(exactError.test(t))return 'error';}}

  return '';
}
// A system marker can remain after a transport failure has disappeared.
// Require the current user turn, the exact native label and an idle composer.
function interruptedMarker(x){
 if(!x?.userNode||x.stop)return '';
 const exact=/^(?:вы остановили выполнение через|you stopped (?:the )?(?:response|generation|execution) after)\s+(?=[0-9])(?:[0-9]+[.,]?\s*(?:ч(?:ас(?:а|ов)?)?\.?|мин(?:ут(?:ы)?)?\.?|с(?:екунд(?:ы)?)?\.?|h(?:ours?)?|m(?:in(?:utes?)?)?|s(?:ec(?:onds?)?)?)\s*)+$/iu;
 const exclude=MESSAGE_REGION+', aside, nav, form, blockquote, [hidden], [aria-hidden="true"], [inert], [role="dialog"], dialog';
 for(const el of main().querySelectorAll('div,span,p,[role="status"]')){
  if(el.children.length||!visible(el)||actualClosest(el,exclude)||!follows(x.userNode,el))continue;
  const text=C.normalize(getText(el));if(exact.test(text))return text;
 }
 return '';
}
const transportWork='Соединение было прервано. Проверь актуальное сохранённое состояние проекта и результаты предыдущего запроса. Не повторяй уже выполненные или неподтверждённые операции вслепую. Продолжи только оставшиеся разрешённые задачи.';
async function recoverInterruptedTransport(r,x,alert){
 const n=s.network,old=s.transportRecovery,mark=interruptedMarker(x),p=s.pending;
 // A previously prepared recovery can retry preflight only before a click.
 // It cannot authorize another recovery of a second failed response.
 if(n?.identityHold){
   if(C.limit(alert)||C.contextNotice(alert)||safetyEvidence(alert,x)||completedTerminal(x))return false;
   const identity=!!(p?.confirmed&&x.users&&C.normalize(x.user)===C.normalize(p.text)&&((p.confirmedUserId&&x.userId)?p.confirmedUserId===x.userId:confirmedUserNode===x.userNode||!!(p.observedReplyId&&x.answerId===p.observedReplyId)||!!(p.answerId&&x.previousAnswerId===p.answerId)));
   const fresh=!!(x.after&&x.answer&&x.answerId&&x.answerId!==p?.answerId);
   if(!mark&&!C.interruption(alert)&&identity&&(x.stop||(fresh&&x.finalFeedback))){delete s.network;stableKey='';p.at=Date.now();event('Исходный запрос и возобновление ответа подтверждены. Продолжаем наблюдение без повторной отправки.');return false;}
   s.reason='Генерация прервана, идентичность ответа не подтверждена. Исходный запрос сохранён; повтор и перенос не выполняются.';render();return true;
 }
 if(!n&&!(old&&s.phase==='active'&&!p))return false;
 if(!mark){if(!n&&old&&s.phase==='active'&&!p){s.terminalStop={route:location.pathname,status:'NETWORK_INTERRUPTED'};halt('Признак прерывания исчез до подтверждения отправки. Нужна проверка; запрос не повторён.');return true;}return false;}
 if(C.limit(alert)||C.contextNotice(alert)||safetyEvidence(alert,x)||completedTerminal(x))return false;
 if(n&&n.interruptedSince==null){n.interruptedSince=Date.now();diagnostic('network-interrupted',x,'generation-interrupted');persist();}
 if(n&&Date.now()-n.interruptedSince<5000)return true;
 const refuse=why=>{s.terminalStop={route:location.pathname,status:'NETWORK_INTERRUPTED'};halt(why);return true;};
 if(n){
  if(s.independentRun)return refuse('Связь прервала независимую задачу. Автоматический повтор запрещён.');
  if(old)return refuse('Повторное прерывание после восстановления сети. Цикл на паузе; повтор запроса запрещён.');
  if(!p?.confirmed||!p.clicked||!['waiting','handoff'].includes(s.phase)||!x.users||C.normalize(x.user)!==C.normalize(p.text)||!(p.confirmedUserId&&x.userId?p.confirmedUserId===x.userId:confirmedUserNode===x.userNode||p.confirmedUsers===x.users)){
    if(confirmedOrdinaryWork()&&(!x.users||C.normalize(x.user)===C.normalize(p.text))&&!(p.confirmedUserId&&x.userId&&p.confirmedUserId!==x.userId)){n.identityHold=true;replyHold('request-identity',x);persist();return true;}
    return refuse('Генерация прервана после сбоя сети, но доставка запроса не подтверждена. Команда не повторена.');
  }
  if(s.contextRun?.enabled)return refuse('Генерация задания Studio прервана после сбоя сети. Требуется проверка сохранённой попытки.');
  s.transportRecovery={route:r.canonical,userId:x.userId||'',users:x.users,userHash:C.fingerprint(C.normalize(x.user)),marker:C.fingerprint(mark),at:Date.now()};
  delete s.network;delete s.pending;clearStall();completionWait=null;stableKey='';setPhase('active','Сеть восстановлена, предыдущая генерация прервана. Проверяем состояние перед отдельным запросом восстановления.');
 }
 stableKey='';render();return true;
}
function holdInterruptedTransport(x,alert){
 const n=s.network,p=s.pending;
 if(!n||C.contextNotice(alert)||completedTerminal(x))return false;
 const mark=interruptedMarker(x);
 if(!mark&&!n.interruptedSince)return false;
 const sameRequest=!!(p?.confirmed&&x.users&&C.normalize(x.user)===C.normalize(p.text)
   &&(p.confirmedUserId&&x.userId?p.confirmedUserId===x.userId:confirmedUserNode===x.userNode));
 // A visible stopped label is not authorization for another request. A resumed
 // stream or verified final, linked to the original request, can leave this hold.
 if(sameRequest&&(x.stop||x.after&&x.answer&&x.finalFeedback&&(!p.answerId||x.answerId&&x.answerId!==p.answerId)))return false;
 if(n.interruptedSince==null){
   n.interruptedSince=Date.now();
   s.reason='Генерация прервана. Сохраняем исходный запрос и ждём восстановления ответа; команда не повторяется.';
   diagnostic('network-interrupted',x,'generation-interrupted');event(s.reason);
 }
 stableKey='';render();return true;
}
function networkHold(kind,x){
  stableKey='';const now=Date.now();const previous=s.network;const changed=!previous||previous.kind!==kind;
  if(!previous){s.network={since:now,kind,answerId:x.answerId,answerHash:C.fingerprint(x.answer),hadBusy:x.stop,awaiting:['waiting','sending','handoff'].includes(s.phase)||x.stop||!!(x.users&&!x.after)};}
  else if(previous.kind!==kind){s.network.kind=kind;}
  // Bound online recovery across banner changes and reconnects. Offline time
  // does not consume this budget, but repeated disconnects cannot erase it.
  const n=s.network;const wasStream=n.stream===true;
  if(kind==='stream')n.stream=true;
  if(kind==='offline'){
    if(Number.isFinite(n.onlineSince))n.onlineElapsed=(n.onlineElapsed||0)+Math.max(0,now-n.onlineSince);
    delete n.onlineSince;
  }else if(!Number.isFinite(n.onlineSince))n.onlineSince=now;
  const cfg=currentPolicy(),limit=(cfg.refresh?2*cfg.refreshMinutes+2:2)*MINUTE;
  const elapsed=(n.onlineElapsed||0)+(Number.isFinite(n.onlineSince)?Math.max(0,now-n.onlineSince):0);
  if(kind!=='offline'&&elapsed>=limit){
    if(!n.overdue){n.overdue=true;
      s.reason='Ответ пока не восстановился после сбоя связи. Диспетчер включён, исходный запрос сохранён; повтора не будет.';
      diagnostic('network-hold',x,n.stream?'stream-overdue':'connection-overdue');event(s.reason);}
    render();return;
  }
  s.reason=kind==='offline'?'Нет сети. Диспетчер включён; ждём подключения.':n.stream?'Ошибка в потоке сообщений. Ждём восстановления ответа; повторная отправка запрещена.':kind==='verify'?'Связь восстановилась, но завершение ответа не подтверждено. Ждём обновления истории.':'Соединение прервано или сервер недоступен. Ждём полный ответ; возможна безопасная перезагрузка.';
  // Network downtime is not a generation timeout.
  s.started=now;if(s.pending)s.pending.at=now;if(s.phase==='rollover')s.rollStarted=now;if(changed||wasStream!==!!n.stream)event('Связь/сервер: '+kind+'. Ожидаем восстановления, повторная отправка запрещена.');else render();
}
function networkGate(x,kind){
  if(kind){networkHold(kind,x);return true;}
  if(!s.network)return false;
  // An unchanged partial reply after the disconnect card disappears is not
  // evidence that the server completed it. Resume when streaming is visible,
  // the response changes, or a separately recognized final feedback block exists.
  const n=s.network;
  if(n.awaiting&&!x.stop&&(!x.after||!x.answer||(n.answerId===x.answerId&&n.answerHash===C.fingerprint(x.answer)&&!x.finalFeedback))){networkHold('verify',x);return true;}
  delete s.network;stableKey='';s.started=Date.now();if(s.pending)s.pending.at=Date.now();if(s.phase==='rollover')s.rollStarted=Date.now();event('Связь восстановлена. Продолжаем проверку текущего запроса.');return false;
}
function deferBeforeClick(p,kind){
  // This branch is reached only before the actual click. Preserve our own
  // exact draft locally; never authorize a retry of an ambiguous click.
  if(p){approvedDraft=unsentCheckpoint(p);s.retryDraft={...approvedDraft};}
  delete s.pending;setPhase(p?.kind==='resume'?'rollover':'active','Связь прервана до отправки. Ожидаем восстановления.');networkHold(kind,snap());persist();
}

function editorText(e){if(!e)return '';if(e instanceof HTMLTextAreaElement||e instanceof HTMLInputElement)return String(e.value??'');return String(e.textContent??'');}
function hasDraft(e){return !!editorText(e).replace(/[\u200B\uFEFF]/g,'').trim();}
function hasSelectedPlugin(e){if(!e)return false;const scope=e.closest('[data-type="unified-composer"]')||e.closest('[data-testid="composer"]')||scopeOf(e);return !!first(['[data-testid="plugin-chip"]','[data-testid="app-chip"]','[data-testid="composer-plugin-chip"]','[data-testid="composer-app-chip"]','[data-testid="connector-chip"]','[data-testid="selected-tool-chip"]','button[aria-label^="Remove app"]','button[aria-label^="Remove plugin"]','button[aria-label^="Удалить приложение"]','button[aria-label^="Удалить плагин"]','button[aria-label^="Убрать приложение"]'],scope);}
function hasAttachments(e){if(!e)return false;if(hasSelectedPlugin(e))return true;const scope=scopeOf(e);return !!first(['[data-testid="attachment-preview"]','[data-testid="file-preview"]','[data-testid="attachment-chip"]','[data-testid="composer-attachment"]','button[aria-label^="Remove attachment"]','button[aria-label^="Удалить вложение"]'],scope)||!!e.querySelector?.('img, [data-attachment-id], [contenteditable="false"]:not(br)');}
function draftMatches(e,text){
  const shown=editorText(e);
  return text.includes('\n')?C.normalize(shown)===C.normalize(text):shown===text;
}
function ownDraft(e,txt){return !!e&&approvedDraft!==null&&approvedDraft.draftWritten!==false&&approvedDraft.route===location.pathname&&approvedDraft.text===txt&&draftMatches(e,txt);}
function editorProblem(e,txt){if(!e)return editorCandidates().length>1?'Найдено несколько полей ввода. Ничего не отправлено.':'Не найдено доступное поле ввода ChatGPT. Ничего не отправлено.';if(hasSelectedPlugin(e))return 'В поле ввода выбран плагин. Ничего не отправлено.';if(hasAttachments(e))return 'В поле ввода есть вложение. Ничего не отправлено.';if(hasDraft(e)&&!ownDraft(e,txt))return 'В поле ввода есть черновик. Ничего не отправлено.';return '';}

function safeRoute(){const r=C.route(location.href);if(!r||r.project!==s.project)return null;const migrating=s.phase==='rollover'||(s.phase==='sending'&&s.pending?.kind==='resume');if(migrating){if(!r.chat)return r;if(r.chat===s.oldChat)return s.phase==='rollover'?r:null;if(s.phase==='sending'&&s.pending?.kind==='resume'){const allocated=s.pending.observedChat||C.route(s.pending.route)?.chat;if(allocated&&allocated!==r.chat)return null;if(s.pending.clicked||(s.newClicked&&allocated===r.chat))return r;}if(s.phase==='rollover'&&s.newClicked)return r;return null;}return r.chat&&r.chat===s.chat?r:null;}
// After confirmation, the SPA can temporarily expose the project landing page
// while rebuilding the new conversation. Wait there, never send or navigate.
function resumeRouteHold(){const r=C.route(location.href);return (s.phase==='active'||(s.phase==='waiting'&&s.pending?.confirmed)||(s.phase==='sending'&&s.pending?.clicked&&s.pending.kind==='work'))&&s.chat&&r?.project===s.project&&!r.chat?r:null;}
// A transfer may briefly expose the old conversation while the SPA mounts the new one.
// Hold only the explicitly recorded origin, never another project or chat.
function transferOriginHold(){const r=C.route(location.href),p=s.pending;return p?.kind==='resume'&&p.clicked&&['sending','waiting','handoff'].includes(s.phase)&&r?.project===s.project&&r.chat&&r.chat===(p.originChat||s.oldChat)?r:null;}
// Hold an ambiguous route without running the normal send/rollover state machine.
// If the same confirmed conversation is exposed under an unscoped/alias URL,
// return to its already verified project URL once, only after generation ends.
async function waitTransferRoute(hold){
  const now=Date.now(), alert=uiAlerts(), x=snap();
  // When the UI created the actual user bubble before allocating an address,
  // the exact live node can tie a later alias to that click in this document.
  const routeNow=C.route(location.href),pending=s.pending;
  if(!hold.target&&routeNow?.chat&&pending?.kind==='resume'&&!pending.confirmed&&transferUserNode&&x.userNode===transferUserNode&&x.users===1&&C.normalize(x.user)===C.normalize(pending.text)&&routeNow.chat!==pending.originChat){
    pending.observedChat=routeNow.chat;hold=C.transferRouteWait(s,location.href)||hold;diagnostic('route-identity-observed',x);persist();
  }
  if(safetyGate(alert,x))return;
  if(C.limit(alert))return halt('Лимит ChatGPT. Автоматическое возобновление отключено.');
  if(!x.stop&&x.after&&x.answer&&C.stopStatus(x.answer))return projectGate(x.answer);
  if(!s.transferRouteWait){stableKey='';s.transferRouteWait={since:now,returned:false,idleSince:null};s.reason='Адрес нового чата временно изменился. Цикл сохранён; ждём подтверждения проекта, запрос не повторяем.';event(s.reason);}
  const wait=s.transferRouteWait;wait.restored=false;
  if(navigator.onLine===false){stableKey='';return;}
  if((hold.target||hold.kind==='unverified-chat'&&x.userNode&&C.normalize(x.user)===C.normalize(s.pending?.text))&&x.stop){stableKey='';if(wait.idleSince!==null){wait.idleSince=null;persist();}}else if(wait.idleSince==null){wait.idleSince=now;persist();}
  const expired=now-wait.since>=Math.max(120000,currentPolicy().transferMinutes*MINUTE)||(wait.idleSince!=null&&now-wait.idleSince>=120000);
  if(expired){s.terminalStop={route:location.pathname,status:'ROUTE_HOLD'};return halt('Адрес нового чата не восстановился. Цикл на паузе, запрос не повторён. Открой этот чат внутри исходного проекта.');}
  // Never navigate away while a request is running, a draft is present, or
  // the last user turn cannot be tied to the already confirmed first request.
  const p=s.pending, e=composer();
  if(!hold.target||wait.returned||!currentPolicy().refresh||now-wait.since<15000||x.stop||!x.after||!x.answer||!x.users||C.normalize(x.user)!==C.normalize(p?.text)||p?.confirmedUserId&&x.userId&&p.confirmedUserId!==x.userId||!e||hasDraft(e)||hasAttachments(e)||blockingDialog()||networkSignal(alert)||C.interruption(alert)||C.contextNotice(alert)){stableKey='';return;}
  if(!complete(x))return;
  const runEpoch=epoch;wait.returned=true;s.reason='Возвращаемся к подтверждённому адресу этого же чата в исходном проекте.';event(s.reason);
  if(!await saveQueue||epoch!==runEpoch||!running())return;
  const h=C.transferRouteWait(s,location.href), fresh=snap(), a=uiAlerts(), ed=composer();
  if(!h||h.target!==hold.target||fresh.stop||!fresh.after||!fresh.answer||C.normalize(fresh.user)!==C.normalize(p?.text)||p?.confirmedUserId&&fresh.userId&&p.confirmedUserId!==fresh.userId||!ed||hasDraft(ed)||hasAttachments(ed)||blockingDialog()||networkSignal(a)||C.limit(a)||C.interruption(a)||C.contextNotice(a)||safetyEvidence(a,fresh)||completedTerminal(fresh))return;
  location.assign(hold.target);
}
// Only retry before an actual submit invocation. Preserve exact draft and tail identity.
function unsentCheckpoint(p){return {route:p.route,text:p.text,kind:p.kind,users:p.users,assist:p.assist,userId:p.userId||'',answerId:p.answerId||'',tailUser:p.tailUser,tailAnswer:p.tailAnswer,firstAt:p.firstAt??p.at,draftWritten:p.draftWritten===true};}
function sameUnsentTail(p,x){
  if(!p||x.stop)return false;
  if(p.userId&&x.userId&&p.userId!==x.userId)return false;
  if(p.answerId&&x.answerId&&p.answerId!==x.answerId)return false;
  if(p.tailUser!=null&&p.tailUser!==C.fingerprint(x.user))return false;
  if(p.tailAnswer!=null&&p.tailAnswer!==C.fingerprint(x.answer))return false;
  return (p.users===x.users&&p.assist===x.assist)||!!(p.answerId&&x.answerId===p.answerId&&p.tailUser!=null&&p.tailAnswer!=null);
}
function missingUnsentTail(p,x){return p.users>0&&!x.users||p.assist>0&&!x.assist;}
function deferUnsent(p,x,detail,why){
  // The current JS call still knows it never invoked click. A terminated
  // document recovering the durable intent cannot make that distinction.
  p.clicked=false;
  diagnostic('preflight-retry',x,detail);
  approvedDraft=unsentCheckpoint(p);
  s.retryDraft={...approvedDraft};
  delete s.pending;
  s.preflightAttempts=Math.min(1000,(s.preflightAttempts||0)+1);
  s.retryAt=Date.now()+Math.min(60000,5000*2**Math.min(4,s.preflightAttempts-1));
  completionWait=null;emptySince=null;stableKey='';
  setPhase(p.kind==='resume'?'rollover':'active','Команда ещё не отправлена. '+why);
  event(s.reason);
}
function rejectUnsent(p,x,detail,why){
  p.clicked=false;
  diagnostic('preflight-rejected',x,detail);
  return halt(why);
}
function preflight(p,e,x,alerts,stage,button){
  const live=composer();
  if(safetyEvidence(alerts,x)){p.clicked=false;return safetyGate(alerts,x);}
  if(C.limit(alerts))return deferUnsent(p,x,'quota','Достигнут лимит ChatGPT. Ждём его снятия; команда не отправлена.');
  if(!safeRoute()||location.pathname!==p.route){
    if(C.workRouteWait(s,location.href)?.kind==='loading-root')return deferUnsent(p,x,'route-unrecognized','Ждём возвращения подтверждённого адреса.');
    return rejectUnsent(p,x,'route-changed','Чат изменился. Команда не отправлена.');
  }
  if(C.contextNotice(alerts)){
    p.clicked=false;
    diagnostic('preflight-rejected',x,'context-limit');
    return p.kind==='resume'?halt('Ошибка длины в новом чате.'):rollover('Контекст исчерпан перед отправкой.');
  }
  if(completedTerminal(x)){p.clicked=false;return projectGate(x.answer);}
  const net=networkSignal(alerts);
  if(net){p.clicked=false;diagnostic('preflight-retry',x,'network');return deferBeforeClick(p,net);}
  if(C.interruption(alerts))return rejectUnsent(p,x,'generation-interrupted','Генерация прервана. Команда не отправлена.');
  if(hasSelectedPlugin(live))return rejectUnsent(p,x,'plugin-selected','Выбран плагин. Команда не отправлена.');
  if(hasAttachments(live))return rejectUnsent(p,x,'attachments','Появилось вложение. Команда не отправлена.');
  if(live&&hasDraft(live)&&!(p.draftWritten?draftMatches(live,p.text):ownDraft(live,p.text)))return rejectUnsent(p,x,'draft-changed','Черновик изменён. Команда не отправлена.');
  if(blockingDialog())return deferUnsent(p,x,'dialog','Ждём закрытия диалогового окна.');
  if(x.stop)return deferUnsent(p,x,'editor-busy','Ждём окончания генерации и сверки истории.');
  if(missingUnsentTail(p,x))return deferUnsent(p,x,'tail-missing','Ждём возвращения последнего сообщения.');
  if(!sameUnsentTail(p,x))return rejectUnsent(p,x,'tail-changed','История изменилась после подготовки команды. Ничего не отправлено.');
  if(!live||live!==e)return deferUnsent(p,x,stage==='fill'?'editor-before-fill':'editor-remounted','Ждём восстановления редактора.');
  if(stage!=='fill'&&!draftMatches(live,p.text))return deferUnsent(p,x,'editor-write','Редактор сбросил текст. Ждём восстановления рабочего черновика.');
  if(stage==='click'&&(!canSend(button,e)||sendButton(e)!==button))return deferUnsent(p,x,'button','Ждём однозначной кнопки отправки.');
  if(stage==='click'&&document.activeElement?.matches?.('input, textarea, [contenteditable="true"]')&&!e.contains(document.activeElement))return deferUnsent(p,x,'editor-focus','Фокус в другом поле. Ждём восстановления редактора.');
  return 'ready';
}
function setPhase(p,reason){s.phase=p;s.reason=reason;diagnostic('phase');lastPulse=-Infinity;persist();render();}
function complete(x,requireEditor=true){if(x.stop||(requireEditor&&!x.composer)||!x.after||!x.answer){stableKey='';return false;}const key=tailSignature(x);if(key!==stableKey){stableKey=key;stableSince=Date.now();return false;}return Date.now()-stableSince>=Math.max(5000,(s.delay||8)*1000);}
async function write(e,txt){e.focus();if(document.activeElement!==e&&!e.contains(document.activeElement))return false;if(e instanceof HTMLTextAreaElement||e instanceof HTMLInputElement){const proto=e instanceof HTMLTextAreaElement?HTMLTextAreaElement.prototype:HTMLInputElement.prototype;Object.getOwnPropertyDescriptor(proto,'value').set.call(e,txt);e.dispatchEvent(new Event('input',{bubbles:true}));}else {const sel=document.getSelection();if(!sel||!sel.anchorNode||!e.contains(sel.anchorNode)){const range=document.createRange();range.selectNodeContents(e);range.collapse(false);sel?.removeAllRanges();sel?.addRange(range);}if(!sel||!e.contains(sel.anchorNode)||!e.contains(sel.focusNode))return false;document.execCommand('insertText',false,txt);}return draftMatches(e,txt);}
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function send(txt,kind){
  if(!running())return;if(kind==='resume'&&C.transferCommand(s,safeRoute())!==txt)return halt('Команда переноса не соответствует исходному чату.');if(kind==='work'&&!s.independentRun&&(!safeRoute()?.chat||policyScope!==safeRoute().canonical||s.preferencesScope!==safeRoute().canonical||policyLoading||policyError)){s.reason='Ожидаем настройки именно текущего чата.';render();return;}if(s.independentRun&&(kind!=='work'||txt!==s.independentRun.prompt||s.independentRun.completed||C.route(location.href)?.canonical!==s.independentRun.route))return halt('Команда не входит в независимую очередь. Повтор запрещён.');if(!safeRoute())return halt('Отправка отменена: чат изменился.');if(stopButton()){s.reason='Идёт генерация; отправка отложена.';render();return;}
  if(safetyGate(uiAlerts(),snap()))return;
  const terminalBeforeSend=snap();if(kind==='work'&&!tailAvailable(safeRoute(),terminalBeforeSend))return;if(completedTerminal(terminalBeforeSend))return projectGate(terminalBeforeSend.answer);
  if(C.limit(uiAlerts())){s.reason='Достигнут лимит ChatGPT. Цикл ждёт снятия лимита; команда не отправлена.';render();return;}
  const net=networkSignal();if(net){networkHold(net,snap());return;}
  if(C.contextNotice(uiAlerts()))return kind==='resume'?halt('Новый чат недоступен: ошибка длины контекста.'):await rollover('Контекст исчерпан перед отправкой.');
  const e=composer();const problem=editorProblem(e,txt);if(problem&&e)return halt(problem);
  const x=snap();if(s.retryDraft?.kind&&(!sameUnsentTail(s.retryDraft,x)||s.retryDraft.kind!==kind||s.retryDraft.text!==txt||s.retryDraft.route!==location.pathname))return halt('История или команда изменилась после подготовки черновика. Отправка отменена.');clearStall();beforeUserNode=x.userNode;confirmedUserNode=null;transferUserNode=null;const runEpoch=epoch;const pending={kind,route:location.pathname,users:x.users,assist:x.assist,userId:x.userId,answerId:x.answerId,tailUser:C.fingerprint(x.user),tailAnswer:C.fingerprint(x.answer),roundAtSend:s.round||0,rollAtSend:kind==='resume'?0:verifiedRollCount(safeRoute(),x),...(kind==='resume'?{originChat:s.oldChat}:{}),text:txt,at:Date.now(),firstAt:s.retryDraft?.firstAt??Date.now(),confirmed:false};
  s.pending=pending;
  setPhase('sending','Проверяем отправку команды.');
  if(!await saveQueue||epoch!==runEpoch||s.phase!=='sending')return;
  const beforeFill=preflight(pending,e,snap(),uiAlerts(),'fill');
  if(beforeFill!=='ready')return await beforeFill;
  if(!ownDraft(e,txt)){
    let written=false;
    writingDraft=true;
    try{written=await write(e,txt);}finally{writingDraft=false;}
    if(s.phase!=='sending'||epoch!==runEpoch)return;
    if(!written){
      const live=composer(),focus=document.activeElement;
      if(live&&focus&&focus!==document.body&&focus!==document.documentElement&&focus!==live&&!live.contains(focus))return deferUnsent(pending,snap(),'editor-focus','Фокус перешёл в другое поле.');
      if(!live||!hasDraft(live)&&!hasAttachments(live))return deferUnsent(pending,snap(),'editor-write','Поле ввода ещё не готово.');
      return rejectUnsent(pending,snap(),'editor-write','Не удалось точно заполнить поле ввода. Черновик сохранён.');
    }
  }
  pending.draftWritten=true;
  approvedDraft=null;
  let b;
  for(let i=0;i<60;i++){
    if(s.phase!=='sending'||epoch!==runEpoch)return;
    const alerts=uiAlerts();
    if(C.safetyNotice(alerts)||C.limit(alerts)||C.contextNotice(alerts)||C.interruption(alerts)||networkSignal(alerts)||!safeRoute()||location.pathname!==pending.route||stopButton()||blockingDialog()||composer()!==e||hasAttachments(e)||!draftMatches(e,txt))break;
    b=sendButton(e);
    if(canSend(b,e))break;
    await sleep(250);
  }
  if(s.phase!=='sending'||epoch!==runEpoch)return;
  if(safetyGate(uiAlerts(),snap()))return;
  if(C.contextNotice(uiAlerts())&&!C.limit(uiAlerts()))return kind==='resume'?halt('Ошибка длины в новом чате.'):await rollover('Контекст исчерпан при отправке.');
  if(C.limit(uiAlerts()))return halt('Лимит ChatGPT. Команда не отправлена.');
  if(networkSignal())return deferBeforeClick(pending,e,networkSignal());
  if(location.pathname!==pending.route||!safeRoute()||stopButton()||C.interruption(uiAlerts()))return halt('Чат изменился. Команда не отправлена.');
  if(blockingDialog())return deferEditor(pending,composer(),'Открыто диалоговое окно.');
  const liveEditor=composer();if(liveEditor!==e)return deferEditor(pending,liveEditor,'Редактор перестроен до нажатия.');if(hasAttachments(e))return halt('Появилось вложение. Команда не отправлена.');
  if(!canSend(b,e)){event(sendDiagnostic(e));const control=sendControl(e);const why='Кнопка отправки временно недоступна.';if((control.button&&isSendControl(control.button,e))||['кнопка отправки не найдена в редакторе','несколько кнопок отправки'].includes(control.why))return deferEditor(pending,e,why);return halt('Отправка не выполнена: '+(control.why||'кнопка отключена или ещё не готова')+'. Текст оставлен в поле ввода.');}
  if(C.normalize(editorText(e))!==C.normalize(txt))return halt('Поле ввода не прошло проверку.');
  // Persist before the single click; no retries on ambiguous delivery.
  pending.clicked=true;pending.sentAt=Date.now();delete s.retryDraft;if(!await persist()||s.phase!=='sending'||epoch!==runEpoch)return;
  const finalSnap=snap();const finalAlert=uiAlerts();const finalNet=networkSignal(finalAlert);
  if(safetyEvidence(finalAlert,finalSnap)){pending.clicked=false;return safetyGate(finalAlert,finalSnap);}
  if(completedTerminal(finalSnap)){pending.clicked=false;return projectGate(finalSnap.answer);}
  if(!C.limit(finalAlert)&&finalNet){pending.clicked=false;return deferBeforeClick(pending,e,finalNet);}
  if(C.contextNotice(finalAlert)&&!C.limit(finalAlert)){pending.clicked=false;return kind==='resume'?halt('Ошибка длины в новом чате.'):await rollover('Контекст исчерпан перед нажатием.');}
  if(blockingDialog()){pending.clicked=false;return deferEditor(pending,e,'Открыто диалоговое окно.');}
  if(hasSelectedPlugin(composer())){pending.clicked=false;return halt('Перед нажатием выбран плагин. Ничего не отправлено.');}
  const sameContext=safeRoute()&&location.pathname===pending.route&&!C.limit(finalAlert)&&!C.interruption(finalAlert)&&sameUnsentTail(pending,finalSnap);
  if(sameContext&&composer()!==e){pending.clicked=false;return deferEditor(pending,composer(),'Редактор заменён во время сохранения перед нажатием.');}
  const stableEditor=sameContext&&composer()===e&&!hasAttachments(e)&&C.normalize(editorText(e))===C.normalize(txt);
  if(!stableEditor){pending.clicked=false;
    const live=composer();
    const safeDraft=(!live||(!hasAttachments(live)&&(!hasDraft(live)||C.normalize(editorText(live))===C.normalize(txt))));
    const safeUi=safeRoute()&&location.pathname===pending.route&&!C.limit(finalAlert)&&!C.interruption(finalAlert)&&!finalSnap.stop&&safeDraft;
    if(safeUi&&sameContext)return deferEditor(pending,live,'Поле ввода временно очистилось перед нажатием.');
    if(safeUi&&kind==='work'&&!s.independentRun&&!s.contextRun?.enabled&&(pending.users||pending.assist)&&!finalSnap.users&&!finalSnap.assist){
      const hold={...unsentCheckpoint(pending),project:s.project,chat:s.chat,phase:'active',holdAt:Date.now()};
      diagnostic('preflight-retry',finalSnap,'history-not-loaded');return halt('История временно исчезла до нажатия. Сохраняем неотправленную команду до восстановления того же запроса.',false,false,hold);
    }
    diagnostic('preflight-retry',finalSnap,!safeRoute()?'route-changed':!safeDraft?'editor':!sameContext?'evidence-changed':'other');
    return halt('Обстановка изменилась перед отправкой. Ничего не отправлено.');
  }
  if(!canSend(b,e)||sendButton(e)!==b){pending.clicked=false;return deferEditor(pending,e,'Элемент отправки изменился перед нажатием.');}
  pending.at=Date.now();pending.sentAt=pending.at;b.click();
  if(kind==='resume'){
    const r=C.route(location.href),z=snap();
    // Capture an immediately observable new turn while still in the trusted
    // send call. An unrelated later URL alone cannot establish identity.
    if(z.userNode&&z.userNode!==beforeUserNode&&C.normalize(z.user)===C.normalize(pending.text)&&!x.users&&z.users===1){
      transferUserNode=z.userNode;
      if(r?.chat&&r.chat!==pending.originChat&&(r.project===s.project||r.standalone||C.transferRouteWait(s,location.href)))pending.observedChat=r.chat;
    }
  }
  diagnostic('work-click');lastPulse=-Infinity;s.reason='Команда отправлена. Ждём появления сообщения в истории.';event('Команда отправлена ('+kind+'), ждём подтверждение.');
}
// Navigation may be ignored by the SPA or delayed by a storage write. Check
// the same source, settings, and reason immediately before every retry.
function validRollOrigin(origin,r,x,alert){
 const p=origin?.proof;if(!p||p.route!==r.canonical||policyScope!==p.route||s.preferencesScope!==p.route||policyLoading||policyError||s.turns!==p.turns||JSON.stringify(currentPolicy())!==p.policy||JSON.stringify(preferences(r))!==p.preferences||!C.rolloverProof(p)||origin.tail!==stallSignature(r,x)||networkSignal(alert)||blockingDialog()||C.interruption(alert)||C.limit(alert))return false;
 if(p.trigger==='context-limit')return C.contextNotice(alert)&&!x.stop;
 if(p.trigger==='stall')return currentPolicy().transfer&&Number.isFinite(origin.stallSince)&&Date.now()-origin.stallSince>=currentPolicy().transferMinutes*MINUTE&&!C.contextNotice(alert);
 return !x.stop&&x.after&&!!x.answer&&!C.contextNotice(alert);
}
function cancelRollOrigin(origin,x){s=origin.prior;approvedDraft=null;clearStall();stableKey='';diagnostic('rollover-rejected',x,'retry-proof');event('Причина переноса исчезла или исходный чат изменился. Новый переход отменён.');}
async function rollover(reason,stalledTransfer=false){
  if(s.retryDraft)return halt('Перенос отменён: есть подготовленная, но не отправленная команда.');
  if(s.independentRun)return halt('Перенос отдельной независимой задачи запрещён.');
  const terminalBeforeRoll=snap();if(safetyGate(uiAlerts(),terminalBeforeRoll))return;
  if(completedTerminal(terminalBeforeRoll))return projectGate(terminalBeforeRoll.answer);
  const r=safeRoute();if(r?.chat&&(policyScope!==r.canonical||s.preferencesScope!==r.canonical||policyLoading||policyError)){s.reason='Проверяем настройки именно исходного чата; перенос отложен.';render();return;}if(r?.standalone)return halt('Обычный чат: автоматический перенос недоступен. Создай проект для безопасного переноса.');if(!r?.chat||s.phase==='rollover'||(s.pending?.kind==='resume'&&!(stalledTransfer&&s.pending.confirmed)))return halt('Не удалось подтвердить исходный проект/чат.');
  if(stopButton()&&!stalledTransfer)return; // only the explicit stall policy may leave an active answer
  if(stalledTransfer&&(!running()||!stallWatch||C.limit(uiAlerts())||networkSignal()||blockingDialog()||C.interruption(uiAlerts())||C.contextNotice(uiAlerts())))return;
  const e=composer();if(editorCandidates().length>1||hasAttachments(e))return halt(hasSelectedPlugin(e)?'В поле ввода выбран плагин. Перенос отменён.':'Неоднозначное поле ввода или вложение. Перенос отменён.');if(e&&hasDraft(e)&&!ownDraft(e,promptFor(s.project).work)&&(!s.pending||C.normalize(editorText(e))!==C.normalize(s.pending.text)))return halt('В поле ввода есть пользовательский черновик. Перенос отменён.');
  if(s.rolls&&!(s.progressSinceRoll>0))return halt('Повторная ошибка без завершённого ответа в новом чате. Перенос остановлен.');
  // Preserve the latest completed, scoped progress candidate; never copy arbitrary transcript text.
  const x=snap(),cfg=currentPolicy(),trigger=stalledTransfer?'stall':C.contextNotice(uiAlerts())?'context-limit':s.manual?'manual':'threshold';
  if(stalledTransfer&&(!cfg.transfer||!stallWatch||stallWatch.sig!==stallSignature(r,x)||Date.now()-stallWatch.since<cfg.transferMinutes*MINUTE||(Number.isFinite(s.pending?.sentAt)&&Date.now()-s.pending.sentAt<cfg.transferMinutes*MINUTE))){diagnostic('rollover-rejected',x,'stall');return;}
  if(trigger==='threshold'&&(s.countTransfer===false||!C.shouldRoll({round:verifiedRollCount(r,x),turns:s.turns})||x.stop||!x.after||!x.answer)){diagnostic('rollover-rejected',x,'threshold');return;}
  const proof={route:r.canonical,trigger,turns:s.turns,count:verifiedRollCount(r,x),countTransfer:s.countTransfer!==false,policy:JSON.stringify(cfg),preferences:JSON.stringify(preferences(r))};const prior=JSON.parse(JSON.stringify(s)),priorStall=stallWatch?{...stallWatch}:null,priorApproved=approvedDraft,priorEditor=e,priorDraft=e?editorText(e):'',rollEpoch=epoch;diagnostic('rollover-intent',x,trigger);if(!stalledTransfer)s.checkpoint={url:r.canonical,answerId:x.answerId,users:x.users,assist:x.assist,status:C.answerStatus(x.answer),at:Date.now()};else {s.stallFrom=r.canonical;clearStall();}
  saveHistory(r);
  s.lastTransfer={project:r.project,from:r.canonical,target:null,trigger,reason:trigger==='threshold'?proof.count+'/'+proof.turns+' подтверждённых ответов':trigger==='stall'?cfg.transferMinutes+' мин без изменений':trigger==='manual'?'ручной запрос':'подтверждённое исчерпание контекста',at:Date.now()};s.preferenceTransfer={project:r.project,from:r.canonical,target:null,value:currentPolicy(),preferences:preferences(r),command:promptFor(r.project).resume,commandMode:s.contextRun?.enabled?'managed':'exact',trigger,verified:verifiedRollCount(r,x)};
  approvedDraft=null;s.oldChat=r.chat;s.rollStarted=Date.now();s.rolls=(s.rolls||0)+1;s.round=0;delete s.counter;delete s.rollEvidence;s.progressSinceRoll=0;s.missing=0;delete s.pending;delete s.payload;delete s.transferRouteWait;s.manual=false;delete s.newClicked;delete s.rollPage;emptySince=null;
  setPhase('rollover','Переходим на страницу того же проекта.');event(reason);
  // Navigate only to the project root derived from the verified conversation.
  const target=r.root;s.rollTarget=target;s.rollNavAt=Date.now();s.rollNavAttempts=1;s.rollOrigin={proof,tail:stallSignature(r,x),stallSince:priorStall?.since??null,prior:{...prior,rollOrigin:undefined}};if(await persist()&&s.phase==='rollover'&&C.route(location.href)?.canonical===r.canonical){const live=snap(),alerts=uiAlerts();if(safetyGate(alerts,live))return;if(C.limit(alerts))return halt('Лимит ChatGPT. Перенос отменён.');
    const ed=composer();const sameTail=stallSignature(r,live)===stallSignature(r,x);const safeEditor=editorCandidates().length<=1&&!hasAttachments(ed)&&(!ed||!hasDraft(ed)||(ed===priorEditor&&editorText(ed)===priorDraft));
    const exactSettings=policyScope===proof.route&&s.preferencesScope===proof.route&&s.turns===proof.turns&&JSON.stringify(currentPolicy())===proof.policy&&JSON.stringify(preferences(r))===proof.preferences;const valid=epoch===rollEpoch&&exactSettings&&C.rolloverProof(proof)&&sameTail&&safeEditor&&!networkSignal(alerts)&&!blockingDialog()&&!C.interruption(alerts)&&(trigger==='context-limit'?C.contextNotice(alerts)&&!live.stop:trigger==='stall'?!!priorStall&&cfg.transfer&&Date.now()-priorStall.since>=cfg.transferMinutes*MINUTE&&!C.contextNotice(alerts):!live.stop&&live.after&&!!live.answer&&!C.contextNotice(alerts));
    if(!valid){if(epoch!==rollEpoch)return;s=prior;approvedDraft=priorApproved;stallWatch=null;delete s.stallClock;stableKey='';diagnostic('rollover-rejected',live,'revalidate');event('Перед переходом состояние изменилось. Перенос отменён; проверяем текущий чат.');return;}location.assign(target);}else if(s.phase==='rollover')halt('Маршрут изменился перед переносом.');
}
// Only recover a project landing page before any click to submit a command.
// A generic "New chat" button is not proof of project membership. Never click it.
function projectPageProtected(){
  if(s.pending||s.retryDraft||approvedDraft||stopButton()||blockingDialog())return true;
  const selectors='#prompt-textarea,[data-testid="prompt-textarea"],[data-testid="prompt-textarea"] [contenteditable="true"],[contenteditable="true"].ProseMirror,form [contenteditable="true"][role="textbox"],[data-type="unified-composer"] [contenteditable="true"],form textarea[name="prompt"]';
  const candidates=[...document.querySelectorAll(selectors)].filter(e=>!actualClosest(e,'[data-message-author-role],[data-dil-response],[data-turn],[data-search-result-target],aside,nav'));
  if(candidates.some(e=>hasDraft(e)||hasAttachments(e)))return true;
  // Attachment previews can remain mounted even if the editor is missing or hidden.
  return !!document.querySelector('[data-type="unified-composer"] [data-testid="attachment-preview"],[data-type="unified-composer"] [data-testid="file-preview"],[data-type="unified-composer"] [data-testid="attachment-chip"],[data-testid="composer"] [data-testid="attachment-preview"],[data-testid="composer"] [data-testid="file-preview"]');
}
function projectPagePause(reason){s.terminalStop={route:location.pathname,status:'PROJECT_LOAD'};halt(reason);}
async function recoverProjectPage(r){
  if(r.chat||r.project!==s.project||r.canonical!==r.root)return;
  const now=Date.now();
  if(!s.rollPage||s.rollPage.route!==r.canonical){s.rollPage={route:r.canonical,attempts:0,nextAt:now+30000};s.reason='Страница проекта без редактора. Ожидаем загрузку до 30 секунд.';event(s.reason);}
  const rec=s.rollPage;
  if(projectPageProtected()||editorCandidates().length>0){
    if(now>=rec.nextAt)projectPagePause('Редактор проекта недоступен или есть черновик/вложение. Перезагрузка запрещена, ничего не отправлено. Открой рабочий чат.');
    return;
  }
  if(now<rec.nextAt)return;
  if(!currentPolicy().refresh)return projectPagePause('Страница проекта не загрузилась; автоматическое обновление выключено. Открой рабочий чат.');
  if(rec.attempts>=3)return projectPagePause('Страница проекта не загрузилась после трёх обновлений. Команда не отправлена. Открой рабочий чат.');
  const runEpoch=epoch;rec.attempts++;rec.nextAt=now+30000;emptySince=null;
  s.reason='Страница проекта не загрузилась. Обновление '+rec.attempts+'/3; команда ещё не отправлена.';
  event(s.reason);
  if(!await saveQueue||epoch!==runEpoch||!running()||s.phase!=='rollover')return;
  const current=safeRoute();if(!current||current.canonical!==r.canonical||current.chat||composer()||projectPageProtected()||editorCandidates().length)return;
  const alert=uiAlerts(),x=snap();if(safetyGate(alert,x))return;
  if(C.limit(alert))return halt('Лимит ChatGPT. Восстановление проекта отменено.');
  if(networkSignal(alert)||C.interruption(alert)||C.contextNotice(alert)||x.users||x.assist||x.stop)return;
  // The checkpoint (including retry count) was persisted before navigating.
  // Reopening this same canonical project address reloads the landing page.
  if(location.href===r.root)location.reload();else location.assign(r.root);
}
// A pulse proves only that the content script is executing, not that the server is alive.
function pulse(){
  const now=Date.now();if(now-lastPulse<15000)return;lastPulse=now;
  if(!running())return;
  try{
    const r=safeRoute();if(!r)return;
    const x=snap(),e=composer(),alert=uiAlerts();diagnostic('pulse',{...x,contextNotice:C.contextNotice(alert),...nativeLimitTrace});
    const rawNet=networkSignal(alert)||(s.network?.kind==='verify'?'verify':'');const net=rawNet==='stream'?'error':rawNet;
    const signature=C.fingerprint(JSON.stringify([location.pathname,x.users,x.assist,x.userId,x.answerId,C.fingerprint(x.answer),x.stop,x.after,x.composer,net]));
    const sameStall=!!stallWatch&&stallWatch.sig===stallSignature(r,x)&&now-stallWatch.seen<=120000&&now>=stallWatch.seen;
    const safe=!!e&&!(x.after&&!x.stop&&C.stopStatus(x.answer))&&!blockingDialog()&&!hasDraft(e)&&!hasAttachments(e)&&!C.limit(alert)&&!safetyEvidence(alert,x)&&(!C.interruption(alert)||!!net)&&!C.contextNotice(alert)&&!saveFailed&&!lockBusy&&!historyScan&&!historyRestoring;
    runtimeMessage({type:'watch-pulse',pulse:{route:r.canonical,signature,busy:x.stop,safe,phase:s.phase,net,reason:String(s.reason||'').slice(0,350),allowBusy:currentPolicy().refresh,awaiting:sameStall,stallElapsed:sameStall?Math.max(0,now-stallWatch.since):0}}).catch(()=>{});
  }catch{/* the background notices missing pulses */}
}
// A delayed editor or changing reply is not proof that a delivered request
// failed. Retain the delivery checkpoint and keep checking the same turn.
var completionWait=null,deliveryWait=null;
function confirmedOrdinaryWork(){const p=s.pending;return s.phase==='waiting'&&p?.kind==='work'&&p.confirmed===true&&p.clicked===true&&!s.independentRun&&!s.contextRun?.enabled&&!s.uncertain;}
function confirmedPendingDelivery(){const p=s.pending;return ['waiting','handoff'].includes(s.phase)&&p?.confirmed===true&&p?.clicked===true&&!s.uncertain;}
function replyHold(reason,x){
 if(!s.replyHold){s.replyHold={route:location.pathname,at:Date.now(),reason};clearStall();diagnostic('reply-identity-wait',x,reason);event('Подтверждённый запрос сохранён. '+(reason==='editor'?'Ждём редактор.':'Ждём достоверное завершение ответа.')+' Новая команда не отправляется.');}
}
function completionLiveness(r,x){
  if(!['active','waiting','handoff'].includes(s.phase)||!r.chat||x.stop){completionWait=null;return false;}
  const now=Date.now();
  const key=r.canonical+'|'+(s.pending?.sentAt??s.pending?.at??s.started??0);
  if(!completionWait||completionWait.key!==key||now<completionWait.seen||now-completionWait.seen>120000)completionWait={key,since:null,seen:now,editorSince:null,notice:''};
  completionWait.seen=now;
  if(!x.composer){
    if(completionWait.editorSince===null)completionWait.editorSince=now;
    if(now-completionWait.editorSince>=120000){if(confirmedOrdinaryWork()){replyHold('editor',x);return true;}if(!editorWaitNotified){editorWaitNotified=true;s.reason='Редактор не восстановился за 2 минуты. Цикл сохранён и ждёт; команда не отправляется.';event(s.reason);}return true;}
  }else{completionWait.editorSince=null;editorWaitNotified=false;}
  if(x.after&&x.answer&&completionWait.since===null)completionWait.since=now;
  if(completionWait.since!==null&&now-completionWait.since>=180000){if(confirmedPendingDelivery()){replyHold('answer',x);return false;}s.terminalStop={route:location.pathname,status:'UI_UNSTABLE'};halt('Завершение ответа не удалось подтвердить за 3 минуты. Требуется внимание; команда не отправлена.');return true;}
  return false;
}
// A visible stop button alone never proves that the last click reached the server.
// A continuous ambiguous delivery must eventually alert, without clicking again.
function deliveryLiveness(p){
  const now=Date.now();
  if(!deliveryWait||deliveryWait.pending!==p||now<deliveryWait.seen||now-deliveryWait.seen>120000)deliveryWait={pending:p,since:now,seen:now};
  deliveryWait.seen=now;
  if(now-deliveryWait.since<360000)return false;
  s.terminalStop={route:location.pathname,status:'DELIVERY_UNKNOWN'};
  halt('Доставка запроса не подтверждена за 6 минут. Нужна проверка; автоматический повтор запрещён.');return true;
}
// A prolonged technical hold is not a request retry. Only a checkpoint made
// before the click can resume, on the same route and same transcript. No
// recovery from safety, account limits, manual stops, or uncertain delivery.
async function tryResumeUnsent(){
 const h=s.technicalHold;if(!h||s.phase!=='paused'||!s.armed||s.uncertain||s.independentRun||s.contextRun?.enabled||lockBusy||inflight||saveFailed)return false;
 const r=C.route(location.href);if(!r||r.project!==h.project||location.pathname!==h.route||s.chat!==h.chat||(h.kind==='work'?r.chat!==s.chat:h.kind!=='resume'||!!r.chat)){halt('Адрес изменился во время технического ожидания. Команда не отправлена.');return true;}
 const x=snap(),a=uiAlerts();if(safetyGate(a,x))return true;if(C.limit(a)||C.contextNotice(a)||completedTerminal(x)){halt('Во время технического ожидания появилось ограничение или терминальный ответ. Команда не отправлена.');return true;}
 if(contextCfg.enabled||contextCfg.blocked||contextDirty||contextError){halt('Настройки задания изменились во время ожидания. Команда не отправлена.');return true;}
 if(h.kind==='work'&&(policyLoading||policyError||policyScope!==r.canonical||s.preferencesScope!==r.canonical))return false;
 const expected=h.kind==='resume'?C.transferCommand(s,r):promptFor(r.project).work;if(expected!==h.text){halt('Настройки команды изменились во время ожидания. Команда не отправлена.');return true;}
 if(x.stop||missingUnsentTail(h,x))return false;
 if(!sameUnsentTail(h,x)){halt('История изменилась во время технического ожидания. Команда не отправлена.');return true;}
 const e=composer();if(!e||blockingDialog()||networkSignal(a)||C.interruption(a))return false;
 if(hasSelectedPlugin(e)||hasAttachments(e)||hasDraft(e)&&(!h.draftWritten||!draftMatches(e,h.text))){halt('Черновик или вложение изменились во время ожидания. Команда не отправлена.');return true;}
 const b=sendButton(e);if(!b||hasDraft(e)&&!canSend(b,e))return false;
 const runEpoch=epoch;lockBusy=true;let held=false;try{held=await lease(r.project);}finally{lockBusy=false;}if(!held)return false;
 const z=snap(),alerts=uiAlerts(),ed=composer();if(epoch!==runEpoch||!s.armed||s.technicalHold!==h||C.route(location.href)?.canonical!==r.canonical||ed!==e||!sameUnsentTail(h,z)||blockingDialog()||networkSignal(alerts)||C.limit(alerts)||C.contextNotice(alerts)||C.interruption(alerts)||safetyEvidence(alerts,z)||completedTerminal(z)||hasSelectedPlugin(ed)||hasAttachments(ed)||hasDraft(ed)&&(!h.draftWritten||!draftMatches(ed,h.text))||sendButton(ed)!==b||hasDraft(ed)&&!canSend(b,ed)){release();return false;}
 const checkpoint={route:h.route,text:h.text,kind:h.kind,users:h.users,assist:h.assist,userId:h.userId,answerId:h.answerId,tailUser:h.tailUser,tailAnswer:h.tailAnswer,firstAt:Date.now(),draftWritten:h.draftWritten===true};
 delete s.technicalHold;delete s.terminalStop;approvedDraft=checkpoint;s.retryDraft={...checkpoint};delete s.retryAt;s.preflightAttempts=0;emptySince=null;completionWait=null;stableKey='';
 if(h.kind==='resume')s.rollStarted=Date.now();
 setPhase(h.kind==='resume'?'rollover':'active','Интерфейс восстановился. Проверяем сохранённую неотправленную команду.');event(s.reason);return true;
}
async function adoptWorkAlias(hold,p,x){
 const r=C.route(location.href),origin=C.route(hold.target),runEpoch=epoch;
 if(!r?.chat||!origin?.chat||!C.stableProjectId(r.project)||C.stableProjectId(r.project)!==C.stableProjectId(origin.project)||r.chat!==origin.chat||s.preferencesScope!==origin.canonical||s.recoveryScope!==origin.canonical||s.uncertain||s.retryDraft||s.safetyBlocked&&C.route(s.safetyBlocked)?.chat===r.chat)return false;
 const bundle={value:currentPolicy(),preferences:preferences(origin)};
 const still=()=>epoch===runEpoch&&running()&&C.route(location.href)?.canonical===r.canonical&&C.workRouteWait(s,location.href)?.target===hold.target&&s.pending===p;
 const safeTail=()=>{const z=snap(),a=uiAlerts(),ed=composer();return !!(ed&&!hasDraft(ed)&&!hasAttachments(ed)&&!z.stop&&z.after&&z.answer&&z.answerId===x.answerId&&C.normalize(z.answer)===C.normalize(x.answer)&&C.normalize(z.user)===C.normalize(p.text)&&(!p.confirmedUserId||!z.userId||z.userId===p.confirmedUserId)&&!blockingDialog()&&!networkSignal(a)&&!C.limit(a)&&!C.contextNotice(a)&&!C.interruption(a)&&!safetyEvidence(a,z)&&!completedTerminal(z));};
 await loadContext(true);if(!still()||!safeTail()||contextError||contextCfg.enabled||contextCfg.blocked)return false;
 let stored;try{stored=await runtimeMessage({type:'recovery-save',route:r.canonical,value:bundle.value,preferences:bundle.preferences});}catch{}if(!stored?.ok||!still()||!safeTail())return false;
 // Same immutable project and same conversation, with exact prior command and
 // validated reply. Migrate local route keys, not task identity or counters.
 s.project=r.project;applyPreferenceBundle(r,bundle);s.preferencesScope=r.canonical;s.recoveryScope=r.canonical;policyScope=r.canonical;
 p.route=location.pathname;p.at=Date.now();if(s.checkpoint?.url===origin.canonical)s.checkpoint.url=r.canonical;if(s.attentionRoute===origin.canonical)s.attentionRoute=r.canonical;
 if(s.preferenceTransfer?.target===origin.canonical)delete s.preferenceTransfer;
 delete s.routeHold;delete s.historyRevision;clearStall();stableKey='';pinTail(r,snap());prepareHistory(r);s.historyIncomplete=true;
 $('roll').value=String(s.turns);syncPromptFields(true);diagnostic('route-restored',snap(),'stable-project-alias');event('Тот же проект и чат подтверждены по постоянным ID. Настройки и запрос сохранены, цикл продолжается.');
 return !!await saveQueue;
}
async function holdWorkRoute(hold,manual=false){
 const now=Date.now();const x=snap(),a=uiAlerts(),ed=composer();
 if(safetyGate(a,x))return;
 if(C.limit(a))return halt('Лимит ChatGPT. Автоматическое возобновление отключено.');
 if(completedTerminal(x))return projectGate(x.answer);
 if(!s.routeHold){s.routeHold={target:hold.target,since:now,returned:false};clearStall();stableKey='';diagnostic('route-hold',x,hold.kind);s.reason=hold.kind.startsWith('loading-')?'Адрес чата временно не распознан. Запрос и настройки сохранены; ждём подтверждения исходного чата. Ничего не отправляем.':'Адрес проекта изменился, ID чата совпадает. Запрос и настройки сохранены. Отправка приостановлена до подтверждения маршрута.';event(s.reason);}
 const h=s.routeHold,p=s.pending;
 // Unknown project: only a real user click may request the previously verified URL.
 // For a verified slug alias, return once after the exact request has finished.
 if(!manual&&(hold.kind!=='project-alias'||h.returned||!currentPolicy().refresh||now-h.since<15000))return;
 if(x.stop||!ed||hasDraft(ed)||hasAttachments(ed)||blockingDialog()||networkSignal(a)||C.interruption(a)||C.contextNotice(a)||safetyEvidence(a,x)) {if(manual){s.reason='Нельзя перейти: генерация, черновик или системное уведомление. Контрольная точка сохранена.';render();}return;}
 if(!manual&&(!p?.confirmed||!x.after||!x.answer||C.normalize(x.user)!==C.normalize(p.text)||p.confirmedUserId&&x.userId&&p.confirmedUserId!==x.userId||!complete(x)))return;
 if(!manual&&hold.kind==='project-alias'){if(h.adoptAt&&now-h.adoptAt<15000)return;h.adoptAt=now;await adoptWorkAlias(hold,p,x);return;}
 const e=epoch;h.returned=true;event('Возвращаемся к подтверждённому адресу исходного чата.');if(!await saveQueue||epoch!==e||!running())return;
 const fresh=snap(),alert=uiAlerts(),editor=composer(),live=C.workRouteWait(s,location.href);
 if(live?.target!==hold.target||fresh.stop||!editor||hasDraft(editor)||hasAttachments(editor)||blockingDialog()||networkSignal(alert)||C.limit(alert)||C.interruption(alert)||C.contextNotice(alert)||safetyEvidence(alert,fresh)||completedTerminal(fresh))return;
 if(!manual&&(!fresh.after||!fresh.answer||C.normalize(fresh.user)!==C.normalize(p.text)||p.confirmedUserId&&fresh.userId&&p.confirmedUserId!==fresh.userId))return;
 location.assign(hold.target);
}
async function step(){
  if(contextLost||!availability.enabled||startBusy||saveFailed)return;
  if(Number.isFinite(s.dispatcherRetryAt)){if(Date.now()<s.dispatcherRetryAt)return;delete s.dispatcherRetryAt;}
  pulse();
  if(inflight||lockBusy)return;if(!running()){
    await loadPolicy();syncPromptFields();const scope=C.route(location.href)?.project||null;if(contextScope!==scope)await loadContext();
    // Awaited storage calls may have overlapped a start or a route change.
    if(contextLost||!availability.enabled||running()||lockBusy||inflight)return;
    if(s.startRetry){if(!s.armed){delete s.startRetry;await persist();return;}const r=C.route(location.href);if(r?.canonical!==s.startRetry.route||r.project!==s.startRetry.project){delete s.startRetry;await persist();s.reason='Автозапуск отменён: адрес чата изменился.';render();return;}startBusy=true;try{await startRunChecked(false);}finally{startBusy=false;render();if(running())void step();}return;}
    if(await tryIndependentTask())return;
    if(await tryResumeUnsent())return;
    const r=C.route(location.href),key=currentChatKey(r);prepareHistory(r);
    if(r?.chat){const x=snap();let changed=syncCounter(r.chat,x);
      if(historyManualKey===key){if(x.stop||safetyEvidence(uiAlerts(),x)||C.limit(uiAlerts())){cancelHistory();persist();render();}else historyGate(r,x);}
      else{if(historyScan||historyRestoring)cancelHistory();if(!historyChecked&&historyScroller(x)&&!s.historyIncomplete){s.historyIncomplete=true;changed=true;}saveHistory(r);}
      if(changed)persist();render();
    }return;
  }inflight=true;let stepFailed=false;
  try{
    const r=safeRoute();if(r&&s.phase==='sending'&&s.pending?.kind==='resume'&&s.pending.clicked&&!s.pending.confirmed){
      const z=snap(),p=s.pending;
      if(!p.users&&z.users===1&&z.userNode&&z.userNode!==beforeUserNode&&C.normalize(z.user)===C.normalize(p.text)){
        transferUserNode=z.userNode;
        if(r.chat&&r.chat!==p.originChat&&!p.observedChat){p.observedChat=r.chat;diagnostic('route-identity-observed',z);persist();}
      }
    }
    if(!r){
      const workWait=C.workRouteWait(s,location.href);if(workWait)return await holdWorkRoute(workWait);
      const transferWait=C.transferRouteWait(s,location.href);if(transferWait){diagnostic('route-hold',snap());return await waitTransferRoute(transferWait);}
      if(resumeRouteHold()||transferOriginHold()){
        const now=Date.now();stableKey='';
        if(s.resumeRouteSince==null){s.resumeRouteSince=now;s.reason='Рабочий чат временно не отображается. Ждём возвращения его адреса; повторная отправка запрещена.';event(s.reason);}
        if(navigator.onLine===false){s.resumeRouteSince=now;return;}if(now-s.resumeRouteSince>120000)return halt('Рабочий чат не вернулся за 2 минуты. Команда не повторялась; проверь адрес чата.');
        return;
      }
      return halt('Адрес текущего проекта изменился или не распознан.');
    }
    if(s.routeHold){delete s.routeHold;s.started=Date.now();if(s.pending)s.pending.at=Date.now();stableKey='';diagnostic('route-restored');event('Подтверждённый адрес восстановлен. Продолжаем без повторной отправки.');}
    if(r.chat&&(['waiting','active'].includes(s.phase)||s.phase==='rollover'&&r.chat===s.oldChat)&&policyScope!==r.canonical&&!policyLoading&&Date.now()>=policyRetryAt)await loadPolicy();
    if(!running()||!safeRoute())return;
    if(s.transferRouteWait&&!s.transferRouteWait.restored){diagnostic('route-restored');s.transferRouteWait.restored=true;stableKey='';event('Адрес нового чата снова подтверждён. Продолжаем без повторной отправки.');}
    if(s.resumeRouteSince!=null){delete s.resumeRouteSince;s.started=Date.now();if(s.pending)s.pending.at=Date.now();event('Адрес чата восстановлен. Продолжаем ожидание ответа.');}
    if(s.contextRun?.link){const checkEpoch=epoch;if(!await saveQueue||checkEpoch!==epoch||!running())return;let check;try{check=await runtimeMessage({type:'context-check'});}catch{}if(checkEpoch!==epoch||!running())return;if(!check?.ok)return halt(check?.error||'Не удалось подтвердить действующую попытку Studio.');}
    const alert=uiAlerts();if(C.limit(alert)){s.reason='Достигнут лимит ChatGPT. Цикл сохранён и ждёт снятия лимита; команда не повторяется.';render();return;}if(s.quotaWait){delete s.quotaWait;s.reason='Лимит снят. Продолжаем с сохранённой контрольной точки.';event(s.reason);}
    let x=snap();if(safetyGate(alert,x))return;const hadNetwork=!!s.network;const net=networkSignal(alert);if(C.contextNotice(alert)&&!net&&s.network?.kind==='verify'){delete s.network;}if(!net&&holdInterruptedTransport(x,alert)){clearStall();return;}if(networkGate(x,net)){clearStall();return;}if(hadNetwork)x=snap();
    if(blockingDialog()){clearStall();stableKey='';const now=Date.now();if(dialogSince===null)dialogSince=now;if(now-dialogSince>=120000&&!dialogWaitNotified){dialogWaitNotified=true;s.reason='Диалоговое окно открыто больше 2 минут. Цикл сохранён и продолжится после его закрытия; команда не отправляется.';event(s.reason);}else if(!dialogWaitNotified)s.reason='Открыто диалоговое окно. Ждём закрытия; ничего не отправляем.';if(s.pending)s.pending.at=now;if(s.phase==='rollover')s.rollStarted=now;render();return;}dialogSince=null;dialogWaitNotified=false;
    if(!s.retryDraft&&!C.contextNotice(alert)&&completionLiveness(r,x))return;
    if(s.retryDraft?.kind){
      const retry=s.retryDraft,ed=composer();
      if(Number.isFinite(retry.firstAt)&&Date.now()-retry.firstAt>=180000&&(!Number.isFinite(retry.waitNoticeAt)||Date.now()-retry.waitNoticeAt>=180000)){retry.waitNoticeAt=Date.now();s.reason='Интерфейс ещё не восстановился. Цикл и точный неотправленный черновик сохранены; проверка продолжается. Ничего не отправлено.';event(s.reason);persist();render();}
      if(retry.route!==location.pathname)return halt('Адрес изменился после подготовки черновика. Ничего не отправлено.');
      if(ed&&(hasAttachments(ed)||hasDraft(ed)&&(!retry.draftWritten||!draftMatches(ed,retry.text))))return halt('Черновик изменён после подготовки. Ничего не отправлено.');
      if(!ed||x.stop||missingUnsentTail(retry,x)){s.reason='Ожидаем восстановления редактора и истории. Подготовленная команда не отправлена.';render();return;}
      if(!sameUnsentTail(retry,x))return halt('История изменилась после подготовки черновика. Ничего не отправлено.');
    }
    if(s.phase==='active'&&!tailAvailable(r,x)&&!C.contextNotice(alert)){if(x.unrecognizedUsers&&x.answer&&projectGate(x.answer))return;stableKey='';if(tailMissingSince===null)tailMissingSince=Date.now();s.reason=Date.now()-tailMissingSince>=60000?'Последнее сообщение всё ещё не подтверждено. Цикл сохранён и ждёт; прокрутка и отправка отключены.':'Последний запрос временно не виден. Ждём возвращения последнего сообщения; прокрутка отключена.';render();return;}tailMissingSince=null;
    if(s.phase==='active'&&!historyScan&&!historyRestoring&&x.after&&!x.stop&&x.answer&&C.stopStatus(x.answer)){
      const mark=s.terminalOverride,override=mark?.route===location.pathname&&mark.hash===C.fingerprint(x.answer);
      if(!override){if(!complete(x,false)){s.reason='Проверяем сообщение об остановке. Новые команды не отправляем.';render();return;}syncCounter(r.chat,x);if(projectGate(x.answer))return;}
    }
    // The old length banner remains visible until navigation commits. It is not
    // a second context error and must not cancel an already requested transition.
    if(s.independentRun&&C.contextNotice(alert))return halt('Контекст независимой задачи исчерпан. Перенос не выполняется.');
    if(C.contextNotice(alert)&&!(s.phase==='rollover'&&r.chat===s.oldChat)){
      if(historyScan||historyRestoring){cancelHistory();event('История не завершена: интерфейс подтвердил исчерпание длины чата.');}
      if(s.phase==='rollover'||s.pending?.kind==='resume')return halt('Ошибка длины контекста в новом чате. Повторный перенос запрещён.');
      if(stopButton())return;
      const current=snap();const pending=s.pending;
      if(pending&&current.users&&((pending.confirmedUserId&&current.userId)?current.userId!==pending.confirmedUserId:(pending.userId&&current.userId?current.userId!==pending.userId&&C.normalize(current.user)!==C.normalize(pending.text):current.users>pending.users&&C.normalize(current.user)!==C.normalize(pending.text))))return halt('Обнаружено чужое сообщение. Перенос отменён.');
      if(pending?.confirmed&&current.after&&current.answer&&(!pending.answerId||current.answerId!==pending.answerId)&&C.normalize(current.user)===C.normalize(pending.text)&&C.stopStatus(current.answer)){if(!complete(current))return;syncCounter(r.chat,current,(pending.roundAtSend??s.round??0)+1);if(projectGate(current.answer))return;}
      return await rollover('Интерфейс сообщил об исчерпании контекста.');
    }
    if(completionWait?.notice)clearStall();
    const stallExpired=!s.replyHold&&!completionWait?.notice&&stalled(r,x,alert);if(s.replyHold)clearStall();paintStall();
    if(stallExpired&&s.independentRun)return halt('Независимая задача зависла. Повтор и перенос запрещены.');
    if(stallExpired)return await rollover(currentPolicy().transferMinutes+' мин без изменения ответа. Открываем новый чат того же проекта; незавершённый ответ не считается готовым.',true);
    if(x.stop){if(s.phase==='active')s.started=Date.now();if(s.pending)s.pending.at=Date.now();}
    if(s.retryAt!=null){if(Date.now()<s.retryAt)return;delete s.retryAt;if(s.phase==='rollover')s.rollStarted=Date.now();}
    if(s.phase==='rollover'){
      if(r.chat===s.oldChat){
        const origin=s.rollOrigin;
        if(origin){if(policyScope!==r.canonical||policyLoading||policyError){s.reason='Проверяем настройки исходного чата перед повтором перехода.';render();return;}if(!validRollOrigin(origin,r,x,alert)){cancelRollOrigin(origin,x);return;}}
        if(Date.now()-s.rollStarted>90000)return projectPagePause('Не удалось перейти на страницу исходного проекта. Команда не отправлена. Открой рабочий чат.');
        const target=s.rollTarget?C.route(s.rollTarget):null;const ed=composer();
        if(origin&&target&&target.project===s.project&&!target.chat&&!s.newClicked&&(s.rollNavAttempts||0)<3&&Date.now()-(s.rollNavAt??0)>=15000*(s.rollNavAttempts||1)&&ed&&!hasDraft(ed)&&!hasAttachments(ed)&&!stopButton()){
          s.rollNavAttempts=(s.rollNavAttempts||0)+1;s.rollNavAt=Date.now();event('Повторяем переход на страницу проекта. Новая команда не отправляется.');
          if(await saveQueue&&s.phase==='rollover'&&C.route(location.href)?.canonical===r.canonical&&!stopButton()&&composer()===ed&&!hasDraft(ed)&&!hasAttachments(ed)&&!networkSignal()&&!C.limit(uiAlerts())){const fresh=snap(),a=uiAlerts();if(safetyGate(a,fresh))return;if(!validRollOrigin(origin,r,fresh,a)){cancelRollOrigin(origin,fresh);return;}location.assign(target.canonical);}
        }return;
      }
      if(x.users||x.assist)return halt('Страница нового чата уже содержит сообщения. Отправка отменена.');
      if(hasSelectedPlugin(composer()))return halt('В поле ввода выбран плагин. Команда нового чата не отправлена.');
      if(!x.composer){emptySince=null;if(!r.chat)return await recoverProjectPage(r);if(Date.now()-s.rollStarted>90000)return projectPagePause('Редактор нового чата не появился. Команда не отправлена.');return;}
      if(x.stop){emptySince=null;if(Date.now()-s.rollStarted>90000)return projectPagePause('На странице нового чата неожиданно идёт генерация. Команда не отправлена.');return;}
      if(emptySince===null){emptySince=Date.now();return;}if(Date.now()-emptySince<5000)return;
      const frozen=C.transferCommand(s,r);if(!frozen)return halt('Перенос отменён: точная команда исходного чата не подтверждена.');return await send(frozen,'resume');
    }
    if(s.phase==='sending'){
      const p=s.pending;if(!p?.clicked)return;
      const matching=C.normalize(x.user)===C.normalize(p.text);
      const edNow=composer();
      // Some user bubbles have no ID and older history is virtualized. A different
      // bubble plus an empty editor and active generation is evidence of delivery,
      // even when the number of loaded messages did not increase.
      // A short response can finish between two polls. Require a different user
      // node and a new stable reply ID after it, not just an idle composer.
      const completedDelivery=!!(!x.stop&&x.after&&x.answer&&p.answerId&&x.answerId&&x.answerId!==p.answerId);
      const nodeDelivery=!!(beforeUserNode&&x.userNode&&x.userNode!==beforeUserNode&&edNow&&!hasDraft(edNow)&&!hasAttachments(edNow)&&(x.stop||completedDelivery));
      const newBubble=!!x.userNode&&(!beforeUserNode||x.userNode!==beforeUserNode);
      const clearedEditor=edNow&&!hasDraft(edNow)&&!hasAttachments(edNow);
      const newUser=p.userId&&x.userId?newBubble&&x.userId!==p.userId&&(clearedEditor||!edNow&&(x.stop||completedDelivery)):(x.users===p.users+1&&newBubble&&(clearedEditor||!edNow&&(x.stop||completedDelivery)))||nodeDelivery;
      if(newUser&&matching&& (p.kind!=='resume'||(r.chat&&r.chat!==s.oldChat))){
        confirmedUserNode=x.userNode;deliveryWait=null;delete s.preflightAttempts;delete s.retryAt;p.confirmed=true;p.confirmedUserId=x.userId;p.confirmedUsers=x.users;s.total++;if(s.contextRun?.enabled)s.contextStarted=true;if(p.kind==='resume'){if(s.preferenceTransfer?.project===r.project&&s.preferenceTransfer.from!==r.canonical){s.preferenceTransfer.target=r.canonical;if(s.lastTransfer?.from===s.preferenceTransfer.from)s.lastTransfer.target=r.canonical;applyPreferenceBundle(r,s.preferenceTransfer);s.preferencesScope=r.canonical;s.recoveryScope=r.canonical;$('roll').value=String(s.turns);syncPromptFields(true);}s.chat=r.chat;delete s.rollOrigin;delete s.payload;delete s.oldChat;delete s.stallFrom;delete s.rollPage;historyRoute=r.canonical;historyChecked=r.canonical;historyScrolled=true;historyFailed=null;delete s.historyIncomplete;syncCounter(r.chat,x);}
        p.at=Date.now();stableKey='';setPhase('waiting','Отправка подтверждена. Ждём окончания ответа.');event('Доставка подтверждена.');if(p.kind==='resume')await loadPolicy();return;
      }
      if(deliveryLiveness(p))return;
      if(x.stop){s.reason='Идёт генерация; ожидаем подтверждение сообщения в истории.';render();return;} const ed=composer();const recoveryGrace=ed&&!hasDraft(ed)&&!hasAttachments(ed)?6*60*1000:90000;if(Date.now()-p.at>recoveryGrace)return halt('Не подтверждена доставка. Повтор автоматически запрещён.');return;
    }
    if(s.phase==='waiting'||s.phase==='handoff'){
      const p=s.pending;if(!p)return halt('Потеряно состояние команды.');
      if(!x.stop&&!x.after&&Date.now()-p.at>Math.max(45,currentPolicy().transfer?currentPolicy().transferMinutes+2:0,currentPolicy().refresh?currentPolicy().refreshMinutes+2:0)*MINUTE){if(confirmedPendingDelivery()){replyHold('answer',x);return;}return halt('Ответ не завершился за отведённое время. Проверь чат.');}
      const expectedUsers=p.confirmedUsers??p.users+1;
      const sameNode=!!(confirmedUserNode&&x.userNode===confirmedUserNode);
      const sameId=!!(p.confirmedUserId&&x.userId&&x.userId===p.confirmedUserId);
      if(x.users&&((p.confirmedUserId&&x.userId)?!sameId||C.normalize(x.user)!==C.normalize(p.text):C.normalize(x.user)!==C.normalize(p.text)))return halt('Появилось другое сообщение. Автоматизация остановлена.');
      // Counts are not identities. Record a fresh response while the request is
      // independently matched, and accept a remount only with continuity evidence.
      const matching=!!x.users&&C.normalize(x.user)===C.normalize(p.text);
      const freshReply=!!(x.after&&x.answer&&x.answerId&&x.answerId!==p.answerId);
      const directMatch=matching&&(sameId||sameNode||x.users===expectedUsers);
      if(directMatch&&freshReply&&p.observedReplyId!==x.answerId){p.observedReplyId=x.answerId;persist();}
      const anchoredReply=matching&&freshReply&&((p.observedReplyId&&p.observedReplyId===x.answerId)||(p.answerId&&x.previousAnswerId===p.answerId));
      if(anchoredReply&&!directMatch){confirmedUserNode=x.userNode;p.confirmedUsers=x.users;p.observedReplyId=x.answerId;diagnostic('reply-reassociated',x);persist();}
      // A transiently empty or re-rendered transcript is not evidence of another user command.
      if(!directMatch&&!anchoredReply) {if(!x.stop&&Date.now()-p.at>Math.max(45,currentPolicy().transfer?currentPolicy().transferMinutes+2:0,currentPolicy().refresh?currentPolicy().refreshMinutes+2:0)*MINUTE){if(confirmedPendingDelivery()){replyHold('request-identity',x);return;}return halt('Не удалось подтвердить последний запрос после изменения истории.');}diagnostic('reply-identity-wait',x);stableKey='';s.reason='Ожидаем подтверждение последнего запроса после изменения истории.';render();return;}
      if(x.stop){stableKey='';return;}
      if(C.interruption(alert)){networkHold('stream',x);return;}
      // A response following the confirmed request is new even if older replies were unloaded.
      if(!x.after||(p.answerId&&x.answerId&&x.answerId===p.answerId)){if(Date.now()-p.at>Math.max(45,currentPolicy().transfer?currentPolicy().transferMinutes+2:0,currentPolicy().refresh?currentPolicy().refreshMinutes+2:0)*MINUTE){if(confirmedPendingDelivery()){replyHold('answer',x);return;}return halt('Новый ответ не распознан за отведённое время. Проверь чат.');}s.reason='Ожидаем новый распознанный ответ.';render();return;}
      if(!complete(x,!C.stopStatus(x.answer))){s.reason='Новый ответ найден. Проверяем стабильность.';render();return;}
      const st=C.answerStatus(x.answer);syncCounter(r.chat,x,(p.roundAtSend??s.round??0)+1);observeRollCount(r,x,Number.isSafeInteger(p.rollAtSend)?p.rollAtSend+1:0);rollEvidenceRestored=true;
      // Capture only a structured candidate from a confirmed completed reply.
      if(s.contextRun?.enabled){const fields=C.progressNote(x.answer);if(fields){s.progressNote={project:s.project,rev:s.contextRun.rev,url:r.canonical,fields};}else if(C.managedStatus(x.answer)==='CONTINUE'){delete s.progressNote;}}
      s.progressSinceRoll=(s.progressSinceRoll||0)+1;s.checkpoint={url:r.canonical,answerId:x.answerId,users:x.users,assist:x.assist,status:st,at:Date.now()};
      if(s.contextRun?.enabled&&C.managedStatus(x.answer)==='CONTINUE'){
        const progressEpoch=epoch;const request={type:'context-progress',at:s.checkpoint.at,answerId:s.checkpoint.answerId};
        if(!await persist()||progressEpoch!==epoch)return;
        let saved;try{saved=await runtimeMessage(request);}catch{}
        if(progressEpoch!==epoch)return;
        if(!saved?.ok)return halt('Не удалось сохранить сводку этой карточки. Цикл остановлен; проверь хранилище и карточку.');
        if(s.progressNote)contextCfg.progressNote=s.progressNote;else delete contextCfg.progressNote;
      }
      delete s.pending;delete s.replyHold;delete s.transportRecovery;delete s.transferRouteWait;delete s.terminalOverride;s.started=Date.now();if(s.independentRun){const terminal=C.stopStatus(x.answer);if(terminal&&terminal!=='DONE'&&terminal!=='CONTINUE')return projectGate(x.answer);s.independentRun.completed=true;diagnostic('independent-completed',x);return halt('Ответ на независимую задачу получен. Переходим к следующей заранее заданной задаче.',true);}
      if(projectGate(x.answer))return;pinTail(r,x);setPhase('active','Следующий рабочий проход.');event('Ответ завершён: '+st);
    }
    if(s.phase==='active'){
      if(historyScan||historyRestoring||historyManualKey)cancelHistory();
      if(x.stop){stableKey='';s.reason='Идёт генерация ответа ChatGPT.';render();return;}
      if(!x.users&&!x.assist&&r.chat){if(emptySince===null)emptySince=Date.now();const permit=emptyStartPermit?.route===r.canonical&&!(s.counter?.count>0);if(!permit||Date.now()-emptySince<8000){s.reason=Date.now()-emptySince>=60000?'История чата всё ещё не загружена. Цикл сохранён и ждёт; ничего не отправлено.':'Ожидаем загрузку истории существующего чата. Ничего не отправлено.';render();return;}}else emptyStartPermit=null;
      // ChatGPT can temporarily virtualize/remount only the assistant side of
      // the transcript. Treat that incomplete DOM as a recoverable wait: never
      // send against an unanchored history, but keep the armed dispatcher alive.
      if(x.unrecognizedUsers){if(x.answer&&projectGate(x.answer))return;s.reason='Ответы видны, но запросы не распознаны; ждём восстановления истории. Ничего не отправлено.';render();return;}
      if(C.interruption(alert)){networkHold('stream',x);return;}
      if(x.users&&!x.after){s.reason='Последний запрос найден, но его ответ не распознан. Не отправляем команду вслепую.';render();if(Date.now()-(s.started||Date.now())>Math.max(45,currentPolicy().transfer?currentPolicy().transferMinutes+2:0,currentPolicy().refresh?currentPolicy().refreshMinutes+2:0)*MINUTE)return halt('Текущий ответ не завершился за отведённое время.');if(C.interruption(alert))return halt('Генерация прервана. Проверь чат.');return;}
      if(!x.composer){if(emptySince===null)emptySince=Date.now();if(Date.now()-emptySince>=120000){if(!editorWaitNotified){editorWaitNotified=true;s.reason='Редактор не восстановился за 2 минуты. Цикл сохранён и ждёт; команда не отправляется.';event(s.reason);}}else if(Date.now()-emptySince>=15000){s.reason=editorProblem(null)+' Ждём восстановления редактора.';render();}return;}emptySince=null;editorWaitNotified=false;
      if(syncCounter(r.chat,x)){persist();render();}
      // Passive count must never gate the active cycle or move the viewport.
      prepareHistory(r);if(!historyScrolled&&historyScroller(x))s.historyIncomplete=true;syncCounter(r.chat,x);saveHistory(r);render();
      if(x.users&&!complete(x)){s.reason=x.answer?'Ответ найден. Проверяем, что генерация завершилась и содержимое стабильно.':'Ответ пока пуст или не распознан. Не отправляем команду вслепую.';render();if(!x.answer&&Date.now()-(s.started??Date.now())>Math.max(45,currentPolicy().transfer?currentPolicy().transferMinutes+2:0,currentPolicy().refresh?currentPolicy().refreshMinutes+2:0)*MINUTE){s.reason='Ответ пока не распознан. Ждём обновления истории; исходную команду не повторяем.';render();}return;}
      if(x.answer){const mark=s.terminalOverride;const override=mark?.route===location.pathname&&mark.hash===C.fingerprint(x.answer);if(!override&&projectGate(x.answer))return;}
      if(s.independentRun){if(s.independentRun.anchor!==independentAnchor(x))return halt('История независимой задачи изменилась до отправки. Повтор запрещён.');return await send(s.independentRun.prompt,'work');}
      if(!rollEvidenceRestored){rollEvidenceRestored=true;if(s.rollEvidence?.chat===r.chat&&!(s.checkpoint?.url===r.canonical&&s.checkpoint.answerId&&s.checkpoint.answerId===x.answerId))s.rollEvidence={chat:r.chat,count:visibleCompleted(x)};}
      const verified=observeRollCount(r,x);if(!s.retryDraft&&!r.standalone&&(s.manual||(s.countTransfer!==false&&C.shouldRoll({round:verified,turns:s.turns}))))return await rollover(s.manual?'Перенос запрошен пользователем.':'Достигнут подтверждённый порог ответов текущего чата: '+verified+'/'+s.turns+'.');
      return await send(promptFor(s.project).work,'work');
    }
  }catch(e){
    stepFailed=true;
    if(!contextLost&&running()&&s.armed){
      // A transient DOM/runtime exception must not disarm the dispatcher. If a
      // click may already have happened, keep polling that exact pending send;
      // only a definitely unclicked draft may enter the validated retry path.
      const p=s.pending;
      if(p&&!p.clicked&&!p.confirmed){s.retryDraft=unsentCheckpoint(p);approvedDraft={...s.retryDraft};s.phase=p.kind==='resume'?'rollover':'active';delete s.pending;}
      dispatcherFailures=Math.min(dispatcherFailures+1,6);
      s.dispatcherRetryAt=Date.now()+Math.min(30000,1000*2**(dispatcherFailures-1));
      s.reason='Временный сбой интерфейса. Повторяем проверку автоматически; команда с неопределённой отправкой не повторяется.';
      try{diagnostic('dispatcher-retry',null,e?.name==='TypeError'?'type-error':e?.name==='ReferenceError'?'reference-error':'other');}catch{}
      try{persist();}catch{}
      try{render();}catch{}
    }else if(!contextLost){
      try{diagnostic('dispatcher-error',null,e?.name==='TypeError'?'type-error':e?.name==='ReferenceError'?'reference-error':'other');}catch{}
      console.warn('ChatFlow: сбой проверки состояния',e);
    }
  }finally{if(!stepFailed)dispatcherFailures=0;inflight=false;}
}
for(const k of ['busyRecovery','refreshMinutes','stallTransfer','transferMinutes'])if($(k))$(k).onchange=changePolicy;
if($('workPrompt'))$('workPrompt').onchange=e=>changePrompt('workPrompt','work',e);
if($('resumePrompt'))$('resumePrompt').onchange=e=>changePrompt('resumePrompt','resume',e);
for(const key of ['work','resume'])if($(key+'Preset'))$(key+'Preset').onchange=async e=>{if(e?.isTrusted!==true||running()||lockBusy||policyLoading||!e.target.value)return;$(key+'Prompt').value=e.target.value;await changePrompt(key+'Prompt',key,e);};
if($('recount'))$('recount').onclick=e=>{if(e?.isTrusted!==true||running()||lockBusy||inflight)return;const r=C.route(location.href);if(!r?.chat)return;prepareHistory(r);if(historyManualKey===r.canonical){cancelHistory();persist();render();return;}cancelHistory();historyChecked=null;historyScrolled=false;historyManualKey=r.canonical;historyManualDraft={chat:r.chat,ids:[],aliases:[],count:0};s.historyIncomplete=true;syncCounter(r.chat,snap());event('Запущена ручная проверка истории.');step();};
$('contextEnabled').onchange=e=>{if(e?.isTrusted!==true||running())return;contextDirty=true;contextError='';contextMessage();};$('contextCard').oninput=e=>{if(e?.isTrusted!==true||running())return;contextDirty=true;contextError='';contextMessage();};$('contextSave').onclick=saveContext;$('contextUnlink').onclick=unlinkContext;$('contextReload').onclick=e=>{if(e?.isTrusted!==true||running()||lockBusy)return;loadContext(true);};
if($('countTransfer'))$('countTransfer').onchange=async e=>{if(e?.isTrusted!==true||running()||lockBusy||policyLoading||s.technicalHold)return;const r=C.route(location.href);if(!r?.chat||r.standalone||policyScope!==r.canonical)return;s.countTransfer=$('countTransfer').checked;await saveEditedPreferences(r);render();};
$('roll').onchange=async e=>{if(e?.isTrusted!==true||running()||lockBusy||policyLoading)return;const r=C.route(location.href);if(!r?.chat||policyScope!==r.canonical)return;s.turns=C.bounded($('roll').value,1,200,C.defaults.turns);$('roll').value=String(s.turns);await saveEditedPreferences(r);};
if($('dashboardOpen'))$('dashboardOpen').onclick=async e=>{if(e?.isTrusted!==true)return;const b=$('dashboardOpen'),f=$('dashboardFeedback');b.disabled=true;f.hidden=true;try{const result=await runtimeMessage({type:'open-dashboard'});if(!result?.ok)throw Error('Не удалось открыть список чатов.');}catch{f.textContent='Откройте список через значок ChatFlow в Chrome.';f.hidden=false;}finally{b.disabled=false;}};
function showPanel(show){if($('panel')&&$('launcher')){$('panel').hidden=!show;$('launcher').hidden=show;}}
$('min').onclick=e=>{if(e?.isTrusted!==true)return;showPanel(false);};
if($('launcher'))$('launcher').onclick=e=>{if(e?.isTrusted!==true)return;showPanel(true);};
retireContext=()=>{
  if(contextLost)return;contextLost=true;epoch++;saveFailed=true;
  if(tickTimer!==undefined)clearInterval(tickTimer);
  cancelHistory();release();s.phase='paused';
  host.hidden=false;host.style.removeProperty('display');showPanel(true);
  $('state').setAttribute('data-phase','paused');$('state').textContent='Расширение обновлено';
  $('reason').textContent='Связь со старой версией потеряна. Обнови эту вкладку (F5). Автоматизация остановлена.';
  for(const el of shadow.querySelectorAll('button,input,textarea'))if(el.id!=='start')el.disabled=true;
};
function applyAvailability(v){if(contextLost||!v||typeof v.enabled!=='boolean'||!Number.isSafeInteger(v.rev)||v.rev<availability.rev)return;const changed=v.rev!==availability.rev||v.enabled!==availability.enabled;availability=v;host.hidden=!v.enabled;if(!v.enabled)host.style.setProperty('display','none','important');else host.style.removeProperty('display');if(changed){halt('ChatFlow '+(v.enabled?'включён. Запусти цикл вручную.':'выключен пользователем.'),false,true);if(v.enabled)showPanel(true);}}
function paintAttention(value){if(contextLost||!value||!Number.isSafeInteger(value.count)||value.count<0)return;const n=value.count,b=$('globalAttention'),launcher=$('launcher');if(b){b.hidden=!n;b.textContent=n?'Требуют внимания: '+n+' чат(ов)'+(value.unconfirmed?' · уведомления Chrome не подтверждены: '+value.unconfirmed:'')+' → Все чаты':'';}if(launcher){launcher.textContent=n?'CF · '+n:'CF';launcher.dataset.attention=String(n>0);}const dash=$('dashboardOpen');if(dash)dash.textContent=n?'Все чаты · '+n:'Все чаты';}
if($('globalAttention'))$('globalAttention').onclick=e=>{if(e?.isTrusted!==true)return;runtimeMessage({type:'open-dashboard'}).catch(()=>{});};
let attentionPollAt=-Infinity;
async function refreshAttentionPanel(){if(Date.now()-attentionPollAt<10000)return;attentionPollAt=Date.now();try{const a=await runtimeMessage({type:'attention-get'});if(a?.ok)paintAttention(a.value);}catch{}}
chrome.runtime.onMessage?.addListener((message,sender,reply)=>{if(sender.id!==chrome.runtime.id)return;if(message?.type==='availability-changed'){applyAvailability(message.value);reply({ok:true});}else if(message?.type==='attention-update'){paintAttention(message.value);reply({ok:true});}else if(message?.type==='panel-show'&&availability.enabled){showPanel(true);reply({ok:true});}});
if(!availability.enabled){host.hidden=true;host.style.setProperty('display','none','important');cancelHistory();}

$('stop').onclick=e=>{if(e?.isTrusted!==true)return;halt('Остановлено пользователем. Текущий ответ ChatGPT не прерывается.',false,true);};
$('new').onclick=e=>{if(e?.isTrusted!==true||s.routeHold||s.independentRun||C.route(location.href)?.standalone||!['active','waiting'].includes(s.phase))return;s.manual=true;event('Новый чат откроется после завершения ответа.');};
$('reset').onclick=e=>{if(e?.isTrusted!==true||running()||lockBusy||inflight||s.safetyBlocked===C.route(location.href)?.canonical||s.independentRun?.route===C.route(location.href)?.canonical&&!s.independentRun.completed)return;cancelHistory();epoch++;release();const safetyBlocked=s.safetyBlocked,counter=s.counter,historyRevision=s.historyRevision,prompts=s.prompts,turns=s.turns,recoverBusy=s.recoverBusy,recoveryPolicy=s.recoveryPolicy,recoveryScope=s.recoveryScope,preferencesScope=s.preferencesScope,preferenceTransfer=s.preferenceTransfer,countTransfer=s.countTransfer;s={owner:id.tabId,phase:'idle',log:[],total:0,round:counter?.count||0,safetyBlocked,counter,historyRevision,prompts,turns,recoverBusy,recoveryPolicy,recoveryScope,preferencesScope,preferenceTransfer,countTransfer,rolls:0,missing:0};const r=C.route(location.href);if(r?.chat)syncCounter(r.chat,snap());persist();render();};
async function startRun(e,manualConfirmed=false){
  if(e?.isTrusted!==true)return;
  if(contextLost){$('reason').textContent='Связь со старой версией потеряна. Обнови вкладку (F5), затем нажми запуск.';return;}
  if(!availability.enabled)return;
  if(startBusy||lockBusy||inflight||independentBusy){s.reason='Завершается текущая проверка состояния. Нажатие не отправило команду.';render();return;}
  if(running()){const hold=s.routeHold&&C.workRouteWait(s,location.href);if(hold){startBusy=true;render();try{await holdWorkRoute(hold,true);}finally{startBusy=false;render();}}else{s.reason='Цикл уже выполняется. Проверяю сохранённое состояние текущего чата.';render();}return;}
  const startRequestEpoch=epoch,startRequestRoute=C.route(location.href)?.canonical;startBusy=true;render();try{await startRunChecked(manualConfirmed);}catch(e){
    // A one-off DOM/runtime fault during user-initiated startup must not eat the
    // start request. Retry only on the same recognized route; startRunChecked
    // repeats all safety, storage, identity, and lease checks before dispatch.
    const r=C.route(location.href);if(!contextLost&&epoch===startRequestEpoch&&availability.enabled&&!running()&&r?.chat&&r.canonical===startRequestRoute){release();s.armed=true;s.phase='paused';s.startRetry={route:r.canonical,project:r.project,attempt:(s.startRetry?.attempt||0)+1,at:Date.now()};s.reason='Временный сбой запуска. Повторяем проверку на том же чате; отправка ждёт полной повторной валидации.';try{persist();}catch{}try{render();}catch{} }
  }finally{startBusy=false;try{render();}catch{}if(running())void step();}
}
async function startRunChecked(manualConfirmed){
  const requestEpoch=epoch;
  if(saveFailed){s.reason='Хранилище недоступно. Автоматически повторяем запись; отправка не будет продолжена до подтверждения.';render();return;}
  if(requestEpoch!==epoch)return;policyRetryAt=0;autoReport=null;delete s.safeReportQueue;const r=C.route(location.href);if(!r?.chat)return halt('Открой существующий обычный чат ChatGPT или чат внутри проекта.');
  if((s.safetyBlocked&&C.route(s.safetyBlocked)?.chat===r.chat)||independentView?.blocked&&independentUIRoute===r.canonical){delete s.startRetry;s.reason='Эта задача заблокирована. Автоматический повтор запрещён.';render();return;}if(s.independentRun?.route===r.canonical){delete s.startRetry;s.reason='Это отдельная задача очереди. Повтор её команды запрещён.';render();return;}if(s.independentRun){delete s.independentRun;}
  const activationRev=availability.rev;cancelHistory();await loadPolicy();if(requestEpoch!==epoch||!availability.enabled||availability.rev!==activationRev)return;if(policyLoading||policyError||policyScope!==r.canonical){s.reason=policyError||'Настройки восстановления ещё загружаются.';render();return;}
  if(contextDirty||contextLoading){s.reason='Сохрани или обнови карточку перед запуском. '+contextError;render();return;}
  await loadContext(true);if(requestEpoch!==epoch||!availability.enabled||availability.rev!==activationRev)return;if(contextError||contextCfg.blocked||C.route(location.href)?.canonical!==r.canonical){s.reason=contextError||contextCfg.blocked||'Адрес изменился.';render();return;}
  const startEpoch=epoch;let ok=false,attempt=0;while(!ok){if(startEpoch!==epoch||!availability.enabled||availability.rev!==activationRev||C.route(location.href)?.canonical!==r.canonical){delete s.startRetry;return;}if(safetyGate(uiAlerts(),snap(),true))return;lockBusy=true;render();try{ok=await lease(r.project);}finally{lockBusy=false;render();}if(ok)break;if(startEpoch!==epoch||!availability.enabled||availability.rev!==activationRev||C.route(location.href)?.canonical!==r.canonical){delete s.startRetry;return;}s.armed=true;s.phase='paused';s.startRetry={route:r.canonical,project:r.project,attempt:++attempt,at:Date.now()};s.reason='Проект занят другой вкладкой или Chrome API не ответил. Автоповтор запуска через секунду; нажми «Остановить», чтобы отменить.';if(!await persist())return;render();await new Promise(resolve=>setTimeout(resolve,1000));if(!s.armed||!s.startRetry)return;}delete s.startRetry;
  const startSnap=snap();const startEditor=composer();
  if(safetyGate(uiAlerts(),startSnap,true))return;
  const previousStop=s.terminalStop;delete s.terminalOverride;if(previousStop?.route===location.pathname&&previousStop.hash===C.fingerprint(startSnap.answer))s.terminalOverride={route:previousStop.route,hash:previousStop.hash};delete s.terminalStop;
  // A visible manually sent request can be adopted while it is still running.
  // Do not infer delivery from a larger history count or retry an ambiguous click.
  let adoptPending=false;
  if(s.uncertain&&s.uncertain.route===location.pathname){
    const u=s.uncertain,alert=uiAlerts();
    const matching=!!C.normalize(startSnap.user)&&C.normalize(startSnap.user)===C.normalize(u.text);
    const newUser=!!(u.userId&&startSnap.userId&&u.userId!==startSnap.userId);
    const newAnswer=!!(u.answerId&&startSnap.answerId&&u.answerId!==startSnap.answerId);
    const verified=newUser&&newAnswer&&matching;
    const safe=!!(startEditor&&!hasDraft(startEditor)&&!hasAttachments(startEditor)&&!blockingDialog()&&!networkSignal()&&!C.limit(alert)&&!C.contextNotice(alert)&&!C.interruption(alert));
    const inProgress=!!(startSnap.users&&C.normalize(startSnap.user)&&(startSnap.stop||!startSnap.after));
    // With no reply following the visible request, attaching is safe: the waiting
    // phase cannot send until a new reply is actually confirmed. Partial replies
    // need a new identity, or explicit user confirmation of the visible request.
    adoptPending=safe&&inProgress&&(matching||newUser||manualConfirmed)&&(!startSnap.after||newUser||(manualConfirmed&&newAnswer));
    const completed=safe&&startSnap.after&&startSnap.answer&&!startSnap.stop&&!C.stopStatus(startSnap.answer);
    if(!adoptPending&&!(completed&&(verified||manualConfirmed)))return halt('Предыдущая отправка не подтверждена. Если запрос уже отправлен вручную, нажми «Запрос проверен — возобновить». Повтор не выполнен.');
  }
  delete s.progressNote;
  delete s.technicalHold;delete s.replyHold;delete s.uncertain;approvedDraft=null;delete s.contextRun;delete s.contextStarted;if(contextCfg.enabled){s.contextRun={enabled:true,card:contextCfg.card,rev:contextCfg.rev,project:r.project,...(contextCfg.link?{link:contextCfg.link}:{})};if(C.portableProgress(s.contextRun,contextCfg.progressNote))s.progressNote=contextCfg.progressNote;}
  const work=promptFor(r.project).work;if(startEditor&&!hasAttachments(startEditor)&&!startSnap.stop&&(!startSnap.users||startSnap.after)&&editorText(startEditor).trim()===work)approvedDraft={route:location.pathname,text:work};
  if(s.project&&s.project!==r.project){s.total=0;s.round=0;s.rolls=0;s.log=[];}
  s.project=r.project;s.chat=r.chat;s.recoveryPolicy=currentPolicy();delete s.stallFrom;s.stallTransfer=currentPolicy().transfer&&!r.standalone;s.recoverBusy=currentPolicy().refresh;delete s.max;s.delay=C.defaults.delay;s.turns=C.bounded($('roll').value,1,200,C.defaults.turns);$('roll').value=String(s.turns);s.progressSinceRoll=0;delete s.retryAt;delete s.retryDraft;delete s.preflightAttempts;s.recoveryBudget=3;s.sameAnswer=0;delete s.lastAnswer;s.rolls=0;s.total=0;syncCounter(r.chat,startSnap);s.rollEvidence={chat:r.chat,count:visibleCompleted(startSnap)};rollEvidenceRestored=true;s.missing=0;s.manual=false;s.started=Date.now();s.runStartedAt=s.started;clearStall();delete s.pending;delete s.payload;delete s.network;delete s.transportRecovery;delete s.transferRouteWait;delete s.routeHold;stableKey='';
  prepareHistory(r);pinTail(r,startSnap);historyChecked=null;historyScrolled=false;if(historyScroller(startSnap))s.historyIncomplete=true;
  s.armed=true;emptyStartPermit=!startSnap.users&&!startSnap.assist&&!startSnap.stop&&!(s.counter?.count>0)?{route:r.canonical}:null;lastPulse=-Infinity;emptySince=null;dialogSince=null;completionWait=null;deliveryWait=null;
  if(adoptPending){
    // Follow this specific request instead of issuing a replacement command.
    confirmedUserNode=startSnap.userNode;
    s.pending={kind:'work',route:location.pathname,users:Math.max(0,startSnap.users-1),assist:startSnap.assist,userId:'',answerId:startSnap.after?'':startSnap.answerId,roundAtSend:s.round||0,rollAtSend:visibleCompleted(startSnap),text:startSnap.user,at:Date.now(),sentAt:Date.now(),clicked:true,confirmed:true,confirmedUserId:startSnap.userId,confirmedUsers:startSnap.users};
    if(s.contextRun?.enabled)s.contextStarted=true;
    setPhase('waiting','Ручной запрос найден. Ждём завершения ответа без повторной отправки.');event('Подключились к уже отправленному запросу.');
  }else{setPhase('active','Проверяем последний ответ; без автопрокрутки.');event(r.standalone?'Запуск для обычного чата.':'Запуск для текущего проекта.');}
  step();
}
$('start').onclick=e=>startRun(e);if($('confirmManual'))$('confirmManual').onclick=e=>startRun(e,true);
// Independent tasks are exact pre-approved prompts in a distinct existing chat.
// A durable background claim is required before this script can send anything.
let independentPollAt=-Infinity,independentBusy=false,independentDirty=false,independentUIRoute=null;
function independentAnchor(x){return C.fingerprint(JSON.stringify([C.normalize(x.user),C.normalize(x.answer),x.userId||'',x.answerId||'']));}
function showIndependent(value,r,force=false){
 if(!value||!r?.chat)return;independentView=value;
 if(independentUIRoute!==r.canonical||force){independentUIRoute=r.canonical;independentDirty=false;$('independentTasks').value=(value.tasks||[]).map(t=>t.route+' | '+t.prompt).join('\n');}
 if(value.blocked&&s.safetyBlocked!==r.canonical){s.safetyBlocked=r.canonical;s.project=r.project;s.chat=r.chat;s.terminalStop={route:location.pathname,status:'SAFETY'};halt('Задача заблокирована. Повтор и перенос исключены.');}
 const counts={queued:0,running:0,done:0,blocked:0,paused:0};for(const t of value.tasks||[])if(t.status in counts)counts[t.status]++;
 $('independentStatus').textContent=(value.blocked?'Текущая задача заблокирована. ':'')+(value.active?'Очередь активна. ':'Очередь не запущена. ')+'Ожидают: '+counts.queued+' · выполняются: '+counts.running+' · получен ответ: '+counts.done+' · заблокированы: '+counts.blocked+' · пауза: '+counts.paused;
 $('independentSave').disabled=running()||!!value.blocked||!!value.active;$('independentTasks').disabled=$('independentSave').disabled;
}
if($('independentTasks'))$('independentTasks').oninput=e=>{if(e.isTrusted)independentDirty=true;};
if($('independentSave'))$('independentSave').onclick=async e=>{if(!e.isTrusted||running()||lockBusy||independentBusy)return;const r=C.route(location.href);if(!r?.chat)return;try{
 const tasks=$('independentTasks').value.split(/\r?\n/).filter(v=>v.trim()).map(line=>{const i=line.indexOf('|');if(i<1)throw Error('Формат: адрес чата | отдельное задание.');return {route:line.slice(0,i).trim(),prompt:line.slice(i+1).trim()};});
 const result=await runtimeMessage({type:'independent-save',tasks});if(!result?.ok)throw Error(result?.error||'Очередь не сохранена.');if(C.route(location.href)?.canonical===r.canonical)showIndependent(result,r,true);
 }catch(err){$('independentStatus').textContent=String(err.message||err);}};
async function tryIndependentTask(){
 if(independentBusy||contextLost||saveFailed||!availability.enabled||Date.now()-independentPollAt<5000)return false;
 independentPollAt=Date.now();independentBusy=true;const r=C.route(location.href),runEpoch=epoch;
 try{
  if(!r?.chat)return false;const view=await runtimeMessage({type:'independent-get'});if(C.route(location.href)?.canonical!==r.canonical||epoch!==runEpoch)return false;
  if(view?.ok)showIndependent(view,r);else return false;
  if(!view.eligible||view.blocked||s.armed||s.phase!=='idle'||running()||s.independentRun||s.uncertain||s.pending||lockBusy||inflight||independentDirty||contextCfg.enabled||contextCfg.blocked||contextError)return false;
  const x=snap(),a=uiAlerts(),ed=composer();if(!x.users||!x.after||!x.answer||x.stop||!ed||hasDraft(ed)||hasAttachments(ed)||hasSelectedPlugin(ed)||blockingDialog()||networkSignal(a)||C.limit(a)||C.contextNotice(a)||C.interruption(a)||safetyEvidence(a,x)||C.stopStatus(x.answer)&&C.stopStatus(x.answer)!=='DONE'||!complete(x))return false;
  lockBusy=true;const held=await lease(r.project);lockBusy=false;if(!held)return false;
  if(epoch!==runEpoch||C.route(location.href)?.canonical!==r.canonical||running()||s.armed){release();return false;}
  const result=await runtimeMessage({type:'independent-claim'});
  if(!result?.ok||!result.task){release();return false;}
  const task=result.task;const z=snap(),alerts=uiAlerts();
  // If the environment changed after reservation, record a pause, never send.
  s.independentRun={source:task.source,route:task.route,prompt:task.prompt,completed:false,anchor:independentAnchor(x)};s.project=r.project;s.chat=r.chat;s.armed=true;
  if(epoch!==runEpoch||task.route!==r.canonical||C.route(location.href)?.canonical!==r.canonical||!availability.enabled||z.stop||!z.after||!z.answer||z.userNode!==x.userNode||z.answerNode!==x.answerNode||composer()!==ed||hasDraft(ed)||hasAttachments(ed)||hasSelectedPlugin(ed)||blockingDialog()||networkSignal(alerts)||C.limit(alerts)||C.contextNotice(alerts)||C.interruption(alerts)||safetyEvidence(alerts,z)){halt('Независимая задача зарезервирована, но обстановка изменилась. Команда не отправлена.');return true;}
  delete s.contextRun;delete s.contextStarted;delete s.progressNote;delete s.pending;delete s.uncertain;delete s.network;delete s.transportRecovery;delete s.retryDraft;delete s.retryAt;delete s.terminalStop;delete s.terminalOverride;delete s.safetyBlocked;
  s.manual=false;s.started=Date.now();s.runStartedAt=s.started;s.total=0;s.rolls=0;s.progressSinceRoll=0;s.delay=C.defaults.delay;s.rollEvidence={chat:r.chat,count:visibleCompleted(z)};clearStall();pinTail(r,z);
  if(C.stopStatus(z.answer)==='DONE')s.terminalOverride={route:location.pathname,hash:C.fingerprint(z.answer)};
  setPhase('active','Независимая задача зарезервирована. Отправляется только сохранённая команда.');diagnostic('independent-claimed',z);
  if(!await saveQueue||epoch!==runEpoch||!running())return true;
  return true;
 }catch(err){if(s.independentRun&&running())halt('Ошибка независимой задачи. Повтор запрещён.');else release();return false;}finally{independentBusy=false;lockBusy=false;}
}

$('roll').value=String(C.bounded(s.turns,1,200,C.defaults.turns));

if(running()){
  lockBusy=true;const r=safeRoute()||resumeRouteHold()||transferOriginHold();const hold=C.transferRouteWait(s,location.href)||C.workRouteWait(s,location.href);let ok=false;if(r||hold){for(let i=0;i<5&&!ok;i++){if(i)await new Promise(resolve=>setTimeout(resolve,300*i));if(!running())break;ok=await lease(r?.project||s.project);}}lockBusy=false;if(!ok&&running())halt('Не удалось восстановить блокировку текущего проекта. Возможно, он уже запущен в другой вкладке.');
}
if(!running()){const r=C.route(location.href);prepareHistory(r);if(r?.chat){const x=snap();syncCounter(r.chat,x);if(historyScroller(x))s.historyIncomplete=true;}}if(!running()||safeRoute()){await loadPolicy();await loadContext(true);}showPolicy();if(independentView)showIndependent(independentView,C.route(location.href));
// Invalidate the most recent safe pulse as soon as the user edits a draft.
document.addEventListener?.('click',ev=>{if(!running()||!ev.isTrusted)return;const b=stopButton();if(b?.matches?.('button,[role=button]')&&b.contains(ev.target))halt('Генерация остановлена пользователем. Автоматическое продолжение отключено.',false,true);},true);
document.addEventListener?.('input',ev=>{if((running()||s.technicalHold)&&!writingDraft&&ev.isTrusted&&ev.target!==host&&composer()?.contains?.(ev.target)){if(s.technicalHold||s.retryDraft||s.pending&&!s.pending.clicked&&s.pending.draftWritten){halt('Пользователь изменил подготовленный черновик. Автоотправка отменена.');return;}lastPulse=-Infinity;pulse();}},true);
window.addEventListener('pagehide',()=>{epoch++;release();});persist();render();let availabilityBusy=false;async function refreshAvailability(){if(availabilityBusy)return;availabilityBusy=true;try{const res=await runtimeMessage({type:'availability-get'});if(res?.ok&&res.value)applyAvailability(res.value);}catch{}finally{availabilityBusy=false;}}async function tick(){if(contextLost)return;try{await refreshAvailability();if(!contextLost){void refreshAttentionPanel();await step();}}catch(e){if(/extension context invalidated/i.test(String(e?.message||e)))retireContext();else {diagnostic('tick-error',null,e?.name==='TypeError'?'type-error':e?.name==='ReferenceError'?'reference-error':'other');console.warn("ChatFlow: сбой проверки состояния",e);}}}if(!contextLost){tickTimer=setInterval(tick,1000);tick();}
return true;
}
async function start(){if(startupBusy||document.getElementById('chatflow-host'))return;startupBusy=true;let ready=false;try{ready=await initialize();}catch(error){if(contextLost)return;console.warn('ChatFlow: запуск отложен после ошибки хранилища или runtime',error);}finally{startupBusy=false;}if(ready||contextLost||document.getElementById('chatflow-host'))return;const delay=Math.min(30000,1000*Math.pow(2,Math.min(startupAttempts,5)));startupAttempts++;startupTimer=window.setTimeout(()=>{startupTimer=null;void start();},delay);}
void start();
})();
