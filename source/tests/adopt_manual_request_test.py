"""Local Chromium, real content script, synthetic chat/clock/storage. No live requests."""
from pathlib import Path
fixture=Path(__file__).with_name('resilience_v040_test.py')
exec(compile(fixture.read_text().split('\nwith sync_playwright() as p:')[0],str(fixture),'exec'))
base={'owner':1,'phase':'paused','armed':True,'project':'g-p-fixture','chat':'old','turns':30,'total':0,'round':3,'rolls':0,'log':[],'reason':'Предыдущая отправка не подтверждена','uncertain':{'route':OLD,'users':3,'assist':3,'text':WORK,'answerId':'reply-3','userId':''}}
def add(page,text=WORK,busy=True):
 page.evaluate('([text,busy])=>{window.__user(text);window.__busy(busy)}',[text,busy])
def waiting(page):
 assert nsend(page)==0 and phase(page)=='waiting' and not state(page)['state'].get('uncertain'),state(page)
def continued(page):
 finish(page,'Finished\nCONTINUE');tick(page,35);assert nsend(page)==1 and phase(page)=='waiting',state(page)
def automatic_attach(page,panel):
 add(page);start(panel);tick(page,20);waiting(page);continued(page)
def queued_attach(page,panel):
 add(page,busy=False);start(panel);tick(page,20);waiting(page);continued(page)
def different_manual(page,panel):
 add(page,'Моя другая команда');panel.locator('#confirmManual').click();tick(page,20);waiting(page);continued(page)
def blocked_after_attach(page,panel):
 add(page);start(panel);tick(page,15);waiting(page);finish(page,'Статус: BLOCKED. Нужна проверка.');tick(page,35);assert nsend(page)==0 and phase(page)=='paused' and not state(page)['navigation'],state(page)
def safety_after_attach(page,panel):
 add(page);start(panel);tick(page,15);waiting(page);page.evaluate("document.body.insertAdjacentHTML('beforeend','<div role=alert>Этот контент нельзя показать из соображений безопасности</div>');window.__busy(false)");tick(page,35);assert nsend(page)==0 and phase(page)=='paused',state(page)
def stop_after_attach(page,panel):
 add(page);start(panel);tick(page,15);waiting(page);panel.locator('#stop').click();finish(page,'CONTINUE');tick(page,35);assert nsend(page)==0 and phase(page)=='paused',state(page)
def no_new_request(page,panel):
 start(panel);tick(page,20);assert nsend(page)==0 and phase(page)=='paused' and state(page)['state'].get('uncertain'),state(page)
def unrelated_draft(page,panel):
 add(page);page.locator('#prompt-textarea').fill('Личный черновик');panel.locator('#confirmManual').click();tick(page,20);assert nsend(page)==0 and phase(page)=='paused' and page.locator('#prompt-textarea').text_content()=='Личный черновик',state(page)
def terminal_roll_priority(page,panel):
 panel.locator('#roll').fill('4');panel.locator('#roll').press('Tab');add(page);start(panel);tick(page,15);waiting(page);finish(page,'BLOCKED');tick(page,35);assert nsend(page)==0 and not state(page)['navigation'] and phase(page)=='paused',state(page)
def threshold_after_attach(page,panel):
 panel.locator('#roll').fill('4');panel.locator('#roll').press('Tab');add(page);start(panel);tick(page,15);waiting(page);finish(page,'CONTINUE');tick(page,35);assert nsend(page)==0 and state(page)['navigation'] and phase(page)=='rollover',state(page)
with sync_playwright() as p:
 browser=p.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox']);passed=0
 cases=[automatic_attach,queued_attach,different_manual,blocked_after_attach,safety_after_attach,stop_after_attach,no_new_request,unrelated_draft,terminal_roll_priority,threshold_after_attach]
 for fn in cases:
  page,panel=setup_new(browser,initialState=base);tick(page,3)
  try:fn(page,panel);assert panel.locator('#roll').input_value() in ['30','4'];passed+=1;print('PASS '+fn.__name__,flush=True)
  except Exception as e:print('FAIL '+fn.__name__+' '+str(e)[:600],flush=True)
  finally:page.close()
 page,panel=setup_new(browser,initialState=base,mode='busy');tick(page,3)
 try:
  panel.locator('#confirmManual').click();tick(page,15);waiting(page);checkpoint=state(page)['state'];page.close()
  page,panel=setup_new(browser,initialState=checkpoint,mode='busy');tick(page,15);waiting(page);continued(page);passed+=1;print('PASS reload_during_adopted_request',flush=True)
 except Exception as e:print('FAIL reload_during_adopted_request '+str(e)[:600],flush=True)
 finally:page.close()
 browser.close();total=len(cases)+1;print(f'{passed}/{total} PASS',flush=True);assert passed==total
