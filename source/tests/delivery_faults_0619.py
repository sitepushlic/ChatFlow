"""Additional delivery/UI failure injection on local fixtures; no real service."""
from pathlib import Path
fixture=Path(__file__).with_name('liveness_0619.py')
exec(compile(fixture.read_text().split('cases=[missing_editor_waiting')[0],str(fixture),'exec'))
NORMAL_INJECT=INJECT
GHOST=INJECT.replace('t.sends.push({path:t.path,text:e.textContent});user(e.textContent);','t.sends.push({path:t.path,text:e.textContent});e.innerHTML="<p><br></p>";busy(true);return;user(e.textContent);')
assert GHOST!=INJECT

def ghost_begin(page,panel):
 start(panel);tick(page,25);t=state(page);assert len(t['sends'])==1 and t['state']['phase']=='sending',t

def ghost_busy(page,panel):
 ghost_begin(page,panel);advance(page,7);check_exit(page)

def ghost_busy_then_idle(page,panel):
 ghost_begin(page,panel);advance(page,2);page.evaluate('window.__busy(false)');advance(page,7);check_exit(page)

def ghost_manual_stop(page,panel):
 ghost_begin(page,panel);advance(page,1);panel.locator('#stop').click();advance(page,8);check_exit(page)

def ghost_late_delivery(page,panel):
 ghost_begin(page,panel);advance(page,2);page.evaluate('window.__user(window.__test.sends[0].text);window.__busy(true)');tick(page,3);assert state(page)['state']['phase']=='waiting';page.evaluate('window.__finish("Completed")');tick(page,25);assert len(state(page)['sends'])==2

def ghost_safety(page,panel):
 ghost_begin(page,panel);page.evaluate('window.__busy(false)');banner(page,'Этот контент нельзя показать из соображений безопасности',True);tick(page,3);paused(page,reason='безопасности')

def lost_editor_before_reply(page,panel):
 begin(page,panel);page.evaluate('window.__busy(false);document.querySelector("[data-type=unified-composer]").remove()');advance(page,3);check_exit(page)

def lost_editor_manual_request(page,panel):
 page.evaluate('window.__user("Manual request")');start(panel);page.evaluate('document.querySelector("[data-type=unified-composer]").remove()');advance(page,3);check_exit(page,0)

def explicit_blocked_without_editor(page,panel):
 begin(page,panel);page.evaluate('window.__finish("BLOCKED");document.querySelector("[data-type=unified-composer]").remove()');tick(page,25);paused(page);assert state(page)['state'].get('terminalStop',{}).get('status')=='BLOCKED'

def explicit_need_user_without_editor(page,panel):
 begin(page,panel);page.evaluate('window.__finish("NEED_USER");document.querySelector("[data-type=unified-composer]").remove()');tick(page,25);paused(page);assert state(page)['state'].get('terminalStop',{}).get('status')=='NEED_USER'

def editor_flicker_after_reply(page,panel):
 begin(page,panel);page.evaluate('window.__finish("Completed");window.__editor=document.querySelector("[data-type=unified-composer]")');
 for i in range(10):
  page.evaluate('window.__editor.remove()');jump(page,15);page.evaluate('document.body.append(window.__editor)');jump(page,15)
 check_exit(page)

cases=[(ghost_busy,True),(ghost_busy_then_idle,True),(ghost_manual_stop,True),(ghost_late_delivery,True),(ghost_safety,True),(lost_editor_before_reply,False),(lost_editor_manual_request,False),(explicit_blocked_without_editor,False),(explicit_need_user_without_editor,False),(editor_flicker_after_reply,False)]
with sync_playwright() as p:
 browser=p.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox']);passed=0
 for fn,ghost in cases:
  INJECT=GHOST if ghost else NORMAL_INJECT
  page,panel=setup(browser,2)
  try:fn(page,panel);passed+=1;print('PASS: '+fn.__name__,flush=True)
  except Exception as e:print('FAIL: '+fn.__name__+' | '+str(e)[:800],flush=True)
  finally:page.close()
 browser.close();print(f'RESULT {passed}/{len(cases)} PASS',flush=True)
 if passed!=len(cases):raise SystemExit(1)
