const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const W=require('../extension/watchdog');const m=60000,now=40*m,url='https://chatgpt.com/g/g-p-a/c/b';
const s={owner:1,project:'g-p-a',chat:'b',phase:'waiting',pending:{confirmed:true,clicked:true}},tab={url,status:'complete'};
const w={route:url,phase:'waiting',lastSeen:now-4*m,progressAt:now-4*m,safe:true,busy:false,recoveries:0,signature:'a'};
const check=(name,patch,expected,sp={},tp={})=>test(name,()=>assert.equal(W.decision({...s,...sp},{...w,...patch},{...tab,...tp},now).status,expected));
check('dead heartbeat recovers once',{},'recover');
check('healthy page never reloads',{lastSeen:now,progressAt:now},'ok');
check('live renderer but idle UI stalled',{lastSeen:now},'recover');
check('busy live renderer 29 minutes',{busy:true,lastSeen:now,progressAt:now-29*m},'ok');
check('busy live renderer 31 minutes warns without reload',{busy:true,lastSeen:now,progressAt:now-31*m},'slow');
check('busy opt-in recovery',{busy:true,allowBusy:true,lastSeen:now,progressAt:now-31*m},'recover',{recoverBusy:true});
check('old opt-in cannot override current setting',{busy:true,allowBusy:true,lastSeen:now,progressAt:now-31*m},'slow',{recoverBusy:false});
check('dead renderer during generation',{busy:true},'recover');
check('draft, attachment or alert protects page',{safe:false},'protected');
check('stale phase cannot authorize reload',{phase:'active'},'protected');
check('already attempted recovery',{recoveries:1},'exhausted');
check('recovery grace',{recoveries:1,recoveredAt:now-m},'reloaded');
test('audit R61: configured refresh holds at 9 minutes and recovers at 10',()=>{const state={...s,recoveryPolicy:{refresh:true,refreshMinutes:10,transfer:true,transferMinutes:30}},pulse={...w,lastSeen:now,progressAt:now,awaiting:true};assert.equal(W.decision(state,{...pulse,stallElapsed:9*m},tab,now).status,'ok');assert.equal(W.decision(state,{...pulse,stallElapsed:10*m},tab,now).status,'recover');});
test('audit R61: configured transfer holds at 29 minutes and takes priority at 30',()=>{const state={...s,recoveryPolicy:{refresh:true,refreshMinutes:30,transfer:true,transferMinutes:30}},pulse={...w,lastSeen:now,progressAt:now,awaiting:true};assert.equal(W.decision(state,{...pulse,stallElapsed:29*m},tab,now).status,'ok');assert.equal(W.decision(state,{...pulse,stallElapsed:30*m},tab,now).status,'slow');});
check('loading navigation protected',{},'loading',{}, {status:'loading'});
check('foreign chat protected',{},'route',{}, {url:url+'x'});
check('foreign project protected',{},'route',{}, {url:'https://chatgpt.com/g/g-p-other/c/b'});
check('manual stop protected',{},'idle',{phase:'paused'});
check('pre-click protected',{phase:'sending'},'protected',{phase:'sending',pending:{clicked:false}});
check('unconfirmed click eligible for safe refresh',{phase:'sending'},'recover',{phase:'sending',pending:{clicked:true,confirmed:false}});
check('transfer protected',{phase:'rollover'},'protected',{phase:'rollover',oldChat:'b'});
check('missing route pulse',{route:url+'x'},'no-pulse');
test('progress resets clock but not recovery budget',()=>{let x=W.accept({...w,recoveries:1},{route:url,signature:'b'},now);assert.equal(x.progressAt,now);assert.equal(x.recoveries,1);x=W.accept(x,{route:url,signature:'b'},now+m);assert.equal(x.progressAt,now);assert.equal(x.lastSeen,now+m);});
const source=fs.readFileSync(require.resolve('../extension/background.js'),'utf8');
function harness(){let message,alarm,removed;let time=now;const db={},reload=[],badges=[];let current={...tab};const otherTabs=new Map();const chrome={runtime:{onMessage:{addListener:f=>message=f}},tabs:{get:async id=>({...((id===1?current:otherTabs.get(id))||{})}),reload:async id=>reload.push(id),onRemoved:{addListener:f=>removed=f}},storage:{session:{get:async k=>k===null?{...db}:{[k]:db[k]},set:async o=>Object.assign(db,JSON.parse(JSON.stringify(o))),remove:async k=>delete db[k]}},alarms:{get:async()=>null,create:async()=>{},onAlarm:{addListener:f=>alarm=f}},action:{setBadgeText:async o=>badges.push(o),setBadgeBackgroundColor:async()=>{}}};vm.runInNewContext(source,{chrome,ChatFlowWatchdog:W,URL,Date:class extends Date{static now(){return time}}});const req=(msg,id=1,senderUrl=url)=>new Promise(resolve=>message(msg,{tab:{id},frameId:0,url:senderUrl},resolve));return {db,reload,badges,req,tick:()=>alarm({name:'chatflow-watchdog'}),advance:n=>time+=n,current,otherTabs};}
test('actual worker alarm reloads once, keeps pending click, then waits for progress',async()=>{const h=harness();await h.req({type:'state-put',state:s});await h.req({type:'watch-pulse',pulse:{route:url,phase:'waiting',signature:'a',busy:false,safe:true}});h.advance(4*m);await h.tick();assert.deepEqual(h.reload,[1]);assert.equal(h.db['chatflow:1'].pending.clicked,true);h.advance(4*m);await h.tick();assert.deepEqual(h.reload,[1]);assert.equal(h.db['chatflow-watch:1'].status,'exhausted');await h.req({type:'watch-pulse',pulse:{route:url,phase:'waiting',signature:'b',busy:false,safe:true}});assert.equal(h.db['chatflow-watch:1'].recoveries,1);await h.req({type:'state-put',state:{...s,checkpoint:{at:123}}});await h.req({type:'watch-pulse',pulse:{route:url,phase:'waiting',signature:'c',busy:false,safe:true}});assert.equal(h.db['chatflow-watch:1'].recoveries,0);h.advance(4*m);await h.tick();assert.deepEqual(h.reload,[1,1]);});
test('worker disarms after manual stop even with stale pulse',async()=>{const h=harness();await h.req({type:'state-put',state:s});await h.req({type:'watch-pulse',pulse:{route:url,phase:'waiting',signature:'a',busy:false,safe:true}});await h.req({type:'state-put',state:{...s,phase:'paused'}});h.advance(5*m);await h.tick();assert.deepEqual(h.reload,[]);assert.equal(h.db['chatflow-watch:1'],undefined);});
test('worker checks route and protects busy page with fresh pulses',async()=>{const h=harness();await h.req({type:'state-put',state:s});await h.req({type:'watch-pulse',pulse:{route:url,phase:'waiting',signature:'a',busy:true,safe:true}});for(let i=0;i<32;i++){h.advance(m);await h.req({type:'watch-pulse',pulse:{route:url,phase:'waiting',signature:'a',busy:true,safe:true}});}await h.tick();assert.deepEqual(h.reload,[]);assert.equal(h.db['chatflow-watch:1'].status,'slow');});

// Adversarial alarms and multiple tabs (mocked Chrome runtime, real worker code).
test('audit: overlapping watchdog alarms cannot consume two reloads',async()=>{const h=harness();await h.req({type:'state-put',state:s});await h.req({type:'watch-pulse',pulse:{route:url,phase:'waiting',signature:'a',busy:false,safe:true}});h.advance(4*m);await Promise.all([h.tick(),h.tick(),h.tick()]);assert.deepEqual(h.reload,[1]);assert.equal(h.db['chatflow-watch:1'].recoveries,1);});
test('audit: two projects keep independent watchdog budgets and route guards',async()=>{const h=harness(),u2='https://chatgpt.com/g/g-p-other/c/d',s2={...s,owner:2,project:'g-p-other',chat:'d'};h.otherTabs.set(2,{url:u2,status:'complete'});await h.req({type:'state-put',state:s});await h.req({type:'state-put',state:s2},2,u2);for(const [id,u] of [[1,url],[2,u2]])await h.req({type:'watch-pulse',pulse:{route:u,phase:'waiting',signature:'a',busy:false,safe:true}},id,u);h.current.url=url+'-foreign';h.advance(4*m);await h.tick();assert.deepEqual(h.reload,[2]);assert.equal(h.db['chatflow-watch:1'].status,'route');assert.equal(h.db['chatflow-watch:2'].recoveries,1);h.current.url=url;await h.tick();assert.deepEqual(h.reload,[2,1]);assert.equal(h.db['chatflow-watch:1'].recoveries,1);});
// Network recovery: a dead renderer cannot indefinitely keep a stale offline flag.
test('offline browser never reloads even with stale healthy pulse',()=>assert.equal(W.decision(s,w,tab,now,false).status,'offline'));
check('fresh offline pulse defers reload',{net:'offline',lastSeen:now},'offline');
check('dead offline renderer may recover after browser reports online',{net:'offline'},'recover');
check('explicit connection lost: wait five minutes before reload',{net:'waiting',busy:true,lastSeen:now,progressAt:now-4*m},'ok');
check('explicit connection lost with no progress can recover after five minutes',{net:'waiting',busy:true,lastSeen:now,progressAt:now-6*m},'recover');
check('network error still protects draft',{net:'error',safe:false,lastSeen:now},'protected');
check('network recovery budget remains bounded',{net:'error',recoveries:1,lastSeen:now},'exhausted');
check('network verification can recover',{net:'verify',lastSeen:now},'recover');
check('network transfer still protected',{net:'error',phase:'rollover',lastSeen:now},'protected',{phase:'rollover',oldChat:'b'});
check('network recovery never retries known pre-click pending',{net:'error',phase:'sending',lastSeen:now},'protected',{phase:'sending',pending:{clicked:false}});
test('worker network pulse triggers only one reload and preserves confirmed command',async()=>{const h=harness();await h.req({type:'state-put',state:s});await h.req({type:'watch-pulse',pulse:{route:url,phase:'waiting',signature:'a',busy:true,safe:true,net:'waiting'}});for(let i=0;i<6;i++){h.advance(m);await h.req({type:'watch-pulse',pulse:{route:url,phase:'waiting',signature:'a',busy:true,safe:true,net:'waiting'}});}await h.tick();assert.deepEqual(h.reload,[1]);assert.equal(h.db['chatflow:1'].pending.confirmed,true);h.advance(6*m);await h.tick();assert.deepEqual(h.reload,[1]);});

// v0.4.0: retries require a fresh heartbeat from a reloaded page, not merely a timer.
const extended={...s,recoveryBudget:3};
test('v0.4: a fresh safe pulse permits the second recovery',()=>assert.equal(W.decision(extended,{...w,recoveries:1,recoveredAt:now-5*m,lastSeen:now},tab,now).status,'recover'));
test('v0.4: no second reload without a fresh pulse',()=>assert.equal(W.decision(extended,{...w,recoveries:1,recoveredAt:now-5*m,lastSeen:now-6*m},tab,now).status,'exhausted'));
test('v0.4: increasing grace after the second recovery',()=>assert.equal(W.decision(extended,{...w,recoveries:2,recoveredAt:now-10*m,lastSeen:now},tab,now).status,'reloaded'));
test('v0.4: third recovery after 15 min and a fresh pulse',()=>assert.equal(W.decision(extended,{...w,recoveries:2,recoveredAt:now-16*m,lastSeen:now},tab,now).status,'recover'));
test('v0.4: no fourth recovery',()=>assert.equal(W.decision(extended,{...w,recoveries:3,recoveredAt:now-16*m,lastSeen:now},tab,now).status,'exhausted'));
test('v0.4: ordinary-chat watchdog matches only its own conversation',()=>{const plain='https://chatgpt.com/c/abc',ss={...s,project:'standalone:abc',chat:'abc'};assert.equal(W.matches(ss,plain),true);assert.equal(W.matches(ss,'https://chatgpt.com/c/other'),false);assert.equal(W.matches(ss,url),false);assert.equal(W.decision(ss,{...w,route:plain},{url:plain,status:'complete'},now).status,'recover');});
test('v0.4: network outage still blocks all extended recovery attempts',()=>assert.equal(W.decision(extended,{...w,recoveries:1,recoveredAt:now-10*m,lastSeen:now},tab,now,false).status,'offline'));
test('v0.4: draft protection overrides extended recovery budget',()=>assert.equal(W.decision(extended,{...w,recoveries:1,recoveredAt:now-10*m,lastSeen:now,safe:false},tab,now).status,'protected'));
test('v0.4: worker recovers at most three times with fresh safe pulses',async()=>{const h=harness();await h.req({type:'state-put',state:extended});const pulse=()=>h.req({type:'watch-pulse',pulse:{route:url,phase:'waiting',signature:'a',busy:false,safe:true}});await pulse();h.advance(4*m);await h.tick();assert.deepEqual(h.reload,[1]);h.advance(m);await pulse();h.advance(4*m);await pulse();await h.tick();assert.deepEqual(h.reload,[1,1]);h.advance(m);await pulse();h.advance(15*m);await pulse();await h.tick();assert.deepEqual(h.reload,[1,1,1]);h.advance(20*m);await pulse();await h.tick();assert.deepEqual(h.reload,[1,1,1]);assert.equal(h.db['chatflow-watch:1'].status,'exhausted');});
check('project stall policy prevents early reload while renderer is responsive',{lastSeen:now,progressAt:now-5*m},'slow',{stallTransfer:true});
check('project stall policy keeps network recovery enabled',{lastSeen:now,progressAt:now-6*m,net:'waiting'},'recover',{stallTransfer:true});
test('configured live refresh actually reaches worker reload only after chosen threshold',async()=>{const h=harness();const configured={...extended,recoveryPolicy:{refresh:true,refreshMinutes:4,transfer:true,transferMinutes:10}};await h.req({type:'state-put',state:configured});const send=elapsed=>h.req({type:'watch-pulse',pulse:{route:url,phase:'waiting',signature:'a',busy:true,safe:true,awaiting:true,stallElapsed:elapsed}});await send(0);for(let i=1;i<=3;i++){h.advance(m);await send(i*m);await h.tick();assert.deepEqual(h.reload,[]);}h.advance(m);await send(4*m);await h.tick();assert.deepEqual(h.reload,[1]);assert.equal(h.db['chatflow:1'].pending.confirmed,true);for(let i=5;i<=10;i++){h.advance(m);await send(i*m);await h.tick();}assert.deepEqual(h.reload,[1]);});

// Network DOM churn must not starve the configured reload timer.
const config0618={...s,recoveryPolicy:{refresh:true,refreshMinutes:4,transfer:true,transferMinutes:10}};
const np=(net,signature)=>({route:url,phase:'waiting',signature,safe:true,busy:false,net});
test('0618 preserves recovery clock across waiting/error/verify and DOM churn',()=>{let p=W.accept(null,np('error','a'),now-5*m);p=W.accept(p,np('waiting','b'),now-2*m);p=W.accept(p,np('verify','c'),now);assert.equal(W.decision(config0618,p,tab,now).status,'recover');});
test('0618 fresh independent outage starts a new clock',()=>{let p=W.accept(null,np('error','a'),now-20*m);p=W.accept(p,np('','b'),now-m);p=W.accept(p,np('error','c'),now);assert.equal(W.decision(config0618,p,tab,now).status,'ok');});
test('0618 offline time cannot trigger immediate reload on reconnect',()=>{let p=W.accept(null,np('error','a'),now-20*m);p=W.accept(p,np('offline','b'),now-15*m);p=W.accept(p,np('verify','c'),now);assert.equal(W.decision(config0618,p,tab,now).status,'ok');});
test('0618 churn cannot override protection for uncertain click',()=>{let p=W.accept(null,np('error','a'),now-5*m);p=W.accept(p,np('verify','c'),now);assert.equal(W.decision({...config0618,pending:{confirmed:false,clicked:true}},p,tab,now).status,'protected');});
