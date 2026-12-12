"""Local DOM fault injection; no live ChatGPT requests."""
from pathlib import Path
fixture=Path(__file__).with_name('network_recovery_test.py')
exec(compile(fixture.read_text().split('cases=[offline_before')[0],str(fixture),'exec'))
MARK='Вы остановили выполнение через 17 мин 49 с'
def marker(page, text=MARK):
 page.evaluate('t=>{const e=document.createElement("div");e.id="interrupted";e.textContent=t;document.querySelector("#messages").append(e)}',text)
def interruption(page,panel):
 begin(page,panel);banner(page);tick(page,5);page.evaluate('window.__busy(false)');clear(page);marker(page)
def resumed(page):
 tick(page,30);t=state(page);assert len(t['sends'])==2 and t['state']['phase']=='waiting' and 'Соединение было прервано' in t['sends'][-1]['text'],(t['state']['phase'],t['state'].get('reason'),t['sends'])
def ru(page,panel):
 interruption(page,panel);resumed(page);page.evaluate('window.__finish("CONTINUE")');tick(page,25);assert len(state(page)['sends'])==3 and state(page)['sends'][-1]['text']==WORK,state(page)
def en(page,panel):
 begin(page,panel);banner(page);tick(page,5);page.evaluate('window.__busy(false)');clear(page);marker(page,'You stopped generation after 17 min 49 sec');resumed(page)
def repeated(page,panel):
 interruption(page,panel);resumed(page);page.evaluate('document.querySelector("#interrupted").remove()');banner(page);tick(page,5);page.evaluate('window.__busy(false)');clear(page);marker(page);tick(page,25);assert len(state(page)['sends'])==2 and state(page)['state']['phase']=='paused',state(page)
def quoted(page,panel):
 begin(page,panel);banner(page);tick(page,5);page.evaluate('window.__busy(false)');clear(page);page.evaluate('''t=>{const e=document.createElement('div');e.setAttribute('data-message-author-role','user');e.textContent=t;document.querySelector('#messages').prepend(e)}''',MARK);tick(page,25);assert len(state(page)['sends'])==1,state(page)
def safety(page,panel):
 interruption(page,panel);page.evaluate('''()=>{const e=document.createElement('div');e.setAttribute('role','alert');e.textContent='Этот контент нельзя показать из соображений безопасности';document.querySelector('#messages').append(e)}''');tick(page,25);assert all('Соединение было прервано' not in e['text'] for e in state(page)['sends']) and state(page)['state']['phase']=='paused',state(page)
def manual(page,panel):
 begin(page,panel);banner(page);tick(page,5);panel.locator('#stop').click();page.evaluate('window.__busy(false)');clear(page);marker(page);tick(page,30);assert len(state(page)['sends'])==1 and state(page)['state']['phase']=='paused',state(page)
def draft(page,panel):
 interruption(page,panel);page.locator('#prompt-textarea').fill('личный черновик');tick(page,25);assert len(state(page)['sends'])==1 and state(page)['state']['phase']=='paused' and page.locator('#prompt-textarea').text_content()=='личный черновик',state(page)
def still_streaming(page,panel):
 begin(page,panel);banner(page);tick(page,5);clear(page);marker(page);tick(page,25);assert len(state(page)['sends'])==1,state(page)
cases=[ru,en,repeated,quoted,safety,manual,draft,still_streaming]
with sync_playwright() as pw:
 browser=pw.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox']);passed=0
 for fn in cases:
  page,panel=setup(browser,2)
  try:fn(page,panel);passed+=1;print('PASS: '+fn.__name__,flush=True)
  except Exception as e:print('FAIL: '+fn.__name__+' | '+str(e)[:800],flush=True)
  finally:page.close()
 browser.close();print(f'RESULT {passed}/{len(cases)} PASS',flush=True)
 if passed!=len(cases):raise SystemExit(1)
