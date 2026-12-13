const {test} = require('node:test');
const assert = require('node:assert/strict');
const C = require('../extension/core');
const origin = 'https://chatgpt.com';
const chat = origin + '/g/g-p-one/c/chat-1';
const st = {
 armed:true,
 phase:'waiting',
 project:'g-p-one',
 chat:'chat-1',
 pending:{kind:'work',clicked:true,confirmed:true},
};

test('transient project route keeps original checkpoint rather than accepting an unidentified path', () => {
 assert.deepEqual(C.workRouteWait(st, origin+'/g/loading-conversation'), {kind:'loading-route',target:chat});
 assert.equal(C.workRouteWait(st, chat), null);
});

test('same-project landing retains the run until the original chat returns', () => {
 assert.deepEqual(C.workRouteWait(st, origin+'/g/g-p-one/project'), {kind:'loading-route',target:chat});
 assert.equal(C.workRouteWait(st, origin+'/g/g-p-other/project'), null);
});

test('exact root hold preserves a standalone chat', () => {
 const standalone = {...st, project:'standalone:chat-1'};
 assert.deepEqual(C.workRouteWait(standalone, origin+'/'), {kind:'loading-root',target:origin+'/c/chat-1'});
 assert.equal(C.workRouteWait(standalone, origin+'/c/other'), null);
});

test('confirmed transfer can wait at an unidentified route without dropping the new chat', () => {
 const transferred = {...st,pending:{...st.pending,kind:'resume'}};
 assert.deepEqual(C.workRouteWait(transferred, origin+'/'), {kind:'loading-root',target:chat});
 assert.equal(C.workRouteWait({...transferred,pending:{...transferred.pending,confirmed:false}}, origin+'/'), null);
});

test('managed checkpoint hold requires original scope and does not permit alias adoption', () => {
 const managed = {...st,contextRun:{enabled:true,project:st.project}};
 assert.deepEqual(C.workRouteWait(managed, origin+'/'), {kind:'loading-root',target:chat});
 assert.equal(C.workRouteWait(managed, origin+'/c/chat-1'), null);
});

test('unidentified routes cannot establish a fresh run or recover a foreign destination', () => {
 assert.equal(C.workRouteWait({...st,armed:false}, origin+'/'), null);
 assert.equal(C.workRouteWait({...st,chat:null}, origin+'/'), null);
 assert.equal(C.workRouteWait(st, origin+'/g/g-p-one/c/other'), null);
 assert.equal(C.workRouteWait(st, 'https://example.com/'), null);
 assert.equal(C.workRouteWait(st, origin+'/settings'), null);
});
