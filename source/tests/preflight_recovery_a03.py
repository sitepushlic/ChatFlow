"""Inject failures during durable click intent on a local Chromium DOM fixture."""
from pathlib import Path
import os
import sys

fixture = Path(__file__).with_name('mixed_layout_test.py')
exec(compile(fixture.read_text().split('with sync_playwright() as p:')[0], str(fixture), 'exec'))
if baseline := os.environ.get('CHATFLOW_BASELINE_CONTENT'):
    CONTENT = Path(baseline).read_text()
INJECT = INJECT.replace('now:0,state:null', 'signals:[],now:0,state:null')
marker = 't.state=JSON.parse(JSON.stringify(m.state));return {ok:true};'
assert marker in INJECT
INJECT = INJECT.replace(marker, '''t.state=JSON.parse(JSON.stringify(m.state));
  if(t.fault && m.state.pending?.clicked && !t.faultSeen){
    t.faultSeen=true;
    if(t.fault==='tail' || t.fault==='answers'){
      window.__removed=[...document.querySelector('#messages').children].filter(n=>t.fault==='tail'||n.querySelector('[data-dil-response]'));
      document.querySelectorAll('#messages>div').forEach(n=>{if(window.__removed.includes(n))n.style.display='none'});
    }
    if(t.fault==='draft')document.querySelector('#prompt-textarea').textContent='Личный черновик';
    if(t.fault==='quota'){
      const a=document.createElement('div');a.setAttribute('role','alert');a.textContent='Достигнут лимит сообщений';document.body.append(a);
    }
  }
  return {ok:true};''')
INJECT = INJECT.replace("if(m.type==='state-put')", "if(m.type==='diagnostic-event'){t.signals.push(m.data);return {ok:true};}if(m.type==='state-put')")

def run(page, panel, fault):
    if fault == 'two-buttons':
        page.evaluate("""()=>{const b=document.querySelector('#composer-submit-button').cloneNode(true);b.removeAttribute('id');b.disabled=true;document.querySelector('form').append(b)}""")
    else:
        page.evaluate('fault=>window.__test.fault=fault', fault)
    start(panel)
    tick(page, 25)
    t = state(page)
    assert not t['sends'], (fault, t['sends'])
    if fault in ('tail', 'answers', 'two-buttons'):
        assert t['state']['retryDraft']['text'] == WORK, t['state'].get('reason')
        assert not t['state'].get('uncertain'), t['state'].get('uncertain')
        page.evaluate("""()=>{if(window.__removed)window.__removed.forEach(n=>n.style.display='');else document.querySelector('form button[disabled]').remove()}""")
        tick(page, 40)
        t = state(page)
        assert [x['text'] for x in t['sends']] == [WORK], t['state'].get('reason')
        assert t['state']['pending']['confirmed'], t['state'].get('reason')
        assert sum(d['code'] == 'work-click' and d['clickInvoked'] for d in t['signals']) == 1
    else:
        assert t['state']['phase'] == 'paused', t['state'].get('reason')
        assert not t['state'].get('uncertain'), t['state'].get('uncertain')
        if fault == 'draft':
            assert page.locator('#prompt-textarea').text_content() == 'Личный черновик'
        assert any(d['code']=='preflight-rejected' and d['detail']==('draft-changed' if fault=='draft' else 'quota') and not d['clickInvoked'] for d in t['signals'])

cases = ('tail', 'answers', 'two-buttons', 'draft', 'quota')
with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.environ.get('CHATFLOW_CHROMIUM', '/usr/bin/chromium'), headless=True, args=['--no-sandbox'])
    passed = 0
    for case in cases:
        page, panel = setup(browser, 3)
        try:
            run(page, panel, case)
            passed += 1
            print(f'PASS {case}', flush=True)
        except Exception as exc:
            print(f'FAIL {case}: {type(exc).__name__} {exc}', flush=True)
        finally:
            page.close()
    browser.close()
    print(f'RESULT {passed}/{len(cases)} PASS')
    sys.exit(0 if passed == len(cases) else 1)
