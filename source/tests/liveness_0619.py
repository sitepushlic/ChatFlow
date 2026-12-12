"""New liveness fault injection on local fixtures; no live ChatGPT requests."""
from pathlib import Path
fixture=Path(__file__).with_name('extended_failure_audit.py')
exec(compile(fixture.read_text().split('cases=[stalled_ru')[0],str(fixture),'exec'))
def advance(page,minutes):
 for _ in range(minutes*2):jump(page,30)
def check_exit(page,n=1):
 t=state(page);assert len(t['sends'])==n and (t['state']['phase'] in ['paused','done'] or t['navigation']), (t['state']['phase'],t['state'].get('reason'),len(t['sends']))
def missing_editor_waiting(page,panel):
 begin(page,panel);page.evaluate('window.__finish("Completed");document.querySelector("[data-type=unified-composer]").remove()');tick(page,3);advance(page,3);check_exit(page)
def missing_editor_terminal(page,panel):
 begin(page,panel);page.evaluate('window.__finish("BLOCKED");document.querySelector("[data-type=unified-composer]").remove()');tick(page,3);advance(page,3);check_exit(page)
def missing_editor_active_terminal(page,panel):
 page.evaluate('document.querySelectorAll("[data-dil-response] p")[1].textContent="BLOCKED"');start(panel);page.evaluate('document.querySelector("[data-type=unified-composer]").remove()');advance(page,3);check_exit(page,0)
def unstable_finished_reply(page,panel):
 begin(page,panel);page.evaluate('window.__finish("Completed")')
 for i in range(12):
  page.evaluate('i=>document.querySelector("#messages > div:last-child p").textContent="Completed "+i',i);jump(page,30)
 check_exit(page)
def unstable_active_reply(page,panel):
 start(panel)
 for i in range(12):
  page.evaluate('i=>document.querySelector("#messages > div:last-child p").textContent="Completed "+i',i);jump(page,30)
 check_exit(page,0)
def editor_returns(page,panel):
 begin(page,panel);page.evaluate('window.__finish("Completed");window.__editor=document.querySelector("[data-type=unified-composer]");window.__editor.remove()');advance(page,1);no_send(page);page.evaluate('document.body.append(window.__editor)');tick(page,25);no_send(page,2)
def terminal_with_editor_return(page,panel):
 begin(page,panel);page.evaluate('window.__finish("NEED_USER");window.__editor=document.querySelector("[data-type=unified-composer]");window.__editor.remove()');advance(page,1);page.evaluate('document.body.append(window.__editor)');tick(page,25);check_exit(page)
def manual_stop_missing_editor(page,panel):
 begin(page,panel);page.evaluate('window.__finish("Completed");document.querySelector("[data-type=unified-composer]").remove()');tick(page,3);panel.locator('#stop').click();advance(page,3);check_exit(page)
def stream_and_editor_missing(page,panel):
 fail_stream(page,panel);page.evaluate('document.querySelector("[data-type=unified-composer]").remove()');expire(page);check_exit(page)
def offline_and_editor_missing(page,panel):
 begin(page,panel);online(page,False);page.evaluate('window.__busy(false);document.querySelector("[data-type=unified-composer]").remove()');advance(page,3);no_send(page);online(page,True);tick(page,4);expire(page);check_exit(page)
cases=[missing_editor_waiting,missing_editor_terminal,missing_editor_active_terminal,unstable_finished_reply,unstable_active_reply,editor_returns,terminal_with_editor_return,manual_stop_missing_editor,stream_and_editor_missing,offline_and_editor_missing]
with sync_playwright() as p:
 browser=p.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox']);passed=0
 for fn in cases:
  page,panel=setup(browser,2)
  try:fn(page,panel);passed+=1;print('PASS: '+fn.__name__,flush=True)
  except Exception as e:print('FAIL: '+fn.__name__+' | '+str(e)[:800],flush=True)
  finally:page.close()
 browser.close();print(f'RESULT {passed}/{len(cases)} PASS',flush=True)
 if passed!=len(cases):raise SystemExit(1)
