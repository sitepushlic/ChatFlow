"""Chromium DOM, fake model responses, route and clock. No live account."""
from pathlib import Path
fixture=Path(__file__).with_name('resilience_v040_test.py')
exec(compile(fixture.read_text().split('\nwith sync_playwright() as p:')[0],str(fixture),'exec'))

with sync_playwright() as p:
 browser=p.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox']);passed=0
 cases=[('**NEED_USER** — требуется установка','paused'),('Дальнейшая разработка заблокирована до проверки.','paused'),('Не могу продолжить без твоего участия.','paused'),('Статус: BLOCKED — нет доступа','paused'),('DONE — задача завершена','done')]
 for text,expected in cases:
  page,panel=setup_new(browser,prior=3)
  try:
   panel.locator('#roll').fill('4');panel.locator('#roll').press('Tab');start_wait(page,panel);finish(page,text);tick(page,35)
   assert nsend(page)==1 and phase(page)==expected and not state(page)['navigation'],state(page)
   assert state(page)['state']['armed'] and panel.locator('#start').text_content()=='Возобновить цикл' and panel.locator('#stop').is_enabled()
   saved=state(page)['state'];page.close()
   page,panel=setup_new(browser,prior=4,initialState=saved);tick(page,150)
   assert phase(page)==expected and nsend(page)==0 and not state(page)['navigation'];assert panel.locator('#stop').is_enabled()
   panel.locator('#stop').click();tick(page,2);assert state(page)['state']['armed']==False and panel.locator('#start').text_content()=='Запустить цикл'
   print('PASS: terminal pause, reload and explicit disable: '+text,flush=True);passed+=1
  finally:page.close()
 # Active restoration from a saved checkpoint; no user click after document load.
 page,panel=setup_new(browser,prior=3)
 try:
  start_wait(page,panel);saved=state(page)['state'];saved['phase']='active';saved.pop('pending',None);page.close()
  page,panel=setup_new(browser,prior=3,initialState=saved);tick(page,30)
  assert phase(page)=='waiting' and nsend(page)==1 and panel.locator('#start').text_content()=='Цикл включён' and panel.locator('#start').is_disabled(),state(page)
  panel.locator('#stop').click();tick(page,2);saved=state(page)['state'];page.close()
  page,panel=setup_new(browser,prior=3,initialState=saved);tick(page,80)
  assert nsend(page)==0 and not state(page)['state']['armed'] and panel.locator('#start').text_content()=='Запустить цикл'
  print('PASS: active reload auto-restores; manual stop remains off',flush=True);passed+=1
 finally:page.close()
 # Terminal status in an already completed chat must outrank transfer threshold.
 page,panel=setup_new(browser,prior=7)
 try:
  page.evaluate('''()=>{document.querySelector('#messages').lastElementChild.querySelector('p').textContent='NEED_USER — требуется ручная проверка'}''');start(panel);tick(page,50)
  assert phase(page)=='paused' and not state(page)['navigation'] and nsend(page)==0
  print('PASS: terminal reply already on screen before launch/transfer',flush=True);passed+=1
 finally:page.close()
 browser.close();print(f'RESULT {passed}/7 PASS');assert passed==7
