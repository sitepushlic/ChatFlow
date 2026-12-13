"""Local DOM tests with simulated navigation, server, clock and storage."""
from pathlib import Path
import os, json
fixture=Path(__file__).with_name('mixed_layout_test.py')
exec(compile(fixture.read_text().split('with sync_playwright() as p:')[0],str(fixture),'exec'))
if os.environ.get('CHATFLOW_CONTENT'): CONTENT=Path(os.environ['CHATFLOW_CONTENT']).read_text()
ROOT='/g/g-p-fixture/project'; URL='https://chatgpt.com'+ROOT
INJECT=INJECT.replace('seq:0,path:', 'seq:0,online:true,navigations:[],menuClicks:0,path:').replace('const navigator={locks:', 'const navigator={get onLine(){return t.online},locks:').replace('assign(v){t.navigation=v}', 'assign(v){t.navigation=v;t.navigations.push(v)},reload(){t.navigation=this.href;t.navigations.push(this.href)}')
def go(p,q,hide=True):
 start(q)
 for _ in range(25):
  tick(p,1)
  if state(p)['navigation']:break
 assert state(p)['navigation']==URL,state(p)['navigation'];p.evaluate('window.__next()')
 if hide:p.evaluate('document.querySelector(\'[data-type="unified-composer"]\').hidden=true')
def unhide(p):p.evaluate('document.querySelector(\'[data-type="unified-composer"]\').hidden=false')
def menu(p,kind='nav'):
 p.evaluate('''kind=>{let n=document.createElement(kind);n.innerHTML='<button>Новый чат</button>';document.body.append(n);n.firstChild.onclick=()=>{window.__test.menuClicks++;window.__test.path='/c/foreign'}}''',kind)
def no_send(p,n=0):assert len(state(p)['sends'])==n,state(p)['sends']
def status(p):return state(p)['state']['phase']
def retries(p):return state(p)['navigations'][1:]
def first_recovery(p,q):
 go(p,q);tick(p,34);assert retries(p)==[URL],retries(p);p.evaluate('window.__next()');no_send(p)
def alert(p,txt):p.evaluate('''txt=>{const el=document.createElement('div');el.setAttribute('role','alert');el.textContent=txt;document.body.append(el)}''',txt)
def wrong_sidebar(p,q):
 go(p,q);menu(p);tick(p,34);assert state(p)['menuClicks']==0;assert retries(p)==[URL],state(p);no_send(p)
def wrong_body(p,q):
 go(p,q);menu(p,'div');tick(p,34);assert state(p)['menuClicks']==0;assert retries(p)==[URL];no_send(p)
def editor_late(p,q):
 first_recovery(p,q);unhide(p);tick(p,25);assert status(p)=='waiting';assert len(state(p)['sends'])==1 and state(p)['sends'][0]['text']==RESUME
 p.evaluate('window.__finish("CONTINUE")');tick(p,25);assert len(state(p)['sends'])==2 and state(p)['sends'][1]['text']==WORK
def bounded(p,q):
 go(p,q);tick(p,130);assert retries(p)==[URL]*3,retries(p);assert status(p)=='paused' and state(p)['state']['terminalStop']['status']=='PROJECT_LOAD';no_send(p)
def hidden_draft(p,q):
 go(p,q);p.evaluate('document.querySelector("#prompt-textarea").textContent="Мой черновик"');tick(p,35);assert not retries(p) and status(p)=='paused';no_send(p);assert p.locator('#prompt-textarea').text_content()=='Мой черновик'
def hidden_attachment(p,q):
 go(p,q);p.evaluate('''()=>{const el=document.createElement('span');el.setAttribute('data-testid','attachment-preview');document.querySelector('[data-type="unified-composer"]').append(el)}''');tick(p,35);assert not retries(p) and status(p)=='paused';no_send(p)
def offline(p,q):
 go(p,q);p.evaluate('window.__test.online=false');tick(p,100);assert not retries(p) and status(p)=='rollover';no_send(p);p.evaluate('window.__test.online=true');tick(p,35);assert retries(p)==[URL],retries(p)
def limit(p,q):
 go(p,q);alert(p,'Usage limit reached');tick(p,35);assert not retries(p) and status(p)=='waiting';no_send(p)
def safety(p,q):
 go(p,q);alert(p,'Этот контент нельзя показать из соображений безопасности');tick(p,35);assert not retries(p) and status(p)=='paused';no_send(p)
def manual_stop(p,q):
 first_recovery(p,q);q.locator('#stop').click();tick(p,130);assert retries(p)==[URL] and status(p)=='paused';no_send(p)
def foreign_route(p,q):
 go(p,q);p.evaluate('window.__test.path="/g/g-p-other/project"');tick(p,35);assert not retries(p) and status(p)=='paused';no_send(p)
def disabled_refresh(p,q):
 q.locator('#settings summary').first.click();q.get_by_text('Команды и восстановление',exact=True).click();q.locator('#busyRecovery').uncheck();tick(p,2);go(p,q);tick(p,35);assert not retries(p) and status(p)=='paused';no_send(p)
def reload_state(p,q):
 first_recovery(p,q);saved=state(p);assert saved['state']['rollPage']['attempts']==1
 p.set_content(HTML);p.evaluate(CORE)
 src=INJECT.replace('now:0,state:null',f'now:{saved["now"]},state:'+json.dumps(saved['state'],ensure_ascii=False)).replace("path:'/g/g-p-fixture/c/old'",f"path:'{ROOT}'")
 p.evaluate('document.querySelector(\'[data-type="unified-composer"]\').hidden=true')
 p.evaluate(src,{'source':CONTENT,'prior':0,'mode':'normal'});p.locator('#chatflow-host').locator('#start').wait_for();tick(p,100)
 t=state(p);assert t['navigations']==[URL]*2 and t['state']['phase']=='paused',(t['navigations'],t['state']['phase'],t['state'].get('reason'));no_send(p)
cases=[wrong_sidebar,wrong_body,editor_late,bounded,hidden_draft,hidden_attachment,offline,limit,safety,manual_stop,foreign_route,disabled_refresh,reload_state]
with sync_playwright() as pw:
 browser=pw.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox']);passed=0
 for fn in cases:
  p,q=setup(browser,7)
  try:fn(p,q);passed+=1;print('PASS: '+fn.__name__,flush=True)
  except Exception as e:print('FAIL: '+fn.__name__+' | '+str(e)[:800],flush=True)
  finally:p.close()
 browser.close();print(f'RESULT {passed}/{len(cases)} PASS',flush=True)
 if passed!=len(cases):raise SystemExit(1)
