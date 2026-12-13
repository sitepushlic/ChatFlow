"""Incident 2026-12-13: transient empty route while ordinary chat is active/waiting.
Local Chromium DOM/worker fixture; never send or navigate from an unidentified root.
"""
from pathlib import Path
f=Path(__file__).with_name('route_restart_0635.py')
exec(compile(f.read_text().split('cases=[same_chat_returns')[0],str(f),'exec'))
def active_root_returns(p,q):
 p.evaluate('window.__busy(true)');start(q);tick(p,5);assert phase(p)=='active' and n(p)==0
 move(p,'/');tick(p,8);assert phase(p)=='active' and state(p)['state']['armed'] and not state(p)['navigation'] and n(p)==0
 move(p,ORIG);p.evaluate('window.__busy(false)');tick(p,35);assert n(p)==1 and phase(p)=='waiting'
def waiting_root_returns(p,q):
 go(p,q);move(p,'/');tick(p,8);assert_wait(p);move(p,ORIG);finish(p);tick(p,35);assert_next(p,ORIG)
def root_stop(p,q):
 go(p,q);move(p,'/');tick(p,8);assert_wait(p);q.locator('#stop').click();move(p,ORIG);finish(p);tick(p,40);assert n(p)==1 and phase(p)=='paused' and not state(p)['state']['armed']
def root_then_foreign(p,q):
 go(p,q);move(p,'/');tick(p,8);assert_wait(p);move(p,UNKNOWN.replace('/old','/different'));tick(p,40);assert n(p)==1 and not state(p)['navigation'] and phase(p)=='paused'
def root_stays(p,q):
 go(p,q);move(p,'/');tick(p,200);assert_wait(p)
cases=[active_root_returns,waiting_root_returns,root_stop,root_then_foreign,root_stays]
with sync_playwright() as pw:
 browser=pw.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox']);passed=0
 for fn in cases:
  p,q=setup_route(browser)
  try:fn(p,q);passed+=1;print('PASS '+fn.__name__,flush=True)
  except Exception as e:print('FAIL '+fn.__name__+' '+repr(e)[:800],flush=True);traceback.print_exc()
  finally:p.close()
 browser.close();print(f'RESULT {passed}/{len(cases)}',flush=True);sys.exit(0 if passed==len(cases) else 1)
