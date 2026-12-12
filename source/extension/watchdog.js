/* No server requests. Decision logic for the independent Chrome watchdog. */
(function(root){
'use strict';
const MIN=60000;
const RUN=new Set(['active','waiting','sending','handoff','rollover']);
function route(value){try{const u=new URL(value);if(u.origin!=='https://chatgpt.com')return null;const plain=u.pathname.match(/^\/c\/([a-zA-Z0-9-]+)\/?$/);if(plain)return {project:'standalone:'+plain[1],chat:plain[1],canonical:u.origin+'/c/'+plain[1],standalone:true};const m=u.pathname.match(/^\/g\/(g-p-[a-zA-Z0-9-]+)(?:\/c\/([a-zA-Z0-9-]+)|\/project)?\/?$/);if(!m)return null;return {project:m[1],chat:m[2]||null,canonical:u.origin+'/g/'+m[1]+(m[2]?'/c/'+m[2]:'/project')};}catch{return null;}}
function matches(state,url){const r=route(url);if(!r||!state||r.project!==state.project)return false;if(state.phase==='rollover')return !r.chat||r.chat===state.oldChat||(state.newClicked===true&&!!r.chat);if(state.phase==='sending'&&state.pending?.kind==='resume'&&state.pending.clicked)return !!r.chat&&r.chat!==state.oldChat||!r.chat;return !!r.chat&&r.chat===state.chat;}
function accept(previous,pulse,now){
 const p=previous||{};const changed=p.route!==pulse.route||p.signature!==pulse.signature;
 // A reload can itself change the DOM (loading skeleton, partial history). Only allow a further recovery after a confirmed completed turn or a real navigation.
 const network=['waiting','error','verify'].includes(pulse.net);
 const sameNetwork=network&&p.route===pulse.route&&['waiting','error','verify'].includes(p.net);
 return {...p,...pulse,lastSeen:now,progressAt:changed?now:(p.progressAt??now),networkSince:network?(sameNetwork?(p.networkSince??now):now):null,recoveries:p.recoveries||0};
}
function decision(state,w,tab,now,online=true){
 if(!RUN.has(state?.phase))return {status:'idle'};
 if(!matches(state,tab?.url))return {status:'route'};
 if(tab?.status==='loading')return {status:'loading'};
 if(!w||route(tab.url)?.canonical!==w.route)return {status:'no-pulse'};
 if(online===false||(w.net==='offline'&&now-w.lastSeen<3*MIN))return {status:'offline'};
 const cfg=state.recoveryPolicy;
 if(cfg){
   if(cfg.refresh!==true)return {status:'slow',cause:'refresh-disabled'};
   const minutes=Number.isInteger(cfg.refreshMinutes)&&cfg.refreshMinutes>=1&&cfg.refreshMinutes<=120?cfg.refreshMinutes:10;
   const transferMinutes=Number.isInteger(cfg.transferMinutes)&&cfg.transferMinutes>=1&&cfg.transferMinutes<=120?cfg.transferMinutes:30;
   const network=['waiting','error','verify','offline'].includes(w.net);
   const dead=now-w.lastSeen>=3*MIN;
   const elapsed=dead?now-w.lastSeen:network?now-(w.networkSince??w.progressAt):(w.awaiting===true?Math.max(0,w.stallElapsed||0):0);
   if(elapsed<minutes*MIN)return {status:'ok'};
   const label=dead?'heartbeat':network?'network':'stale';
   if(!w.safe||w.phase!==state.phase||state.phase==='rollover'||state.phase==='sending'||((state.phase==='waiting'||state.phase==='handoff')&&!state.pending?.confirmed))return {status:'protected',cause:label};
   const transfer=cfg.transfer===true&&!route(tab.url)?.standalone;
   if(!dead&&!network&&transfer&&(elapsed>=transferMinutes*MIN||transferMinutes<=minutes||(w.recoveries||0)>0))return {status:'slow',cause:'transfer-priority'};
   const budget=Number.isInteger(state.recoveryBudget)?Math.max(1,Math.min(3,state.recoveryBudget)):1;
   if(w.recoveredAt!=null&&now-w.recoveredAt<minutes*MIN)return {status:'reloaded'};
   if(w.recoveries>=budget||(w.recoveries>0&&w.recoveredAt!=null&&w.lastSeen<=w.recoveredAt))return {status:'exhausted',cause:label};
   return {status:'recover',cause:label};
 }
 const grace=(w.recoveries>=2?15:3)*MIN;if(w.recoveredAt&&now-w.recoveredAt<grace)return {status:'reloaded'};
 const network=['waiting','error','verify','offline'].includes(w.net);
 const dead=now-w.lastSeen>=3*MIN,stale=now-w.progressAt>=(w.net==='waiting'?5:network?2:w.busy?30:3)*MIN;
 if(!dead&&!stale)return {status:'ok'};
 const label=dead?'heartbeat':network?'network':'stale';
 if(!w.safe||w.phase!==state.phase||state.phase==='rollover'||(state.phase==='sending'&&!state.pending?.clicked)||((state.phase==='waiting'||state.phase==='handoff')&&!state.pending?.confirmed))return {status:'protected',cause:label};
 if(!dead&&!network&&state.stallTransfer===true&&!route(tab.url)?.standalone&&(state.phase==='waiting'||state.phase==='active'||state.phase==='handoff'))return {status:'slow',cause:label};
 if(w.busy&&!dead&&!network&&!(w.allowBusy&&state.recoverBusy===true))return {status:'slow',cause:label};
 const budget=Number.isInteger(state.recoveryBudget)?Math.max(1,Math.min(3,state.recoveryBudget)):1;
 if(w.recoveries>=budget||(w.recoveries>0&&w.recoveredAt!=null&&w.lastSeen<=w.recoveredAt))return {status:'exhausted',cause:label};
 return {status:'recover',cause:label};
}
const api={RUN,route,matches,accept,decision};if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.ChatFlowWatchdog=api;
})(globalThis);
