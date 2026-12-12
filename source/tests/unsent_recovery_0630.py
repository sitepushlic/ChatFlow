"""Production content.js on a local Chromium DOM. No network/model requests."""
from pathlib import Path
import json,sys,os
fixture=Path(__file__).with_name('mixed_layout_test.py')
exec(compile(fixture.read_text().split('with sync_playwright() as p:')[0],str(fixture),'exec'))
if os.environ.get('CHATFLOW_BASELINE_CONTENT'): CONTENT=Path(os.environ['CHATFLOW_BASELINE_CONTENT']).read_text()
INJECT=INJECT.replace("const m=document.querySelector('#messages'),e=document.querySelector('#prompt-textarea'),b=document.querySelector('#composer-submit-button');", "const m=document.querySelector('#messages'),b=document.querySelector('#composer-submit-button');let e=document.querySelector('#prompt-textarea');")
INJECT=INJECT.replace('t.state=JSON.parse(JSON.stringify(m.state));return {ok:true};', '''t.state=JSON.parse(JSON.stringify(m.state));if(t.remount&&m.state.phase==='sending'&&m.state.pending?.clicked){const kind=t.remount;t.remount=null;const fresh=e.cloneNode(true);if(kind==='empty')fresh.innerHTML='<p><br></p>';e.replaceWith(fresh);e=fresh;}return {ok:true};''')
def n(p):return len(state(p)['sends'])
def s(p):return state(p)['state']
def check_recovered(p):
 tick(p,35);assert n(p)==1 and s(p)['phase']=='waiting' and state(p)['sends'][0]['text']==WORK,(s(p).get('reason'),state(p)['sends']);assert not state(p)['navigation']
 p.evaluate('window.__finish("CONTINUE")');tick(p,20);assert n(p)==2 and state(p)['sends'][1]['text']==WORK,(s(p).get('reason'),state(p)['sends'])
def disabled(p,q):
 p.locator('#composer-submit-button').evaluate('e=>e.disabled=true');start(q);tick(p,30);assert n(p)==0 and s(p)['phase']=='active' and p.locator('#prompt-textarea').text_content()==WORK
 p.locator('#composer-submit-button').evaluate('e=>e.disabled=false');check_recovered(p)
def hidden(p,q):
 p.locator('#composer-submit-button').evaluate('e=>e.hidden=true');start(q);tick(p,30);assert n(p)==0 and s(p)['phase']=='active';p.locator('#composer-submit-button').evaluate('e=>e.hidden=false');check_recovered(p)
def remount(p,q,mode):
 p.evaluate('v=>window.__test.remount=v',mode);start(q);check_recovered(p)
def user_edit(p,q):
 p.locator('#composer-submit-button').evaluate('e=>e.disabled=true');start(q);tick(p,25);assert n(p)==0 and s(p)['phase']=='active';p.locator('#prompt-textarea').fill('Личный черновик');p.locator('#composer-submit-button').evaluate('e=>e.disabled=false');tick(p,40);assert n(p)==0 and s(p)['phase']=='paused' and p.locator('#prompt-textarea').text_content()=='Личный черновик'
def foreign_tail(p,q):
 p.locator('#composer-submit-button').evaluate('e=>e.disabled=true');start(q);tick(p,25);p.evaluate('window.__user("Other request");window.__native("Other reply", "pair")');p.locator('#composer-submit-button').evaluate('e=>e.disabled=false');tick(p,40);assert n(p)==0 and s(p)['phase']=='paused'
def reload(p,q):
 p.locator('#composer-submit-button').evaluate('e=>e.disabled=true');start(q);tick(p,25);saved=s(p);assert saved['retryDraft']['text']==WORK and not saved.get('pending');p.set_content(HTML);p.evaluate(CORE);p.evaluate(INJECT.replace('now:0,state:null','now:30000,state:'+json.dumps(saved,ensure_ascii=False)),{'source':CONTENT,'prior':3,'mode':'normal'});p.locator('#chatflow-host').locator('#start').wait_for();check_recovered(p)
def safety(p,q):
 p.locator('#composer-submit-button').evaluate('e=>e.disabled=true');start(q);tick(p,25);p.evaluate('''()=>{let a=document.createElement('div');a.setAttribute('role','alert');a.textContent='Этот контент нельзя показать из соображений безопасности';document.body.append(a)}''');p.locator('#composer-submit-button').evaluate('e=>e.disabled=false');tick(p,40);assert n(p)==0 and s(p)['phase']=='paused' and s(p)['terminalStop']['status']=='SAFETY'
def manual(p,q):
 p.locator('#composer-submit-button').evaluate('e=>e.disabled=true');start(q);tick(p,25);q.locator('#stop').click();p.locator('#composer-submit-button').evaluate('e=>e.disabled=false');tick(p,40);assert n(p)==0 and s(p)['phase']=='paused' and not s(p)['armed']
def permanent(p,q):
 p.locator('#composer-submit-button').evaluate('e=>e.disabled=true');start(q);tick(p,250);assert n(p)==0 and s(p)['phase']=='paused' and p.locator('#prompt-textarea').text_content()==WORK
cases=[('disabled button returns',disabled),('hidden button returns',hidden),('editor remount with draft',lambda p,q:remount(p,q,'copy')),('editor remount without draft',lambda p,q:remount(p,q,'empty')),('manual draft protected',user_edit),('foreign message cancels retry',foreign_tail),('reload unsent draft',reload),('safety warning cancels retry',safety),('manual stop cancels retry',manual),('permanent button fault pauses',permanent)]
with sync_playwright() as pw:
 browser=pw.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox']);passed=0
 for name,fn in cases:
  p,q=setup(browser,3)
  try:fn(p,q);passed+=1;print('PASS '+name,flush=True)
  except Exception as e:print('FAIL '+name+' '+repr(e)[:1000],flush=True)
  finally:p.close()
 browser.close();print(f'RESULT {passed}/{len(cases)}',flush=True);sys.exit(0 if passed==len(cases) else 1)
