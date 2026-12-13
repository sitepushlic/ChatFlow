const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const test = require('node:test');
const C = require('../extension/core.js');

const content = readFileSync(process.env.CHATFLOW_CONTENT_TEST || join(__dirname, '../extension/content.js'), 'utf8');
const read = (start, end) => content.slice(content.indexOf(start), content.indexOf(end));
const ordered = (key, text, id = '', parent = null) => ({
  key, text, parentElement: parent,
  contains(other) { return other === this || this.containsChild(other?.parentElement); },
  containsChild(other) { return !!other && this.contains(other); },
  getAttribute(attribute) { return attribute === 'data-dil-message-id' ? id : ''; }
});
const harness = vm.runInNewContext(`
  ${read('function answerText(', '// User bubble structure')}
  ${read('function mergeRoles(', 'function feedbackReplies(')}
  ${read('function completedTurns(', 'function snap(')}
  ({answerText, mergeRoles, observedReplies, completedTurns});
`, {
  actualClosest: () => null,
  historyAllowed: () => true,
  hasContent: node => !!node.text,
  plainAnswerText: node => node?.text || '',
  contentMedia: () => [],
  follows: (first, second) => first.key < second.key,
  C
});

function group(nodes, users = [], role = []) {
  const observed = harness.observedReplies({querySelectorAll: () => nodes}, users);
  return harness.mergeRoles(role, observed);
}

test('split final NEED_USER is recognized as one turn', () => {
  const user = {key: ordered(0, 'request'), id: 'user'};
  const replies = group([ordered(1, 'Summary', 'a'), ordered(2, 'NEED_USER', 'a')], [user]);
  assert.equal(replies.length, 1);
  assert.equal(harness.completedTurns([user], replies, false).length, 1);
  assert.equal(C.stopStatus(harness.answerText(replies[0])), 'NEED_USER');
});

test('same message final status survives legacy role mirror', () => {
  const first = ordered(2, 'Summary', 'a', ordered(1, 'Summary'));
  const mirror = {node: first.parentElement, key: first.parentElement, id: 'a', hasText: true};
  const replies = group([first, ordered(3, 'DONE', 'a')], [], [mirror]);
  assert.equal(replies.length, 1);
  assert.equal(C.stopStatus(harness.answerText(replies[0])), 'DONE');
});

test('terminal leading fragment remains visible with trailing prose', () => {
  const replies = group([ordered(1, 'BLOCKED', 'a'), ordered(2, 'Trailing prose', 'a')]);
  assert.equal(C.stopStatus(harness.answerText(replies[0])), 'BLOCKED');
});

test('same-text fragment duplicate does not change recognized content', () => {
  const replies = group([ordered(1, 'Summary\nCONTINUE', 'a'), ordered(2, 'Summary\nCONTINUE', 'a')]);
  assert.equal(harness.answerText(replies[0]), 'Summary\nCONTINUE');
});

test('duplicate stable ID across different requests cannot donate content', () => {
  const users = [{key: ordered(0, 'original')}, {key: ordered(2, 'distinct')}];
  const replies = group([ordered(1, 'Original answer', 'a'), ordered(3, 'NEED_USER', 'a')], users);
  assert.equal(replies.length, 1);
  assert.equal(harness.answerText(replies[0]), 'Original answer');
  assert.equal(harness.completedTurns(users, replies, false).length, 1);
});

test('manual history recount gets exactly one retry after a transient scan failure', () => {
  const failHistory = read('function failHistory(', 'function beginRestore(');
  const h = vm.runInNewContext(`
    let historyManualKey='/c/test', historyScan={}, historyRestoring={}, historyRetryCount=0;
    let historyDeadline=Date.now()+60000, historyFailed=null, historyRetryAt=0;
    let historyManualDraft={chat:'test'}, historyAnchor={}, s={};
    const HISTORY_MAX_RETRIES=1;
    ${failHistory}
    ({failHistory, get state(){return {historyManualKey,historyRetryCount,historyFailed,historyRetryAt,historyManualDraft,historyAnchor,reason:s.reason}}})
  `, {Date, currentChatKey:()=>'/c/test', persist(){}, render(){}});
  assert.equal(h.failHistory({canonical:'/c/test'}, 'Контейнер истории изменился.'), false);
  assert.equal(h.state.historyRetryCount, 1);
  assert.equal(h.state.historyFailed, '/c/test');
  assert.match(h.state.reason, /Одна повторная попытка/);
  assert.equal(h.failHistory({canonical:'/c/test'}, 'Контейнер истории изменился.'), false);
  assert.equal(h.state.historyManualKey, null);
  assert.equal(h.state.historyFailed, null);
  assert.match(h.state.reason, /Пересчёт остановлен/);
});
