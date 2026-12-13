'use strict';

const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const extension=path.resolve(__dirname,'../extension');
const content=fs.readFileSync(process.env.CHATFLOW_BASELINE_CONTENT||path.join(extension,'content.js'),'utf8');
const popup=fs.readFileSync(process.env.CHATFLOW_BASELINE_POPUP||path.join(extension,'popup.js'),'utf8');
const flush=()=>new Promise(resolve=>setImmediate(resolve));

test('failed explicit preferences are retried on the same chat with the staged command',async()=>{
 const route={canonical:'https://chatgpt.com/c/fixture',chat:'fixture',project:'standalone:fixture'};
 const fields=new Map();
 const ctx=vm.createContext({
  C:{route:()=>route,command:x=>x,bounded:x=>x,defaults:{turns:30}},
  location:{href:route.canonical},
  s:{turns:30,prompts:{project:route.project,work:'intended command',resume:'resume command'}},
  $:id=>{if(!fields.has(id))fields.set(id,{});return fields.get(id);},
  running:()=>false,lockBusy:false,render:()=>{},syncPromptFields:()=>{},
  persist:async()=>true,
  Date:{now:()=>1000},
 });
 const writes=[];
 ctx.runtimeMessage=async request=>{
  assert.equal(request.type,'recovery-save');
  writes.push(request);
  return {ok:writes.length>1};
 };
 vm.runInContext(content.slice(content.indexOf('const policyDefaults='),content.indexOf('function stallLabel()')),ctx);
 vm.runInContext("policyScope=C.route().canonical;s.preferencesScope=policyScope;s.recoveryScope=policyScope;",ctx);
 assert.equal(await vm.runInContext("saveEditedPreferences(C.route())",ctx),false);
 await vm.runInContext("policyRetryAt=0;loadPolicy()",ctx);
 assert.equal(writes.length,2);
 assert.equal(writes[1].route,route.canonical);
 assert.equal(writes[1].preferences.work,'intended command');
 assert.equal(vm.runInContext('policyError',ctx),'');
});

test('popup recovers after a hung availability update and hung dashboard read without repeating update',async()=>{
 let timer=0,reads=0,updates=0;
 const timers=new Map();
 const els=new Map();
 const element=()=>({dataset:{},classList:{toggle(){}},style:{},replaceChildren(){},querySelectorAll:()=>[],append(){},setAttribute(){},addEventListener(){}});
 const ctx=vm.createContext({
  document:{body:element(),getElementById:id=>{if(!els.has(id))els.set(id,element());return els.get(id);},createElement:element},
  location:{search:''},URLSearchParams,
  setTimeout:fn=>{timers.set(++timer,fn);return timer;},
  clearTimeout:id=>timers.delete(id),
  setInterval:()=>{},
  chrome:{
   storage:{session:{get:()=>++reads===1?new Promise(()=>{}):Promise.resolve({})}},
   tabs:{query:async()=>[]},
   runtime:{sendMessage:async m=>{
    if(m.type==='availability-set'){updates++;return new Promise(()=>{});}
    return {ok:true,value:{enabled:!updates,rev:updates}};
   }},
  },
 });
 vm.runInContext(popup,ctx);
 await flush();
 const updating=els.get('toggleExtension').onclick();
 await flush();
 for(const cb of timers.values())cb();
 await flush();
 assert.equal(els.get('activationStatus').textContent,'ChatFlow выключен');
 assert.equal(els.get('toggleExtension').disabled,false);
 await updating;
 await els.get('refresh').onclick();
 assert.equal(reads,2);
 assert.equal(updates,1);
});
