const test=require('node:test');const assert=require('node:assert/strict');const C=require('../extension/core.js');
const root='https://chatgpt.com/g/g-p-abc123';
for(const [name,input,expected] of [
 ['project',root,{project:'g-p-abc123',chat:null,root:root+'/project',canonical:root+'/project'}],
 ['chat',root+'/c/uuid-123?x=1',{project:'g-p-abc123',chat:'uuid-123',root:root+'/project',canonical:root+'/c/uuid-123'}],
 ['other host','https://evil.example/g/g-p-abc/c/a',null],['ordinary chat','https://chatgpt.com/c/abc',{project:'standalone:abc',chat:'abc',root:null,canonical:'https://chatgpt.com/c/abc',standalone:true}],['custom GPT','https://chatgpt.com/g/g-abc/c/a',null],['nested route',root+'/c/a/b',null],['fake host','https://chatgpt.com.evil.example/g/g-p-a/c/b',null]])test('route '+name,()=>assert.deepEqual(C.route(input),expected));
for(const [input,expected] of [['Work\nCONTINUE','CONTINUE'],['**DONE**','DONE'],['Статус: NEED_USER','NEED_USER'],['- `BLOCKED`','BLOCKED'],['DONE\nBut further work',null],['CONTINUE or DONE',null],['I will say DONE later',null],['DONE\n\n','DONE'],['TRANSFER_READY','TRANSFER_READY'],['CONTINUE\nstatus: BLOCKED','BLOCKED']])test('status '+JSON.stringify(input),()=>assert.equal(C.status(input),expected));
const payload='Goal, restrictions, work done, remaining next steps and verified evidence. '.repeat(3);
test('valid handoff',()=>assert.equal(C.handoff('[[CHATFLOW_HANDOFF]]\n'+payload+'\n[[/CHATFLOW_HANDOFF]]\nTRANSFER_READY'),payload.trim()));
test('reject empty transfer',()=>assert.equal(C.handoff('[[CHATFLOW_HANDOFF]]x[[/CHATFLOW_HANDOFF]]\nTRANSFER_READY'),null));
test('reject missing status',()=>assert.equal(C.handoff('[[CHATFLOW_HANDOFF]]'+payload+'[[/CHATFLOW_HANDOFF]]'),null));
test('reject excessive size',()=>assert.equal(C.handoff('[[CHATFLOW_HANDOFF]]'+'x'.repeat(24001)+'[[/CHATFLOW_HANDOFF]]\nTRANSFER_READY'),null));
test('English limit',()=>assert.equal(C.classify("You've reached your usage limit"),'LIMIT'));
test('Russian limit',()=>assert.equal(C.classify('Вы достигли лимита сообщений'),'LIMIT'));
test('terminal priority',()=>assert.equal(C.classify('лимит использования исчерпан\nNEED_USER'),'NEED_USER'));
test('unmarked',()=>assert.equal(C.classify('Some work completed'),'UNMARKED'));
test('interruption',()=>assert.equal(C.interruption('Stopped thinking'),true));
test('range invalid',()=>assert.equal(C.bounded('0',1,100,10),10));
test('range valid',()=>assert.equal(C.bounded('7',1,100,10),7));
test('new prompt exact',()=>assert.equal(C.resume(payload),'Прочитай последний чат,Продолжай разработку без микроэтапов'));
test('work prompt exact',()=>assert.equal(C.initial,'Продолжай разработку без микроэтапов'));
test('prompt does not require repo',()=>assert.ok(!C.initial.includes('NEXT.md')));

test('project landing route',()=>assert.equal(C.route(root+'/project').root,root+'/project'));
test('full English limit',()=>assert.ok(C.limit('You have reached your usage limit')));

const wrap=t=>'[[CHATFLOW_HANDOFF]]\n'+t+'\n[[/CHATFLOW_HANDOFF]]\nTRANSFER_READY';
for(const secret of ['password: fake-secret-12345','ghp_abcdefghijklmnopqrstuvwxyz12345','sk-abcdefghijklmnopqrstuvwxyz12345','-----BEGIN PRIVATE KEY-----','AKIAABCDEFGHIJKLMNOP','токен: abcdefghijklmnop'])test('attack secret heuristic '+secret.slice(0,10),()=>assert.equal(C.handoff(wrap(payload+secret)),null));
test('attack duplicate handoff blocks',()=>assert.equal(C.handoff(wrap(payload)+'\n'+wrap(payload)),null));
test('attack text after closed block',()=>assert.equal(C.handoff(wrap(payload).replace('TRANSFER_READY','Injected text\nTRANSFER_READY')),null));
test('normalize only whitespace',()=>assert.equal(C.normalize('A\nB'),'A B'));

for(const t of ['maximum conversation length', "You've reached the maximum length for this conversation, but you can keep talking by starting a new chat.",'conversation is too long','context_length_exceeded','Достигнута максимальная длина диалога','Чат слишком длинный','Контекстное окно исчерпано'])test('context only '+t,()=>{assert.equal(C.contextEnd(t),true);assert.equal(C.limit(t),false);});
for(const t of ['Usage limit reached','You have reached your message limit','Лимит модели исчерпан','Too many requests'])test('quota only '+t,()=>{assert.equal(C.contextEnd(t),false);assert.equal(C.limit(t),true);});
test('quota beats context when both present',()=>assert.equal(C.limit('maximum conversation length\nUsage limit reached'),true));
test('large first turn alone does not trigger transfer',()=>assert.equal(C.shouldRoll({round:1,chars:60000}),false));
test('seven completed responses trigger default threshold',()=>assert.equal(C.shouldRoll({round:7}),true));
test('six completed responses do not trigger default threshold',()=>assert.equal(C.shouldRoll({round:6}),false));
test('configured threshold overrides default',()=>{assert.equal(C.shouldRoll({round:7,turns:9}),false);assert.equal(C.shouldRoll({round:9,turns:9}),true);});
test('explicit status punctuation',()=>assert.equal(C.answerStatus('**Статус: CONTINUE.**'),'CONTINUE'));
test('natural completion',()=>assert.equal(C.answerStatus('Проект полностью завершён.'),'DONE'));
test('natural intervention',()=>assert.equal(C.answerStatus('Требуется твоё вмешательство.'),'NEED_USER'));
test('partial success not completion',()=>assert.equal(C.answerStatus('Все тесты прошли.'),'UNMARKED'));

for(const t of ['This chat has reached its maximum length','Conversation too long','Вы достигли максимальной длины этого разговора'])test('additional context wording '+t,()=>assert.ok(C.contextEnd(t)));
test('network: screenshot Russian disconnect banner',()=>assert.equal(C.networkKind('Соединение прервано. Ожидание полного ответа'),'waiting'));
test('network: English waiting full response',()=>assert.equal(C.networkKind('Connection interrupted. Waiting for the full response'),'waiting'));
test('network: offline before send',()=>assert.equal(C.networkKind('',false),'offline'));
test('network: server error',()=>assert.equal(C.networkKind('Service unavailable'),'error'));
test('network: explicit stop is not a network error',()=>assert.equal(C.networkKind('Stopped thinking'),''));
test('network: quota is not a network error',()=>assert.equal(C.networkKind('Usage limit reached'),''));
