"""Local Chromium: same-ID final fragments; no ChatGPT account or requests."""
from pathlib import Path
import os, sys
fixture = Path(__file__).with_name('network_recovery_test.py')
exec(compile(fixture.read_text().split('cases=[offline_before')[0], str(fixture), 'exec'))
if len(sys.argv) > 1:
    CONTENT = Path(sys.argv[1]).read_text()

def fragments(page, first, final, legacy=False):
    page.evaluate("""([first,final,legacy])=>{
      window.__finish(first);
      const messages=document.querySelector('#messages');
      const original=messages.lastElementChild;
      const second=original.cloneNode(true);
      second.querySelector('p').textContent=final;
      if(legacy){
        original.dataset.messageAuthorRole='assistant';
        original.dataset.messageId=original.querySelector('[data-dil-response]').dataset.dilMessageId;
      }
      messages.append(second);
    }""", [first, final, legacy])

def terminal(page, panel, first, final, expected, legacy=False):
    fragments(page, first, final, legacy)
    tick(page, 25)
    t = state(page)
    assert len(t['sends']) == 1 and not t['navigation'], (len(t['sends']), t['navigation'])
    assert t['state']['terminalStop']['status'] == expected, t['state'].get('reason')
    assert t['state']['round'] == 4, t['state']['round']

def continuation(page, panel):
    fragments(page, 'Описание пройденного шага.', 'CONTINUE')
    tick(page, 25)
    t = state(page)
    assert len(t['sends']) == 2 and not t['navigation'] and t['state']['round'] == 4, t
    assert t['state']['checkpoint']['status'] == 'CONTINUE', t['state']['checkpoint']

cases = [
    ('final NEED_USER with a preceding prose fragment', lambda p, q: terminal(p, q, 'Task summary', 'NEED_USER', 'NEED_USER')),
    ('hybrid DOM with final DONE', lambda p, q: terminal(p, q, 'Task summary', 'DONE', 'DONE', True)),
    ('leading BLOCKED preserved before trailing prose', lambda p, q: terminal(p, q, 'BLOCKED', 'The output ends here.', 'BLOCKED')),
    ('final CONTINUE advances one round', continuation),
]
with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=os.environ.get('CHATFLOW_CHROMIUM', '/usr/bin/chromium'), headless=True, args=['--no-sandbox'])
    failed = 0
    for name, scenario in cases:
        page, panel = setup(browser, 3)
        try:
            begin(page, panel)
            scenario(page, panel)
            print('PASS', name, flush=True)
        except Exception as error:
            failed += 1
            print('FAIL', name, str(error)[:350], flush=True)
        finally:
            page.close()
    browser.close()
    print(f'RESULT {len(cases)-failed}/{len(cases)} PASS')
    raise SystemExit(bool(failed))
