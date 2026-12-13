"""Transport failure attacks in real Chromium DOM with simulated connection/server."""
from pathlib import Path
import os
fixture=Path(__file__).with_name('mixed_layout_test.py')
exec(compile(fixture.read_text().split('with sync_playwright() as p:')[0],str(fixture),'exec'))
EXT=Path(os.environ.get('CHATFLOW_EXT',str(Path(__file__).resolve().parents[1]/'extension')))
CORE=(EXT/'core.js').read_text(); CONTENT=(EXT/'content.js').read_text()
INJECT=INJECT.replace('seq:0,path:', 'seq:0,online:true,path:').replace('const navigator={locks:', 'const navigator={get onLine(){return t.online},locks:')
BANNER='Соединение прервано. Ожидание полного ответа'
def banner(page,text=BANNER,role=False):
 page.evaluate('([text,role])=>{let e=document.createElement("div");e.id="network-notice";if(role)e.setAttribute("role","alert");e.textContent=text;document.querySelector("#messages").append(e)}',[text,role])
def clear(page):page.evaluate('document.querySelector("#network-notice")?.remove()')
def online(page,value):page.evaluate('v=>window.__test.online=v',value)
def begin(page,panel):start(panel);tick(page,25);assert len(state(page)['sends'])==1 and state(page)['state']['phase']=='waiting',state(page)
def no_send(page,n=1):t=state(page);assert len(t['sends'])==n and not t['navigation'] and t['state']['phase'] in ['active','waiting','sending','rollover'],t

def offline_before(page,panel):
 online(page,False);start(panel);tick(page,80);no_send(page,0);online(page,True);tick(page,25);no_send(page,1)
def disconnected_with_stop(page,panel):
 begin(page,panel);banner(page);tick(page,200);no_send(page);clear(page);page.evaluate('window.__finish("Full reply after reconnect")');tick(page,25);no_send(page,2)
def disconnected_no_stop(page,panel):
 begin(page,panel);page.evaluate('window.__finish("Partial")');banner(page);tick(page,200);no_send(page);clear(page);tick(page,50);no_send(page);page.evaluate('document.querySelector("#messages > div:last-child p").textContent="Full recovered reply"');tick(page,25);no_send(page,2)
def offline_long(page,panel):
 begin(page,panel);online(page,False);page.evaluate('window.__busy(false)');tick(page,2800);no_send(page);online(page,True);page.evaluate('window.__finish("Recovered")');tick(page,25);no_send(page,2)
def transient_server_error(page,panel):
 begin(page,panel);banner(page,'Network error',True);page.evaluate('window.__busy(false)');tick(page,120);no_send(page);clear(page);page.evaluate('window.__finish("Recovered after error")');tick(page,25);no_send(page,2)
def quote_not_system(page,panel):
 page.evaluate('document.querySelector("[data-dil-response] p").textContent='+repr(BANNER));begin(page,panel)
def quota_priority(page,panel):
 banner(page,'Usage limit reached',True);online(page,False);start(panel);tick(page,25);t=state(page);assert not t['sends'] and t['state']['phase']=='active',t
def manual_stop(page,panel):
 begin(page,panel);banner(page);tick(page,25);panel.locator('#stop').click();clear(page);page.evaluate('window.__finish("Recovered")');tick(page,25);t=state(page);assert len(t['sends'])==1 and t['state']['phase']=='paused',t
def at_threshold(page,panel):
 panel.locator('#roll').fill('2');panel.locator('#roll').press('Tab');banner(page);start(panel);tick(page,90);no_send(page,0);clear(page);tick(page,25);assert state(page)['navigation'] and not state(page)['sends'],state(page)
def no_duplicate_click(page,panel):
 start(panel)
 for i in range(25):
  tick(page,1)
  if state(page)['sends']:break
 banner(page);tick(page,150);no_send(page);clear(page);page.evaluate('window.__finish("Completed after uncertain delivery")');tick(page,30);no_send(page,2)
def real_stop(page,panel):
 begin(page,panel);banner(page,'Stopped thinking',True);page.evaluate('window.__busy(false)');tick(page,25);t=state(page);assert len(t['sends'])==1 and t['state']['phase']=='paused',t

def own_draft_during_offline(page,panel):
 page.evaluate('''()=>{const e=document.querySelector('#prompt-textarea');const f=()=>{if(e.textContent.trim()){window.__test.online=false;e.removeEventListener('input',f);}};e.addEventListener('input',f)}''');start(panel);tick(page,25);no_send(page,0);assert page.locator('#prompt-textarea').text_content()==WORK;online(page,True);tick(page,30);no_send(page,1)

cases=[offline_before,disconnected_with_stop,disconnected_no_stop,offline_long,transient_server_error,quote_not_system,quota_priority,manual_stop,at_threshold,no_duplicate_click,real_stop,own_draft_during_offline]
with sync_playwright() as p:
 browser=p.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox']);passed=0
 for fn in cases:
  page,panel=setup(browser,2)
  try:fn(page,panel);passed+=1;print('PASS: '+fn.__name__,flush=True)
  except Exception as e:print('FAIL: '+fn.__name__+' | '+str(e)[:700],flush=True)
  finally:page.close()
 browser.close();print(f'RESULT {passed}/{len(cases)} PASS',flush=True)
 if passed!=len(cases):raise SystemExit(1)
