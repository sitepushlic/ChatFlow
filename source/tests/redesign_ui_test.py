"""Visual and interaction smoke tests on local Chromium fixtures, not a live account."""
from pathlib import Path
fixture=Path(__file__).with_name('mixed_layout_test.py')
exec(compile(fixture.read_text().split('with sync_playwright() as p:')[0],str(fixture),'exec'))
with sync_playwright() as p:
 browser=p.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox'])
 page=browser.new_page();page.set_content(HTML);page.evaluate(CORE);fixture_source=INJECT.replace("if(m.type==='context-get')","if(m.type==='open-dashboard'){t.dashboardOpened=(t.dashboardOpened||0)+1;return {ok:true};}if(m.type==='context-get')");page.evaluate(fixture_source,{'source':CONTENT,'prior':3,'mode':'normal'});panel=page.locator('#chatflow-host');panel.locator('#start').wait_for();page.emulate_media(color_scheme='dark')
 assert panel.locator('#start').is_visible() and panel.locator('#roll').is_visible() and panel.locator('#new').is_visible()
 assert not panel.locator('#contextCard').is_visible() and not panel.locator('#workPrompt').is_visible() and not panel.locator('#log').is_visible()
 panel.locator('section').screenshot(path=str(EXT.parent/'previews'/'panel_0.6.0_dark.png'))
 print('PASS: primary controls visible and advanced controls collapsed')
 panel.locator('#dashboardOpen').click();assert state(page)['dashboardOpened']==1 and not state(page)['sends'];print('PASS: explicit dashboard button opens the overview without starting work')
 panel.locator('#settings > summary').click();panel.locator('#contextDetails summary').click();assert panel.locator('#contextCard').is_visible();assert not panel.locator('#contextEnabled').is_checked();assert panel.locator('#contextCard').input_value()=='';panel.locator('#contextDetails summary').click();panel.locator('#settings > summary').click()
 print('PASS: optional card remains off by default')
 panel.locator('#min').click();assert not panel.locator('#start').is_visible();panel.locator('#launcher').click();assert panel.locator('#start').is_visible()
 print('PASS: minimize and restore')
 page.emulate_media(color_scheme='light');panel.locator('section').screenshot(path=str(EXT.parent/'previews'/'panel_0.6.0_light.png'))
 page.set_viewport_size({'width':360,'height':500});rect=panel.locator('section').bounding_box();assert rect['x']>=0 and rect['x']+rect['width']<=360 and rect['y']>=0 and rect['y']+rect['height']<=500
 print('PASS: narrow viewport fits with internal scrolling')
 page.set_viewport_size({'width':1280,'height':900});start(panel);tick(page,25);assert panel.locator('#start').is_disabled() and panel.locator('#stop').is_enabled();panel.locator('#stop').click();tick(page,25);assert state(page)['state']['phase']=='paused' and not panel.locator('#start').is_disabled()
 print('PASS: existing start and stop handlers still work')
 page.close();browser.close()
