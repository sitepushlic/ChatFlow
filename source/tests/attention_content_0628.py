"""Exercise the global attention banner in the actual content UI, using local DOM and a mocked Chrome message channel."""
from pathlib import Path
fixture=Path(__file__).with_name('mixed_layout_test.py')
exec(compile(fixture.read_text().split('with sync_playwright() as p:')[0],str(fixture),'exec'))
INJECT=INJECT.replace('seq:0,path:', 'seq:0,attention:{count:2,unconfirmed:1},dashboardOpened:0,path:').replace('runtime:{sendMessage:', "runtime:{id:'fixture',onMessage:{addListener:f=>window.__attentionMessage=(value)=>f({type:'attention-update',value},{id:'fixture'},()=>{})},sendMessage:").replace("if(m.type==='recovery-get')", "if(m.type==='attention-get')return {ok:true,value:t.attention};if(m.type==='open-dashboard'){t.dashboardOpened++;return {ok:true};}if(m.type==='recovery-get')")
with sync_playwright() as pw:
 browser=pw.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox']);page,panel=setup(browser,2);tick(page,12)
 button=panel.locator('#globalAttention');assert button.is_visible() and '2 чат' in button.inner_text() and 'не подтверждены: 1' in button.inner_text(),button.inner_text();assert '2' in panel.locator('#dashboardOpen').inner_text();print('PASS: idle chat shows two remote issues and native channel failure',flush=True)
 button.click();assert state(page)['dashboardOpened']==1;print('PASS: global indicator opens central dashboard without changing active chat',flush=True)
 page.evaluate('window.__attentionMessage({count:3,unconfirmed:0})');assert '3 чат' in button.inner_text();print('PASS: broadcast updates active chat indicator',flush=True)
 panel.locator('#min').click();assert panel.locator('#launcher').is_visible() and '3' in panel.locator('#launcher').inner_text();print('PASS: collapsed panel still shows attention count',flush=True)
 page.evaluate('window.__attentionMessage({count:0,unconfirmed:0})');assert panel.locator('#launcher').inner_text()=='CF';panel.locator('#launcher').click();assert not button.is_visible();print('PASS: all-clear removes issue banner and count',flush=True)
 assert not state(page)['sends'] and not state(page)['navigation'];browser.close();print('RESULT 5/5 PASS',flush=True)
