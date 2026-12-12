"""Local Chromium: terminal statuses stop both plain and managed modes.
Uses synthetic ChatGPT DOM, clock, routing, and storage. No live account.
"""
from pathlib import Path
fixture=Path(__file__).with_name('mixed_layout_test.py')
exec(compile(fixture.read_text().split('with sync_playwright() as p:')[0],str(fixture),'exec'))

cases=[
 ('DIL NEED_USER last','Проверка остановлена\nNEED_USER','paused','dil'),
 ('DIL NEED_USER first','NEED_USER\nТребуется установка','paused','dil'),
 ('DIL DONE','Работа завершена\nDONE','done','dil'),
 ('DIL BLOCKED','BLOCKED\nНе доступен инструмент','paused','dil'),
 ('DIL conflict','BLOCKED\nОшибка\nCONTINUE','paused','dil'),
 ('native feedback footer NEED_USER','Нужен ввод\nNEED_USER','paused','native'),
 ('native feedback footer DONE','Работа завершена\nDONE','done','native'),
 ('legacy status line','Нужен ввод\nСтатус: NEED_USER.','paused','legacy'),
 ('DIL quoted status stays informational','Возможные статусы: NEED_USER, DONE, BLOCKED\nПродолжаю работу','waiting','dil'),
]
with sync_playwright() as p:
 browser=p.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox']);passed=0
 for name,text,phase,mode in cases:
  page,panel=setup(browser,3)
  try:
   # Terminal result must take priority over the automatic roll threshold.
   panel.locator('#roll').fill('4' if phase!='waiting' else '7');panel.locator('#roll').press('Tab');start(panel);tick(page,25)
   assert len(state(page)['sends'])==1 and state(page)['state']['phase']=='waiting'
   if mode=='native':page.evaluate('v=>{window.__native(v,"pair");window.__busy(false)}',text)
   elif mode=='legacy':page.evaluate('v=>{const d=document.createElement("div");d.dataset.messageAuthorRole="assistant";d.dataset.messageId="terminal";d.style.whiteSpace="pre-wrap";d.textContent=v;document.querySelector("#messages").append(d);window.__busy(false)}',text)
   else:page.evaluate('v=>window.__finish(v)',text)
   tick(page,35);t=state(page);assert t['state']['phase']==phase and len(t['sends'])==(2 if phase=='waiting' else 1) and not t['navigation'],(t['state']['phase'],t['sends'],t['navigation'])
   if phase!='waiting':tick(page,100);assert len(state(page)['sends'])==1 and not state(page)['navigation']
   print('PASS: '+name,flush=True);passed+=1
  except Exception as e:print('FAIL: '+name+' '+str(e)[:800],flush=True)
  finally:page.close()
 browser.close();print(f'RESULT {passed}/{len(cases)} PASS');assert passed==len(cases)
