"""Local browser simulations of address changes after first send; no live account."""
from pathlib import Path
import sys
fixture=Path(__file__).with_name('transfer_continuity_test.py')
exec(compile(fixture.read_text().split('cases=[before_confirmation')[0],str(fixture),'exec'))
# Optional baseline source and core, so the exact same tests compare both builds.
if len(sys.argv)>2: CORE=Path(sys.argv[2]).read_text()
ALIAS='/c/new'

def still(p,ph='waiting'):
 assert phase(p)==ph and len(sent(p))==1,(phase(p),state(p)['state'].get('reason'),sent(p))

def alias_return(p,q):
 first(p,q);path(p,ALIAS);tick(p,8);still(p);path(p,NEW);tick(p,3);finish(p)
def loading_before_confirmation(p,q):
 first(p,q,False);path(p,'/');tick(p,8);still(p,'sending');path(p,NEW);tick(p,3);still(p);finish(p)
def loading_after_confirmation(p,q):
 first(p,q);path(p,'/');tick(p,8);still(p);path(p,NEW);tick(p,3);finish(p)
def alias_persistent(p,q):
 first(p,q);path(p,ALIAS);tick(p,20);still(p);assert state(p)['navigation'] is None
 p.evaluate('window.__finish("CONTINUE")');tick(p,25);still(p);assert state(p)['navigation']=='https://chatgpt.com'+NEW,state(p)
 path(p,NEW);p.evaluate('window.__test.navigation=null');tick(p,25);assert len(sent(p))==2 and sent(p)[1]['path']==NEW and sent(p)[1]['text']==WORK,state(p)
def alias_safety(p,q):
 first(p,q);path(p,ALIAS);p.evaluate('window.__finish("Этот контент нельзя показать из соображений безопасности")');tick(p,25);assert phase(p)=='paused' and len(sent(p))==1 and not state(p)['navigation'] and state(p)['state']['terminalStop']['status']=='SAFETY',state(p)
def alias_blocked(p,q):
 first(p,q);path(p,ALIAS);p.evaluate('window.__finish("BLOCKED — требуется проверка")');tick(p,25);assert phase(p)=='paused' and len(sent(p))==1 and not state(p)['navigation'] and state(p)['state']['terminalStop']['status']=='BLOCKED',state(p)
def alias_draft(p,q):
 first(p,q);path(p,ALIAS);p.evaluate('window.__finish("CONTINUE");document.querySelector("#prompt-textarea").textContent="Мой черновик"');tick(p,50);still(p);assert not state(p)['navigation'];tick(p,80);assert phase(p)=='paused' and len(sent(p))==1 and not state(p)['navigation'];assert p.locator('#prompt-textarea').text_content()=='Мой черновик'
def alias_stop(p,q):
 first(p,q);path(p,ALIAS);tick(p,5);q.locator('#stop').click();path(p,NEW);p.evaluate('window.__finish("CONTINUE")');tick(p,30);assert phase(p)=='paused' and len(sent(p))==1 and not state(p)['state']['armed']
def foreign_plain(p,q):
 first(p,q);path(p,'/c/unrelated');tick(p,3);assert phase(p)=='paused' and len(sent(p))==1 and not state(p)['navigation']
def foreign_project(p,q):
 first(p,q);path(p,'/g/g-p-other/c/new');tick(p,3);assert phase(p)=='paused' and len(sent(p))==1 and not state(p)['navigation']
def loading_timeout(p,q):
 first(p,q);path(p,'/');tick(p,125);assert phase(p)=='paused' and len(sent(p))==1 and not state(p)['navigation'],state(p)
def redirect_loop(p,q):
 first(p,q);path(p,ALIAS);p.evaluate('window.__finish("CONTINUE")');tick(p,35);assert state(p)['navigation']=='https://chatgpt.com'+NEW; p.evaluate('window.__test.navigation=null');tick(p,105);assert phase(p)=='paused' and len(sent(p))==1 and not state(p)['navigation']
cases=[alias_return,loading_before_confirmation,loading_after_confirmation,alias_persistent,alias_safety,alias_blocked,alias_draft,alias_stop,foreign_plain,foreign_project,loading_timeout,redirect_loop]
with sync_playwright() as pw:
 browser=pw.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox']);passed=0
 for fn in cases:
  p,q=setup(browser,7)
  try:fn(p,q);passed+=1;print('PASS: '+fn.__name__,flush=True)
  except Exception as e:print('FAIL: '+fn.__name__+' '+str(e)[:800],flush=True)
  finally:p.close()
 browser.close();print(f'RESULT {passed}/{len(cases)} PASS',flush=True)
 if passed!=len(cases):raise SystemExit(1)
