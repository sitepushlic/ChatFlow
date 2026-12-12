"""Synthetic DOM regression for screenshot: status with explanatory sentence and a file card."""
from pathlib import Path
fixture=Path(__file__).with_name('mixed_layout_test.py')
exec(compile(fixture.read_text().split('with sync_playwright() as p:')[0],str(fixture),'exec'))
CASES=[('blocked file','Статус: BLOCKED. Повторная команда «Продолжи» без результата независимой проверки сейчас не продвинет разработку.','paused',True),('need user file','Статус: NEED_USER. Нужен ввод.','paused',True),('done file','Status: DONE. Task accepted.','done',True),('continue file','Статус: CONTINUE. Участие пользователя сейчас не требуется.','waiting',True),('quoted status','Возможные статусы: BLOCKED, DONE, NEED_USER','waiting',False),('safety card','Этот контент нельзя показать из соображений безопасности\nЕсли вам кажется, что это ошибка, поставьте этому ответу дизлайк.','paused',False),('safety English','This content cannot be shown for safety reasons.\nIf you think this is an error.','paused',False)]
with sync_playwright() as p:
 browser=p.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox']);passed=0
 for name,text,phase,file in CASES:
  page,panel=setup(browser,3)
  try:
   panel.locator('#roll').fill('4' if phase!='waiting' else '20');panel.locator('#roll').press('Tab');start(panel);tick(page,25)
   assert len(state(page)['sends'])==1
   page.evaluate('''v=>{window.__finish(v.text);if(v.file){const reply=[...document.querySelectorAll('[data-dil-response]')].at(-1);const card=document.createElement('div');card.innerHTML='<a download href="blob:example">Studio-D1-reviewer-packet.json</a><p>Код</p>';reply.append(card)}}''',{'text':text,'file':file});tick(page,45)
   t=state(page);assert t['state']['phase']==phase and len(t['sends'])==(2 if phase=='waiting' else 1) and not t['navigation'],(t['state']['phase'],t['sends'],t['navigation'])
   if phase!='waiting':tick(page,100);assert len(state(page)['sends'])==1 and not state(page)['navigation']
   if name.startswith('safety'):assert panel.locator('#safeFollowup').is_visible();assert 'Не повторяй заблокированную' in panel.locator('#safeFollowup').input_value()
   print('PASS: '+name,flush=True);passed+=1
  except Exception as e:print('FAIL: '+name+' '+str(e)[:800],flush=True)
  finally:page.close()
 browser.close();print(f'RESULT {passed}/{len(CASES)} PASS');assert passed==len(CASES)
