'use strict';
const phases={idle:'Готов',active:'Ожидание',waiting:'Ждём ответ',sending:'Отправка',handoff:'Перенос',rollover:'Новый чат',paused:'Пауза',done:'Завершено'};
const activePhases=new Set(['active','waiting','sending','handoff','rollover']);
const states={offline:'Нет сети · ждём восстановления',idle:'Не запущен',ok:'Контроль работает',loading:'Страница загружается',route:'Адрес изменился', 'no-pulse':'Нет сигнала страницы',protected:'Защита черновика или отправки',slow:'Длительная генерация',exhausted:'Лимит безопасных восстановлений',recover:'Восстанавливаем страницу',reloaded:'Проверяем восстановление',failed:'Обновление не удалось'};
const $=id=>document.getElementById(id);const isDashboard=new URLSearchParams(location.search).get('view')==='dashboard';document.body.classList.toggle('dashboard',isDashboard);let snapshot=[];let refreshing=false;
const make=(tag,text,cls)=>{const e=document.createElement(tag);if(text!=null)e.textContent=String(text);if(cls)e.className=cls;return e;};
function bounded(operation,timeout=4000){
 return new Promise((resolve,reject)=>{
  const timer=setTimeout(()=>reject(new Error('Chrome request timed out')),timeout);
  Promise.resolve().then(operation).then(resolve,reject).finally(()=>clearTimeout(timer));
 });
}
function isIssue(v){if(v.attention===true)return true;return (v.s.armed!==false&&['paused','done'].includes(v.s.phase))||(v.running&&['offline','route','protected','slow','exhausted','failed'].includes(v.status))||(v.running&&v.status==='no-pulse'&&Number.isFinite(v.s.started)&&Date.now()-v.s.started>=120000);}
function age(t){if(!Number.isFinite(t))return 'нет сигнала';const n=Math.max(0,Math.floor((Date.now()-t)/1000));return n<60?n+' с назад':n<3600?Math.floor(n/60)+' мин назад':n<86400?Math.floor(n/3600)+' ч назад':Math.floor(n/86400)+' дн назад';}
function card(v){const {s,w,tab,running,status}=v;const a=make('article',null,tab.active?'current':'');const head=make('div',null,'row');head.append(make('p',tab.title||('Вкладка '+tab.id),'name'),make('span',running?'Включён':phases[s.phase]||'Пауза','tag '+(isIssue(v)?'attention':'')));a.append(head,make('div',(phases[s.phase]||s.phase)+' · '+(states[status]||status),'status'));const why=running&&w?.phase===s.phase&&w.reason?w.reason:s.reason;if(why)a.append(make('div',why,'status'));if(v.notice)a.append(make('div',v.notice.notified?'Уведомление принято Chrome (показ Windows не подтверждён)':'Уведомление не подтверждено Chrome · попыток: '+(v.notice.attempts||0),'progress'));const standalone=String(s.project||'').startsWith('standalone:');a.append(make('div','Ответов: '+(s.historyIncomplete?'≥ ':'')+(s.round||0)+(standalone?'':' / '+(s.turns||7))+' · команд: '+(s.total||0)+' · переносов: '+(s.rolls||0),'progress'));if(!standalone){const b=make('div',null,'bar'),i=make('i');i.style.width=Math.max(0,Math.min(100,(s.round||0)/(s.turns||7)*100))+'%';b.append(i);a.append(b);}a.append(make('div','Сигнал: '+age(w?.lastSeen)+' · восстановлений: '+(w?.recoveries||0),'progress'));const details=make('details');details.append(make('summary','Последние события'),make('pre',(s.log||[]).slice(-8).join('\n')||'Нет событий'));a.append(details);const button=make('button','Перейти к чату');button.addEventListener('click',async()=>{try{if(chrome.windows.get&&(await chrome.windows.get(tab.windowId)).state==='minimized')await chrome.windows.update(tab.windowId,{state:'normal'});await chrome.windows.update(tab.windowId,{focused:true});await chrome.tabs.update(tab.id,{active:true});if(!isDashboard)window.close();}catch{$('feedback').textContent='Вкладка недоступна.';}});a.append(button);return a;}
async function refresh(){if(refreshing)return;refreshing=true;try{const [db,tabs]=await bounded(()=>Promise.all([chrome.storage.session.get(null),chrome.tabs.query({url:'https://chatgpt.com/*'})]));snapshot=tabs.map(tab=>{const s=db['chatflow:'+tab.id];if(!s)return null;const w=db['chatflow-watch:'+tab.id],running=activePhases.has(s.phase);return {tab,s,w,running,notice:db['chatflow-attention']?.[String(tab.id)],attention:db['chatflow-attention']?!!db['chatflow-attention'][String(tab.id)]:undefined,status:running?(w?.status||'no-pulse'):'idle'};}).filter(Boolean).sort((a,b)=>Number(isIssue(b))-Number(isIssue(a))||Number(b.running)-Number(a.running)||Number(b.tab.active)-Number(a.tab.active)||a.tab.id-b.tab.id);$('active').textContent=snapshot.filter(x=>x.running).length;$('total').textContent=snapshot.length;$('issues').textContent=snapshot.filter(isIssue).length;const panel=$('sessions');const expanded=new Set([...panel.querySelectorAll('details[open]')].map(e=>e.closest('article').dataset.tab));panel.replaceChildren(...snapshot.map(v=>{const c=card(v);c.dataset.tab=String(v.tab.id);if(expanded.has(c.dataset.tab))c.querySelector('details').open=true;return c;}));if(!snapshot.length)panel.append(make('p','Открой чат ChatGPT. Панель появится в самой вкладке.','muted'));}catch{$('feedback').textContent='Не удалось прочитать состояние браузера.';}finally{refreshing=false;}}
$('refresh').onclick=refresh;$('copy').onclick=async()=>{try{const report=snapshot.map(({tab,s,w,status})=>({tab:tab.id,phase:s.phase,round:s.round,turns:s.turns,total:s.total,rolls:s.rolls,status,recoveries:w?.recoveries||0,lastSeen:w?.lastSeen??null,reason:w?.phase===s.phase&&w.reason?w.reason:s.reason,log:(s.log||[]).slice(-12)}));await navigator.clipboard.writeText(JSON.stringify({version:'0.6.36',sessions:report},null,2));$('feedback').textContent='Диагностика скопирована. Проверь журнал перед отправкой.';}catch{$('feedback').textContent='Не удалось скопировать диагностику.';}};refresh();setInterval(refresh,5000);

if($('testNotification'))$('testNotification').onclick=async()=>{try{if(!chrome.notifications?.create)throw Error('notifications');const permission=await chrome.notifications.getPermissionLevel?.();if(permission==='denied')throw Error('denied');await chrome.notifications.create('chatflow-test',{type:'basic',iconUrl:chrome.runtime.getURL('icons/cf128.png'),title:'ChatFlow · проверка уведомлений',message:'Если видишь это уведомление, системный канал работает.',priority:2,requireInteraction:true});$('feedback').textContent='Chrome принял тестовое уведомление. Проверь, появилось ли оно в Windows.';}catch{$('feedback').textContent='Chrome не принял уведомление. Счётчик проблем в меню остаётся доступным.';}};
if($('testNotificationTop'))$('testNotificationTop').onclick=()=>$('testNotification').click();
if($('alertAudio')&&chrome.storage.local){const key='chatflow-alert-audio';(async()=>{try{$('alertAudio').checked=(await chrome.storage.local.get(key))[key]!==false;}catch{$('alertAudio').disabled=true;}})();$('alertAudio').onchange=async()=>{try{await chrome.storage.local.set({[key]:$('alertAudio').checked});}catch{$('feedback').textContent='Не удалось сохранить настройку звука.';}};}
if($('testAudio'))$('testAudio').onclick=async()=>{try{const r=await chrome.runtime.sendMessage({type:'attention-audio-test'});$('feedback').textContent=r?.ok?'Chrome начал воспроизводить сигнал. Если не слышно, проверь громкость Chrome в Windows.':'Звуковой канал не сработал: '+(r?.status||'нет ответа');}catch{$('feedback').textContent='Звуковой канал недоступен.';}};
if($('studio')){$('studio').addEventListener('click',async()=>{try{await chrome.tabs.create({url:chrome.runtime.getURL('studio.html')});}catch{$('feedback').textContent='Не удалось открыть Studio.';}});}

let availabilityState=null,availabilityWorking=false;
function paintAvailability(){
 const known=!!availabilityState,on=availabilityState?.enabled===true;
 $('activationStatus').textContent=known?(on?'ChatFlow включён':'ChatFlow выключен'):'Состояние недоступно · проверяем повторно';
 $('toggleExtension').textContent=on?'Выключить ChatFlow':'Включить ChatFlow';
 $('toggleExtension').disabled=!known||availabilityWorking;
 $('toggleExtension').setAttribute('aria-pressed',String(on));
 $('showPanel').disabled=!on||availabilityWorking;
}
async function getAvailability(){
 if(availabilityWorking||!chrome.runtime.sendMessage)return;
 availabilityWorking=true;paintAvailability();
 try{
  const result=await bounded(()=>chrome.runtime.sendMessage({type:'availability-get'}));
  availabilityState=result?.ok?result.value:null;
 }catch{availabilityState=null;}
 finally{availabilityWorking=false;paintAvailability();}
}
async function toggleAvailability(){
 if(!availabilityState||availabilityWorking)return;
 const enabled=!availabilityState.enabled;
 availabilityWorking=true;paintAvailability();
 try{
  const result=await bounded(()=>chrome.runtime.sendMessage({type:'availability-set',enabled}));
  if(!result?.ok)throw Error('state');
  availabilityState=result.value;
  $('feedback').textContent=result.value.enabled?'ChatFlow включён. Для работы нажми «Запустить цикл» в чате.':'ChatFlow выключен во всех чатах. Настройки сохранены.';
 }catch{
  availabilityState=null;
  $('feedback').textContent='Изменение не подтверждено. Проверяем состояние ChatFlow.';
 }finally{
  availabilityWorking=false;paintAvailability();
  if(!availabilityState)void getAvailability();
 }
}
async function showChatPanel(){
 try{
  const tabs=await bounded(()=>chrome.tabs.query({active:true,currentWindow:true}));
  let tab=tabs.find(t=>t.url?.startsWith('https://chatgpt.com/'));
  if(!tab){
   const all=await bounded(()=>chrome.tabs.query({url:'https://chatgpt.com/*'}));
   if(all.length===1)tab=all[0];
  }
  if(!tab)throw Error('chat');
  const result=await bounded(()=>chrome.runtime.sendMessage({type:'panel-show',tabId:tab.id}));
  if(!result?.ok)throw Error('panel');
  if(chrome.windows.get&&(await bounded(()=>chrome.windows.get(tab.windowId))).state==='minimized')
   await bounded(()=>chrome.windows.update(tab.windowId,{state:'normal'}));
  await bounded(()=>chrome.windows.update(tab.windowId,{focused:true}));
  await bounded(()=>chrome.tabs.update(tab.id,{active:true}));
  if(!isDashboard)window.close();
 }catch{$('feedback').textContent='Открой нужный чат ChatGPT, обнови его (F5) и снова нажми «Показать панель».';}
}
if($('toggleExtension')){
 $('toggleExtension').onclick=toggleAvailability;
 $('showPanel').onclick=showChatPanel;
 getAvailability();
 setInterval(getAvailability,5000);
}

// User-initiated download: Chrome controls the destination (normally Downloads).
if($('downloadDiagnostics'))$('downloadDiagnostics').onclick=async()=>{try{
 const key='chatflow-diagnostics-v1',db=await chrome.storage.local.get(key);
 const events=Array.isArray(db[key])?db[key]:[];
 const report={schema:1,version:chrome.runtime.getManifest?.().version||'0.6.36',exportedAt:new Date().toISOString(),events};
 const url=URL.createObjectURL(new Blob([JSON.stringify(report,null,2)],{type:'application/json'}));
 const a=document.createElement('a');a.href=url;a.download='ChatFlow-logs-'+new Date().toISOString().replace(/[:.]/g,'-')+'.json';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);
 $('feedback').textContent='Логи переданы на скачивание ('+events.length+' событий). Открой Ctrl+J в Chrome.';
 }catch{$('feedback').textContent='Не удалось сохранить файл диагностики.';}};
