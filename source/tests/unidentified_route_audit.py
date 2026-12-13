"""Audit routing with local Chromium and an instrumented worker fixture."""
from pathlib import Path

fixture = Path(__file__).with_name('route_restart_0635.py')
exec(compile(fixture.read_text().split('cases=[same_chat_returns')[0], str(fixture), 'exec'))

UNIDENTIFIED='/g/loading-conversation'
LANDING=ORIG.rsplit('/c/',1)[0]+'/project'
PLAIN='/c/old'
script=script.replace("return 'https://chatgpt.com'+t.path", "return t.path.startsWith('http')?t.path:'https://chatgpt.com'+t.path")

def active_unidentified_returns(p,q):
 p.evaluate('window.__busy(true)')
 start(q)
 tick(p,5)
 move(p,UNIDENTIFIED)
 tick(p,15)
 assert phase(p)=='active' and state(p)['state']['armed'] and not state(p)['navigation'] and n(p)==0
 move(p,ORIG)
 p.evaluate('window.__busy(false)')
 tick(p,35)
 assert n(p)==1 and phase(p)=='waiting' and state(p)['sends'][0]=={'path':ORIG,'text':P['preferences']['work']}

def waiting_unidentified_then_landing_returns(p,q):
 go(p,q)
 move(p,UNIDENTIFIED)
 tick(p,10)
 assert_wait(p)
 move(p,LANDING)
 tick(p,190)
 assert_wait(p)
 move(p,ORIG)
 finish(p)
 tick(p,35)
 assert_next(p,ORIG)

def unverified_standalone_holds(p,q):
 move(p,PLAIN)
 tick(p,5)
 start(q)
 tick(p,25)
 assert n(p)==1 and phase(p)=='waiting'
 move(p,'/')
 tick(p,15)
 assert_wait(p)
 move(p,PLAIN)
 finish(p)
 tick(p,35)
 assert n(p)==2 and phase(p)=='waiting'
 assert state(p)['sends'][0]==state(p)['sends'][1]

def stop_during_unidentified_route(p,q):
 go(p,q)
 move(p,UNIDENTIFIED)
 tick(p,8)
 assert_wait(p)
 q.locator('#stop').click()
 move(p,ORIG)
 finish(p)
 tick(p,35)
 assert n(p)==1 and phase(p)=='paused' and not state(p)['state']['armed']

def unfamiliar_chat_cannot_inherit_hold(p,q):
 go(p,q)
 move(p,UNIDENTIFIED)
 tick(p,8)
 assert_wait(p)
 move(p,ORIG.replace('/old','/different'))
 finish(p)
 tick(p,35)
 assert n(p)==1 and phase(p)=='paused' and not state(p)['navigation']

def different_origin_cannot_inherit_hold(p,q):
 go(p,q)
 move(p,'https://other.invalid/')
 tick(p,8)
 assert n(p)==1 and phase(p)=='paused' and not state(p)['navigation']

cases=[
 active_unidentified_returns, waiting_unidentified_then_landing_returns,
 unverified_standalone_holds, stop_during_unidentified_route,
 unfamiliar_chat_cannot_inherit_hold, different_origin_cannot_inherit_hold,
]
with sync_playwright() as pw:
 browser=pw.chromium.launch(executable_path=os.environ.get('CHATFLOW_CHROMIUM','/usr/bin/chromium'),headless=True,args=['--no-sandbox'])
 passed=0
 for case in cases:
  page,panel=setup_route(browser)
  try:
   case(page,panel)
   passed+=1
   print('PASS '+case.__name__,flush=True)
  except Exception:
   print('FAIL '+case.__name__,flush=True)
   traceback.print_exc()
  finally:
   page.close()
 browser.close()
print(f'RESULT {passed}/{len(cases)}',flush=True)
sys.exit(0 if passed==len(cases) else 1)
