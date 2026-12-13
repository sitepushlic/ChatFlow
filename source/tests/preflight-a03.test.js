const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const {test} = require('node:test');

const source = readFileSync(process.env.CHATFLOW_BASELINE_CONTENT || join(__dirname, '../extension/content.js'), 'utf8');
const code = source.slice(source.indexOf('function unsentCheckpoint('), source.indexOf('function setPhase(', source.indexOf('function unsentCheckpoint(')));

function fixture() {
  const phase = 'sending';
  const route = '/g/g-p-fixture/c/chat';
  const pending = {kind: 'work', text: 'Proceed', clicked: true, draftWritten: true, users: 3, assist: 3, userId: 'u3', answerId: 'a3', tailUser: 'Request', tailAnswer: 'Answer', route};
  const editor = {text: pending.text, contains() { return false; }};
  const button = {};
  const signals = [];
  const ctx = vm.createContext({
    Date, Math, location: {pathname: route, href: 'https://chatgpt.com' + route},
    document: {activeElement: editor}, C: {fingerprint: x => x, limit: a => a === 'quota', contextNotice: () => false, interruption: () => false, workRouteWait: () => null},
    s: {pending, phase}, editor, button, pending, approvedDraft: null,
    completionWait: null, emptySince: null, stableKey: null,
    composer: () => editor, safetyEvidence: () => false, completedTerminal: () => false,
    safeRoute: () => route, networkSignal: () => false,
    hasSelectedPlugin: () => false, hasAttachments: () => false, hasDraft: e => !!e.text,
    ownDraft: () => false, blockingDialog: () => false, draftMatches: (e, t) => e.text === t,
    sendButton: () => button, canSend: b => b === button,
    diagnostic: (event, x, detail) => signals.push({event, detail, clickIntent: pending.clicked}),
    halt: reason => {ctx.s.phase = 'paused'; ctx.s.reason = reason; delete ctx.s.pending;},
    setPhase: (phase, reason) => Object.assign(ctx.s, {phase, reason}), event: () => {},
    x: {users: 3, assist: 3, userId: 'u3', answerId: 'a3', user: 'Request', answer: 'Answer'}
  });
  vm.runInContext(code, ctx);
  return {ctx, pending, signals, run: (alert = '') => vm.runInContext(`preflight(pending, editor, x, ${JSON.stringify(alert)}, "click", button)`, ctx)};
}

test('F33: transcript disappears at durable click intent', () => {
  const {ctx, pending, signals, run} = fixture();
  Object.assign(ctx.x, {users: 0, assist: 0, user: '', answer: ''});
  run();
  assert.equal(pending.clicked, false);
  assert.equal(ctx.s.phase, 'active');
  assert.equal(ctx.s.retryDraft.text, 'Proceed');
  assert.equal(ctx.s.retryDraft.answerId, 'a3');
  assert.equal(ctx.s.pending, undefined);
  assert.deepEqual(signals, [{event: 'preflight-retry', detail: 'tail-missing', clickIntent: false}]);
});

test('F33: partial hydration holds without granting a click', () => {
  const {ctx, run} = fixture();
  Object.assign(ctx.x, {assist: 0, answer: ''});
  run();
  assert.equal(ctx.s.retryDraft.userId, 'u3');
});

test('F33: changed draft and quota are distinct terminal guards', () => {
  for (const [alert, draft, detail] of [['', 'Other draft', 'draft-changed'], ['quota', 'Proceed', 'quota']]) {
    const {ctx, pending, signals, run} = fixture();
    ctx.editor.text = draft;
    run(alert);
    assert.equal(ctx.s.phase, detail==='quota'?'active':'paused');
    if(detail==='quota')assert.equal(ctx.s.retryDraft.text,'Proceed');else assert.equal(ctx.s.retryDraft,undefined);
    assert.equal(ctx.editor.text, draft);
    assert.equal(pending.clicked, false);
    assert.equal(signals[0].detail, detail);
  }
});

test('F33: changed tail does not become an authorized retry', () => {
  const {ctx, signals, run} = fixture();
  ctx.x.userId = 'different';
  run();
  assert.equal(ctx.s.phase, 'paused');
  assert.equal(ctx.s.retryDraft, undefined);
  assert.equal(signals[0].detail, 'tail-changed');
});

test('F33: same confirmed context and exact draft passes preflight', () => {
  const {run} = fixture();
  assert.equal(run(), 'ready');
});
