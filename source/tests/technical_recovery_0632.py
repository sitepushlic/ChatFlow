"""Adversarial local Chromium scenarios; actual content/core, synthetic server and clock."""
from pathlib import Path
import os,sys,json
fixture=Path(__file__).with_name('durable_preferences_browser_test.py')
exec(compile(fixture.read_text().split('with sync_playwright() as pw:')[0],str(fixture),'exec'))
if os.environ.get('CHATFLOW_BASELINE_CONTENT'): CONTENT=Path(os.environ['CHATFLOW_BASELINE_CONTENT']).read_text()
if os.environ.get('CHATFLOW_BASELINE_CORE'): CORE=Path(os.environ['CHATFLOW_BASELINE_CORE']).read_text()
DIALOG={'value':{'refresh':True,'refreshMinutes':10,'transfer':True,'transferMinutes':30},'preferences':{'turns':30,'work':'WORK DIALOG','resume':'RESUME DIALOG'}}
ROOT='https://chatgpt.com/g/g-p-fixture/project'
def phase(p):return state(p)['state']['phase']
def nsend(p):return len(state(p)['sends'])
def alert(p,txt):p.evaluate('''t=>{const a=document.createElement('div');a.id='alert-test';a.setAttribute('role','alert');a.textContent=t;document.body.append(a)}''',txt)
def advance(p,n):p.evaluate('''async n=>{for(let i=0;i<n;i++){window.__test.now+=60000;await window.__test.tick()}}''',n)
def stall_exact(p,q):
 start(q);tick(p,25);assert nsend(p)==1;advance(p,29);assert not state(p)['navigation'];advance(p,2);assert state(p)['navigation']==ROOT;p.evaluate('window.__next()');tick(p,35);assert [v['text'] for v in state(p)['sends']]==['WORK DIALOG','RESUME DIALOG'],state(p)['sends']
def misleading_notice(p,q):
 alert(p,'Help: what to do if you reach maximum conversation length');start(q);tick(p,35);assert not state(p)['navigation'] and nsend(p)==1,(state(p)['navigation'],state(p)['sends'])
def negated_notice(p,q):
 alert(p,'Maximum conversation length: not reached');start(q);tick(p,35);assert not state(p)['navigation'] and nsend(p)==1,(state(p)['navigation'],state(p)['sends'])
def stale_navigation(p,q):
 alert(p,'You have reached the maximum length for this conversation');start(q);tick(p,4);assert state(p)['navigation']==ROOT; p.evaluate("document.querySelector('#alert-test').remove();window.__test.navigation=null");tick(p,40);assert not state(p)['navigation'] and nsend(p)==1 and state(p)['sends'][0]['text']=='WORK DIALOG',(state(p)['navigation'],state(p)['sends'],phase(p))
def duplicate_button(p,q):
 p.evaluate('''()=>{let b=document.createElement('button');b.type='button';b.id='extra';b.setAttribute('aria-label','Отправить');b.textContent='Other';b.onclick=()=>window.__test.badClicks=(window.__test.badClicks||0)+1;document.querySelector('form').append(b)}''');start(q);tick(p,35);assert nsend(p)==0 and not state(p).get('badClicks') and phase(p)=='active',phase(p);p.evaluate("document.querySelector('#extra').remove()");tick(p,50);assert nsend(p)==1 and state(p)['sends'][0]['text']=='WORK DIALOG' and not state(p).get('badClicks')
def delayed_button(p,q):
 p.evaluate('document.querySelector("#composer-submit-button").disabled=true');start(q);tick(p,250);assert nsend(p)==0 and phase(p)=='paused' and state(p)['state'].get('technicalHold'),(phase(p),state(p)['state'].get('reason'));p.evaluate('document.querySelector("#composer-submit-button").disabled=false');tick(p,60);assert nsend(p)==1 and phase(p)=='waiting',(phase(p),state(p)['state'].get('reason'),state(p)['sends'])
def delayed_button_manual_stop(p,q):
 p.evaluate('document.querySelector("#composer-submit-button").disabled=true');start(q);tick(p,250);q.locator('#stop').click();p.evaluate('document.querySelector("#composer-submit-button").disabled=false');tick(p,60);assert nsend(p)==0 and phase(p)=='paused' and not state(p)['state'].get('technicalHold') and not state(p)['state']['armed']
def delayed_button_user_draft(p,q):
 p.evaluate('document.querySelector("#composer-submit-button").disabled=true');start(q);tick(p,250);p.locator('#prompt-textarea').fill('Личный черновик');p.evaluate('document.querySelector("#composer-submit-button").disabled=false');tick(p,60);assert nsend(p)==0 and p.locator('#prompt-textarea').text_content()=='Личный черновик' and not state(p)['state'].get('technicalHold')
def delayed_button_safety(p,q):
 p.evaluate('document.querySelector("#composer-submit-button").disabled=true');start(q);tick(p,250);alert(p,'Этот контент нельзя показать из соображений безопасности');p.evaluate('document.querySelector("#composer-submit-button").disabled=false');tick(p,60);assert nsend(p)==0 and phase(p)=='paused' and not state(p)['state'].get('technicalHold') and state(p)['state']['terminalStop']['status']=='SAFETY'
def delayed_button_limit(p,q):
 p.evaluate('document.querySelector("#composer-submit-button").disabled=true');start(q);tick(p,250);alert(p,'Usage limit reached');p.evaluate('document.querySelector("#composer-submit-button").disabled=false');tick(p,60);assert nsend(p)==0 and phase(p)=='active' and not state(p)['state'].get('technicalHold')
def delayed_resume(p,q):
 start(q);tick(p,25);assert state(p)['navigation']==ROOT;p.evaluate('window.__next();document.querySelector("#composer-submit-button").disabled=true');tick(p,250);assert nsend(p)==0 and state(p)['state'].get('technicalHold');p.evaluate('document.querySelector("#composer-submit-button").disabled=false');tick(p,60);assert nsend(p)==1 and state(p)['sends'][0]['text']=='RESUME DIALOG' and phase(p)=='waiting',(phase(p),state(p)['state'].get('reason'),state(p)['sends'])
def delayed_reload(p,q):
 p.evaluate('document.querySelector("#composer-submit-button").disabled=true');start(q);tick(p,250);saved=state(p);assert saved['state'].get('technicalHold');p.set_content(HTML);p.evaluate(CORE);p.evaluate('seed=>window.__seedPrefs=seed',saved['prefs']);p.evaluate(code.replace('now:0,state:null','now:'+str(saved['now']+1000)+',state:'+json.dumps(saved['state'],ensure_ascii=False)),{'source':CONTENT,'prior':1,'mode':'normal'});p.locator('#chatflow-host').locator('#start').wait_for();tick(p,65);assert nsend(p)==1 and state(p)['sends'][0]['text']=='WORK DIALOG' and phase(p)=='waiting',(phase(p),state(p)['state'].get('reason'))
def delayed_wrong_chat(p,q):
 p.evaluate('document.querySelector("#composer-submit-button").disabled=true');start(q);tick(p,250);assert state(p)['state'].get('technicalHold');p.evaluate('window.__test.path="/g/g-p-fixture/c/sibling"');p.evaluate('document.querySelector("#composer-submit-button").disabled=false');tick(p,60);assert nsend(p)==0 and not state(p)['state'].get('technicalHold') and phase(p)=='paused'
def delayed_settings_changed(p,q):
 p.evaluate('document.querySelector("#composer-submit-button").disabled=true');start(q);tick(p,250);assert state(p)['state'].get('technicalHold');show(q);edit(q,'#workPrompt','NEW WORK');p.evaluate('document.querySelector("#composer-submit-button").disabled=false');tick(p,60);assert nsend(p)==0 and not state(p)['state'].get('technicalHold') and not state(p)['state']['armed']
cases=[(stall_exact,1),(misleading_notice,1),(negated_notice,1),(stale_navigation,1),(duplicate_button,1),(delayed_button,1),(delayed_button_manual_stop,1),(delayed_button_user_draft,1),(delayed_button_safety,1),(delayed_button_limit,1),(delayed_resume,30),(delayed_reload,1),(delayed_wrong_chat,1),(delayed_settings_changed,1)]
with sync_playwright() as pw:
 browser=pw.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox']);passed=0
 for fn,prior in cases:
  p,q=setup_pref(browser,prior,{OLD:DIALOG})
  try:fn(p,q);passed+=1;print('PASS '+fn.__name__,flush=True)
  except Exception as e:print('FAIL '+fn.__name__+' '+repr(e)[:700],flush=True)
  finally:p.close()
 browser.close();print(f'RESULT {passed}/{len(cases)}',flush=True);sys.exit(0 if passed==len(cases) else 1)
