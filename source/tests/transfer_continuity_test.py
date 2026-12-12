"""Local DOM transfer continuity regression, using production content script."""
from pathlib import Path
import sys
fixture=Path(__file__).with_name('mixed_layout_test.py')
exec(compile(fixture.read_text().split('with sync_playwright() as p:')[0],str(fixture),'exec'))
if len(sys.argv)>1: CONTENT=Path(sys.argv[1]).read_text()
OLD='/g/g-p-fixture/c/old'; NEW='/g/g-p-fixture/c/new'
def path(p,v):p.evaluate('(v)=>window.__test.path=v',v)
def sent(p):return state(p)['sends']
def phase(p):return state(p)['state']['phase']
def first(p,q,confirm=True):
 start(q);tick(p,25);assert state(p)['navigation'];p.evaluate('window.__next()')
 for i in range(25):
  tick(p,1)
  if sent(p):break
 assert len(sent(p))==1 and phase(p)=='sending',(phase(p),sent(p))
 if confirm:tick(p,2);assert phase(p)=='waiting',state(p)['state'].get('reason')
def finish(p):
 p.evaluate('window.__finish("CONTINUE")');tick(p,25);assert len(sent(p))==2 and sent(p)[1]['text']==WORK and phase(p)=='waiting',(phase(p),state(p)['state'].get('reason'),sent(p))
def before_confirmation(p,q):
 first(p,q,False);path(p,OLD);tick(p,8);assert phase(p)=='sending' and len(sent(p))==1,(phase(p),state(p)['state'].get('reason'));path(p,NEW);tick(p,3);assert phase(p)=='waiting';finish(p)
def after_confirmation(p,q):
 first(p,q);path(p,OLD);tick(p,8);assert phase(p)=='waiting' and len(sent(p))==1,(phase(p),state(p)['state'].get('reason'));path(p,NEW);tick(p,3);finish(p)
def permanent_old(p,q):
 first(p,q);path(p,OLD);tick(p,125);assert phase(p)=='paused' and len(sent(p))==1,(phase(p),sent(p))
def foreign(p,q):
 first(p,q);path(p,'/g/g-p-fixture/c/unrelated');tick(p,3);assert phase(p)=='paused' and len(sent(p))==1

def stop(p,q):
 first(p,q);path(p,OLD);tick(p,3);q.locator('#stop').click();path(p,NEW);p.evaluate('window.__finish("CONTINUE")');tick(p,30);assert phase(p)=='paused' and len(sent(p))==1 and not state(p)['state']['armed']
def blocked(p,q):
 first(p,q);path(p,OLD);tick(p,3);path(p,NEW);p.evaluate('window.__finish("BLOCKED — требуется проверка")');tick(p,30);assert phase(p)=='paused' and len(sent(p))==1 and state(p)['state']['terminalStop']['status']=='BLOCKED'
cases=[before_confirmation,after_confirmation,permanent_old,foreign,stop,blocked]
with sync_playwright() as pw:
 browser=pw.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox']);passed=0
 for fn in cases:
  p,q=setup(browser,7)
  try:fn(p,q);passed+=1;print('PASS: '+fn.__name__,flush=True)
  except Exception as e:print('FAIL: '+fn.__name__+' '+str(e)[:800],flush=True)
  finally:p.close()
 browser.close();print(f'RESULT {passed}/{len(cases)} PASS',flush=True)
 if passed!=len(cases):raise SystemExit(1)
