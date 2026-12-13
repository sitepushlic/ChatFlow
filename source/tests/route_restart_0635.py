"""Local Chromium regression: same conversation route changes, no live account."""
from pathlib import Path
import sys,traceback,os
fixture=Path(__file__).with_name('durable_preferences_browser_test.py')
exec(compile(fixture.read_text().split('with sync_playwright() as pw:')[0],str(fixture),'exec'))
if len(sys.argv)>1: CONTENT=Path(sys.argv[1]).read_text()
if len(sys.argv)>2: CORE=Path(sys.argv[2]).read_text()
ID='0123456789abcdef0123456789abcdef'; OTHER='fedcba9876543210fedcba9876543210'
ORIG='/g/g-p-'+ID+'-original/c/old'; ALIAS='/g/g-p-'+ID+'-renamed/c/old'; UNKNOWN='/g/g-p-'+OTHER+'-other/c/old'; BASE='https://chatgpt.com'
P={'value':{'refresh':True,'refreshMinutes':14,'transfer':True,'transferMinutes':39},'preferences':{'turns':30,'work':'WORK CURRENT CHAT','resume':'RESUME CURRENT CHAT','countTransfer':True}}
script=code.replace("path:'/g/g-p-fixture/c/old'", "path:'"+ORIG+"'").replace("if(m.type==='state-put'){t.state=", "if(m.type==='state-put'){if(t.failWrites>0){t.failWrites--;return {ok:false};}t.state=")
def setup_route(browser):
 p=browser.new_page();p.set_content(HTML);p.evaluate(CORE);p.evaluate('seed=>window.__seedPrefs=seed',{BASE+ORIG:P});p.evaluate(script,{'source':CONTENT,'prior':3,'mode':'normal'});q=p.locator('#chatflow-host');q.locator('#start').wait_for();tick(p,2);return p,q
def move(p,path):p.evaluate('(v)=>window.__test.path=v',path)
def n(p):return len(state(p)['sends'])
def phase(p):return state(p)['state']['phase']
def go(p,q):
 start(q);tick(p,25);assert n(p)==1 and phase(p)=='waiting',(phase(p),state(p)['state'].get('reason'));assert state(p)['sends'][0]['text']==P['preferences']['work']
def assert_wait(p):
 t=state(p);assert n(p)==1 and phase(p)=='waiting' and t['state']['pending']['confirmed'] and t['state']['armed'] and not t['navigation'],(phase(p),t['state'].get('reason'))
def finish(p):p.evaluate('window.__finish("CONTINUE")')
def assert_next(p,path):
 t=state(p);assert n(p)==2 and phase(p)=='waiting' and t['sends'][1]=={'path':path,'text':P['preferences']['work']},(t['sends'],phase(p),t['state'].get('reason'))
def same_chat_returns(p,q):
 go(p,q);move(p,UNKNOWN);tick(p,10);assert_wait(p);move(p,ORIG);finish(p);tick(p,35);assert_next(p,ORIG)
def stable_slug_persistent(p,q):
 go(p,q);move(p,ALIAS);tick(p,8);assert_wait(p);finish(p);tick(p,60);assert_next(p,ALIAS);t=state(p);assert t['prefs'][BASE+ALIAS]==P and t['state']['round']>=4 and t['state']['turns']==30,t['prefs']
def unknown_never_sends(p,q):
 go(p,q);move(p,UNKNOWN);finish(p);tick(p,60);assert_wait(p);assert q.locator('#start').is_enabled()
def manual_return_button(p,q):
 go(p,q);move(p,UNKNOWN);finish(p);tick(p,8);assert_wait(p);assert q.locator('#start').is_enabled();start(q);tick(p,3);assert state(p)['navigation']==BASE+ORIG and n(p)==1;move(p,ORIG);p.evaluate('window.__test.navigation=null');tick(p,35);assert_next(p,ORIG)
def draft_protected(p,q):
 go(p,q);move(p,ALIAS);finish(p);p.locator('#prompt-textarea').fill('Личный черновик');tick(p,45);assert_wait(p);start(q);tick(p,3);assert n(p)==1 and not state(p)['navigation'] and p.locator('#prompt-textarea').text_content()=='Личный черновик'
def stop_is_final(p,q):
 go(p,q);move(p,ALIAS);tick(p,4);q.locator('#stop').click();move(p,ORIG);finish(p);tick(p,45);assert n(p)==1 and phase(p)=='paused' and not state(p)['state']['armed']
def foreign_chat_never_sends(p,q):
 go(p,q);move(p,UNKNOWN.replace('/old','/different'));tick(p,6);assert phase(p)=='paused' and n(p)==1 and not state(p)['navigation']
def start_after_unknown_route(p,q):
 move(p,'/');tick(p,3);assert q.locator('#start').is_enabled();start(q);tick(p,2);assert q.locator('#state').get_attribute('data-phase')=='paused' and 'Открой существующий' in q.locator('#reason').text_content(),(phase(p),q.locator('#reason').text_content());move(p,ORIG);tick(p,8);start(q);tick(p,30);assert n(p)==1 and phase(p)=='waiting'
def storage_retry(p,q):
 p.evaluate('window.__test.failWrites=3');start(q);tick(p,20);assert n(p)==0 and q.locator('#start').is_enabled();p.evaluate('window.__test.failWrites=0');start(q);tick(p,35);assert n(p)==1 and phase(p)=='waiting',(state(p)['sends'],phase(p),q.locator('#reason').text_content())
def safety_during_hold(p,q):
 go(p,q);move(p,ALIAS);p.evaluate('window.__finish("Этот контент нельзя показать из соображений безопасности")');tick(p,35);assert n(p)==1 and phase(p)=='paused' and not state(p)['navigation'] and not q.locator('#start').is_enabled(),state(p)
def quota_during_hold(p,q):
 go(p,q);move(p,ALIAS);p.evaluate('''()=>{const a=document.createElement('div');a.setAttribute('role','alert');a.textContent='Usage limit reached';document.body.append(a)}''');tick(p,35);assert n(p)==1 and phase(p)=='waiting' and not state(p)['navigation']
cases=[same_chat_returns,stable_slug_persistent,unknown_never_sends,manual_return_button,draft_protected,stop_is_final,foreign_chat_never_sends,start_after_unknown_route,storage_retry,safety_during_hold,quota_during_hold]
with sync_playwright() as pw:
 browser=pw.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox']);passed=0
 for fn in cases:
  if os.environ.get('ONLY') and fn.__name__!=os.environ['ONLY']:continue
  p,q=setup_route(browser)
  try:fn(p,q);passed+=1;print('PASS '+fn.__name__,flush=True)
  except Exception as e:print('FAIL '+fn.__name__+' '+repr(e)[:800],flush=True);traceback.print_exc()
  finally:p.close()
 browser.close();print(f'RESULT {passed}/{len(cases)}',flush=True);sys.exit(0 if passed==len(cases) else 1)
