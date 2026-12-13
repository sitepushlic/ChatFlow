"""Role A06: fault-injected local Chromium settings and popup regressions."""
from pathlib import Path
import os

fixture = Path(__file__).with_name('durable_preferences_browser_test.py')
exec(compile(fixture.read_text().split('with sync_playwright() as pw:')[0], str(fixture), 'exec'))
if os.environ.get('CHATFLOW_BASELINE_CONTENT'):
    CONTENT = Path(os.environ['CHATFLOW_BASELINE_CONTENT']).read_text()
code = code.replace("if(m.type==='recovery-save'){", "if(m.type==='recovery-save'){if(t.failWrites>0){t.failWrites--;return {ok:false};}")
popup = Path(os.environ.get('CHATFLOW_BASELINE_POPUP') or EXT / 'popup.js').read_text()
html = (EXT / 'popup.html').read_text().replace('<script src="popup.js"></script>', '')


def settings(browser, field, value, saved_value, immediate_start):
    page, panel = setup_pref(browser, 3, {OLD: PREF})
    show(panel)
    page.evaluate('window.__test.failWrites=1')
    panel.locator(field).fill(str(value))
    panel.locator(field).press('Tab')
    panel.locator('#recoveryStatus').filter(has_text='не записаны').wait_for(timeout=1000) if not os.environ.get('CHATFLOW_BASELINE_CONTENT') else None
    assert state(page)['prefs'][OLD] == PREF, 'failed write unexpectedly changed durable preferences'
    if immediate_start:
        start(panel)
    tick(page, 25)
    assert saved_value(state(page)['prefs'][OLD]) == value, state(page)['prefs']
    t = state(page)
    if immediate_start:
        assert len(t['sends']) == 1 and t['sends'][0]['text'] == value, t['sends']
    else:
        assert not t['sends']
    page.close()


def dashboard(browser):
    page = browser.new_page()
    page.set_content(html)
    page.evaluate('''() => {
      const timeout = window.setTimeout, interval = window.setInterval;
      window.setTimeout = (fn, delay) => timeout(fn, delay === 4000 ? 50 : delay);
      window.setInterval = (fn, delay) => interval(fn, delay === 5000 ? 90 : delay);
      let attempted = false;
      window.reads = 0;
      const tab = {id: 1, title: 'Fixture', active: true, url:'https://chatgpt.com/c/demo'};
      window.chrome = {
        storage:{session:{get:()=>++window.reads===1 ? new Promise(()=>{}) : Promise.resolve({'chatflow:1':{phase:'idle'}})}},
        tabs:{query: async()=>[tab]},
        runtime:{sendMessage:async m=>{
          if(m.type==='availability-set'){
            attempted = true;
            return new Promise(()=>{});
          }
          if(m.type==='availability-get')return {ok:true,value:{enabled:!attempted, rev:Number(attempted)}};
        }}
      };
    }''')
    page.evaluate(popup)
    page.get_by_role('button', name='Выключить ChatFlow').click()
    page.locator('#activationStatus').filter(has_text='ChatFlow выключен').wait_for(timeout=1500)
    assert page.locator('#toggleExtension').is_enabled()
    page.locator('article').filter(has_text='Fixture').wait_for(timeout=1500)
    assert page.evaluate('reads') >= 2
    page.close()


cases = {
    'command write failure then immediate Start': lambda browser: settings(browser, '#workPrompt', 'Точная новая команда', lambda prefs: prefs['preferences']['work'], True),
    'timer write failure retries without sending': lambda browser: settings(browser, '#transferMinutes', 44, lambda prefs: prefs['value']['transferMinutes'], False),
    'hung availability write and dashboard read recover': dashboard,
}
with sync_playwright() as playwright:
    browser = playwright.chromium.launch(executable_path=os.environ.get('CHATFLOW_CHROMIUM', '/usr/bin/chromium'), args=['--no-sandbox'], headless=True)
    failures = 0
    for name, run in cases.items():
        try:
            run(browser)
            print('PASS ' + name, flush=True)
        except Exception as error:
            failures += 1
            print(f'FAIL {name}: {error}', flush=True)
    browser.close()
    print(f'RESULT {len(cases)-failures}/{len(cases)} PASS', flush=True)
    raise SystemExit(bool(failures))
