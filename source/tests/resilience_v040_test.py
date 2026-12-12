"""New adversarial scenarios. Real Chromium DOM; synthetic server, clock and state.
CHATFLOW_EXT selects the candidate or the unmodified baseline extension.
"""
from pathlib import Path
import os
fixture=Path(__file__).with_name('mixed_layout_test.py')
exec(compile(fixture.read_text().split('with sync_playwright() as p:')[0],str(fixture),'exec'))
EXT=Path(os.environ.get('CHATFLOW_EXT',str(Path(__file__).resolve().parents[1]/'extension')))
CORE=(EXT/'core.js').read_text(); CONTENT=(EXT/'content.js').read_text()
INJECT=INJECT.replace('({source,prior,mode})','({source,prior,mode,initialState,initialDraft,path})').replace('now:0,state:null,tick:null,sends:[],navigation:null,seq:0,path:', 'now:0,state:initialState||null,tick:null,sends:[],navigation:null,navCalls:0,seq:0,online:true,failNext:0,disableOnCommit:false,path:')
INJECT=INJECT.replace("path:'/g/g-p-fixture/c/old'", "path:path||'/g/g-p-fixture/c/old'")
INJECT=INJECT.replace('assign(v){t.navigation=v}', 'assign(v){t.navigation=v;t.navCalls++}')
INJECT=INJECT.replace('const navigator={locks:', 'const navigator={get onLine(){return t.online},locks:')
INJECT=INJECT.replace("if(m.type==='state-put'){t.state=JSON.parse(JSON.stringify(m.state));return {ok:true};}", "if(m.type==='state-put'){if(t.failNext>0){t.failNext--;return {ok:false};}t.state=JSON.parse(JSON.stringify(m.state));if(t.disableOnCommit&&t.state.pending?.clicked){t.disableOnCommit=false;document.querySelector('#composer-submit-button').disabled=true;}return {ok:true};}")
INJECT=INJECT.replace(' eval(source);',' if(initialDraft)e.textContent=initialDraft;eval(source);')
ROOT='/g/g-p-fixture/project'; OLD='/g/g-p-fixture/c/old'

def setup_new(browser,prior=3,path=OLD,initialState=None,initialDraft=None,mode='normal'):
 page=browser.new_page();page.set_content(HTML);page.evaluate(CORE);page.evaluate(INJECT,{'source':CONTENT,'prior':prior,'mode':mode,'initialState':initialState,'initialDraft':initialDraft,'path':path});panel=page.locator('#chatflow-host');panel.locator('#start').wait_for(timeout=5000);return page,panel

def phase(page):return state(page)['state']['phase']
def nsend(page):return len(state(page)['sends'])
def disabled(page,flag):page.evaluate('v=>document.querySelector("#composer-submit-button").disabled=v',flag)
def root(page,path):page.evaluate('v=>window.__test.path=v',path)
def start_wait(page,panel):start(panel);tick(page,25);assert nsend(page)==1 and phase(page)=='waiting',state(page)
def finish(page,text='Full reply'):page.evaluate('v=>window.__finish(v)',text)

def temporary_button(page,panel):
 disabled(page,True);start(panel);tick(page,25);assert nsend(page)==0 and phase(page)=='active',state(page)
 disabled(page,False);tick(page,40);assert nsend(page)==1 and phase(page)=='waiting',state(page)
def repeated_disabled(page,panel):
 disabled(page,True);start(panel);tick(page,80);assert nsend(page)==0 and phase(page)=='active' and state(page)['state']['preflightAttempts']>=2,state(page)
 disabled(page,False);tick(page,150);assert nsend(page)==1 and phase(page)=='waiting',state(page)
def user_edit_during_retry(page,panel):
 disabled(page,True);start(panel);tick(page,25);page.locator('#prompt-textarea').fill('Личный черновик');disabled(page,False);tick(page,150);assert nsend(page)==0 and phase(page)=='paused' and page.locator('#prompt-textarea').text_content()=='Личный черновик',state(page)
def stop_during_retry(page,panel):
 disabled(page,True);start(panel);tick(page,25)
 if panel.locator('#stop').is_enabled():panel.locator('#stop').click()
 disabled(page,False);tick(page,150);assert nsend(page)==0 and phase(page)=='paused',state(page)
def composer_reappears(page,panel):
 page.evaluate('document.querySelector("[data-type=unified-composer]").hidden=true');start(panel);tick(page,40);assert nsend(page)==0 and phase(page)=='active',state(page)
 page.evaluate('document.querySelector("[data-type=unified-composer]").hidden=false');tick(page,35);assert nsend(page)==1 and phase(page)=='waiting',state(page)
def composer_after_answer(page,panel):
 start_wait(page,panel);finish(page);page.evaluate('document.querySelector("[data-type=unified-composer]").hidden=true');tick(page,50);assert nsend(page)==1 and phase(page)=='waiting',state(page)
 page.evaluate('document.querySelector("[data-type=unified-composer]").hidden=false');tick(page,30);assert nsend(page)==2,state(page)
def transient_storage(page,panel):
 page.evaluate('window.__test.failNext=1');start(page.locator('#chatflow-host'));tick(page,35);assert nsend(page)==1 and phase(page)=='waiting',state(page)
def click_commit_race(page,panel):
 page.evaluate('window.__test.disableOnCommit=true');start(panel);tick(page,25);assert nsend(page)==0 and phase(page)=='active' and not state(page)['state'].get('uncertain'),state(page)
 disabled(page,False);tick(page,50);assert nsend(page)==1 and phase(page)=='waiting',state(page)
def regular_chat(page,panel):
 root(page,'/c/plain');tick(page,2);assert panel.locator('#roll').is_disabled() and panel.locator('#new').is_disabled();start_wait(page,panel);finish(page);tick(page,25);assert nsend(page)==2 and not state(page)['navigation'],state(page)
def regular_chat_threshold(page,panel):
 root(page,'/c/plain');tick(page,2);start_wait(page,panel);assert nsend(page)==1 and not state(page)['navigation'],state(page)
def regular_chat_context(page,panel):
 root(page,'/c/plain');tick(page,2);page.evaluate("document.body.insertAdjacentHTML('beforeend','<div role=alert>maximum conversation length</div>')");start(panel);tick(page,25);assert nsend(page)==0 and phase(page)=='paused' and not state(page)['navigation'],state(page)
def regular_chat_route_change(page,panel):
 root(page,'/c/plain');tick(page,2);start_wait(page,panel);root(page,'/c/other');tick(page,3);assert nsend(page)==1 and phase(page)=='paused',state(page)
def unsupported_gpt(page,panel):
 root(page,'/g/g-custom/c/other');tick(page,2);start(panel);tick(page,25);assert nsend(page)==0 and phase(page)=='paused',state(page)
def existing_chat_route_bounce(page,panel):
 start_wait(page,panel);root(page,ROOT);tick(page,15);assert nsend(page)==1 and phase(page)=='waiting',state(page)
 root(page,OLD);finish(page);tick(page,30);assert nsend(page)==2 and phase(page)=='waiting',state(page)
def pending_route_bounce(page,panel):
 start(panel)
 for _ in range(25):
  tick(page,1)
  if nsend(page):break
 assert nsend(page)==1 and phase(page)=='sending',state(page)
 root(page,ROOT);tick(page,15);assert nsend(page)==1 and phase(page)=='sending',state(page)
 root(page,OLD);finish(page);tick(page,30);assert nsend(page)==2 and phase(page)=='waiting',state(page)
def offline_route_bounce(page,panel):
 start_wait(page,panel);root(page,ROOT);page.evaluate('window.__test.online=false');tick(page,200);assert nsend(page)==1 and phase(page)=='waiting',state(page)
 page.evaluate('window.__test.online=true');root(page,OLD);finish(page);tick(page,30);assert nsend(page)==2 and phase(page)=='waiting',state(page)
def navigate_retry(page,panel):
 start(panel)
 for _ in range(25):
  tick(page,1)
  if state(page)['navigation']:break
 assert state(page)['navigation'] and nsend(page)==0,state(page);page.evaluate('window.__test.navigation=null');tick(page,30);assert state(page)['navigation'] and 2<=state(page)['navCalls']<=3,state(page)
 page.evaluate('window.__next()');tick(page,25);assert nsend(page)==1 and state(page)['sends'][0]['text']==RESUME and phase(page)=='waiting',state(page)
def navigate_retry_draft(page,panel):
 start(panel)
 for _ in range(25):
  tick(page,1)
  if state(page)['navigation']:break
 assert state(page)['navCalls']==1,state(page);page.evaluate('window.__test.navigation=null');page.locator('#prompt-textarea').fill('Мой черновик');tick(page,40);assert nsend(page)==0 and state(page)['navCalls']==1 and page.locator('#prompt-textarea').text_content()=='Мой черновик',state(page)
def navigate_retry_bound(page,panel):
 start(panel);tick(page,200);assert nsend(page)==0 and phase(page)=='paused' and state(page)['navCalls']==3,state(page)
def reload_before_click(browser):
 page,panel=setup_new(browser);disabled(page,True);start(panel);tick(page,25);st=state(page)['state'];draft=page.locator('#prompt-textarea').text_content();page.close();assert st['phase']=='active' and draft==WORK,st
 page,panel=setup_new(browser,initialState=st,initialDraft=draft);tick(page,150);assert nsend(page)==1 and phase(page)=='waiting',state(page);page.close()
def reload_in_preflight(browser):
 page,panel=setup_new(browser);st=state(page)['state'];page.close();st.update(phase='sending',project='g-p-fixture',chat='old',pending={'kind':'work','route':OLD,'text':WORK,'clicked':False},turns=7)
 page,panel=setup_new(browser,initialState=st,initialDraft=WORK);tick(page,30);assert nsend(page)==1 and phase(page)=='waiting',state(page);page.close()

cases=[(temporary_button,3),(repeated_disabled,3),(user_edit_during_retry,3),(stop_during_retry,3),(composer_reappears,3),(composer_after_answer,3),(transient_storage,3),(click_commit_race,3),(regular_chat,3),(regular_chat_threshold,8),(regular_chat_context,3),(regular_chat_route_change,3),(unsupported_gpt,3),(existing_chat_route_bounce,3),(pending_route_bounce,3),(offline_route_bounce,3),(navigate_retry,7),(navigate_retry_draft,7),(navigate_retry_bound,7)]
with sync_playwright() as p:
 browser=p.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox']);passed=0
 for fn,prior in cases:
  page,panel=setup_new(browser,prior)
  try:fn(page,panel);passed+=1;print('PASS: '+fn.__name__,flush=True)
  except Exception as e:print('FAIL: '+fn.__name__+' | '+str(e)[:1200],flush=True)
  finally:page.close()
 for fn in [reload_before_click,reload_in_preflight]:
  try:fn(browser);passed+=1;print('PASS: '+fn.__name__,flush=True)
  except Exception as e:print('FAIL: '+fn.__name__+' | '+str(e)[:1200],flush=True)
 browser.close();total=len(cases)+2;print(f'RESULT {passed}/{total} PASS',flush=True)
 if passed!=total:raise SystemExit(1)
