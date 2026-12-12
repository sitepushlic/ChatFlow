"""Synthetic Chromium regression: old content-script context loses Chrome API.
Actual extension reload in authenticated Chrome is not exercised."""
from pathlib import Path
fixture=Path(__file__).with_name('mixed_layout_test.py')
exec(compile(fixture.read_text().split('with sync_playwright() as p:')[0],str(fixture),'exec'))
inj=INJECT.replace('sendMessage:async m=>{','sendMessage:async m=>{t.apiCalls=(t.apiCalls||0)+1;if(t.invalid)throw Error("Extension context invalidated.");')
assert inj!=INJECT
with sync_playwright() as p:
 browser=p.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox'])
 for mode in ('idle','active','waiting'):
  page=browser.new_page();errors=[];page.on('pageerror',lambda e: errors.append(str(e)))
  page.set_content(HTML);page.evaluate(CORE);page.evaluate(inj,{'source':CONTENT,'prior':3,'mode':'normal'});panel=page.locator('#chatflow-host');panel.locator('#start').wait_for();tick(page,3)
  if mode!='idle':start(panel)
  if mode=='waiting':tick(page,25);assert len(state(page)['sends'])==1
  sends=len(state(page)['sends']);page.evaluate('window.__test.invalid=true');tick(page,10)
  assert 'F5' in panel.locator('#reason').text_content(), panel.locator('#reason').text_content()
  assert panel.locator('#start').is_disabled()
  calls=state(page)['apiCalls'];page.evaluate('window.__finish("Answer")');tick(page,30)
  t=state(page);assert len(t['sends'])==sends and not t['navigation'] and t['apiCalls']==calls,(mode,t)
  assert not errors,errors
  print('PASS: '+mode,flush=True);page.close()
 browser.close()
