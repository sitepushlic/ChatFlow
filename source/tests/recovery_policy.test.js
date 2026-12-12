const test=require('node:test'),assert=require('node:assert/strict');
const W=require('../extension/watchdog'),m=60000,now=200*m,url='https://chatgpt.com/g/g-p-p/c/a';
const state={project:'g-p-p',chat:'a',phase:'waiting',pending:{confirmed:true},recoveryBudget:3,recoveryPolicy:{refresh:true,refreshMinutes:10,transfer:true,transferMinutes:30}};
const w={route:url,phase:'waiting',safe:true,busy:true,awaiting:true,lastSeen:now,progressAt:now-10*m,stallElapsed:10*m,recoveries:0};
function check(name,expected,wp={},cfg={},sp={},tab={url,status:'complete'}){test(name,()=>assert.equal(W.decision({...state,...sp,recoveryPolicy:{...state.recoveryPolicy,...cfg}},{...w,...wp},tab,now).status,expected));}
check('configured refresh waits for exact chosen threshold','ok',{stallElapsed:9*m});
check('configured refresh works inside project at ten minutes','recover');
check('configured refresh does not fire before custom 17 minutes','ok',{}, {refreshMinutes:17});
check('configured refresh disabled even when stalled','slow',{}, {refresh:false});
check('transfer priority when both timers equal','slow',{}, {transferMinutes:10});
check('transfer priority when deadline earlier than refresh','slow',{}, {transferMinutes:5});
check('no repeated live reload before transfer','slow',{recoveries:1,recoveredAt:now-11*m});
check('refresh only mode can use remaining bounded retry','recover',{recoveries:1,recoveredAt:now-11*m},{transfer:false});
check('draft blocks reload','protected',{safe:false});
check('completed response does not trigger live reload','ok',{awaiting:false});
check('unconfirmed sending cannot refresh','protected',{phase:'sending'},{},{phase:'sending'});
check('refresh delay for dead renderer uses selected threshold','ok',{lastSeen:now-9*m});
check('dead renderer reload allowed at threshold','recover',{lastSeen:now-10*m});
check('ordinary chat can refresh', 'recover',{route:'https://chatgpt.com/c/a'},{},{project:'standalone:a'},{url:'https://chatgpt.com/c/a',status:'complete'});
