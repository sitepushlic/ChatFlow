"""Local production content.js with exact-route durable settings and hostile UI."""
from pathlib import Path
import sys
fixture=Path(__file__).with_name('durable_preferences_browser_test.py')
exec(compile(fixture.read_text().split('with sync_playwright() as pw:')[0],str(fixture),'exec'))
DIALOG={'value':{'refresh':True,'refreshMinutes':10,'transfer':True,'transferMinutes':30},'preferences':{'turns':30,'work':'WORK DIALOG','resume':'RESUME DIALOG'}}
FILTER={'value':DIALOG['value'],'preferences':{'turns':1,'work':'WORK FILTER','resume':'RESUME FILTER'}}
OTHER='https://chatgpt.com/g/g-p-filter/c/filter'
SAME='https://chatgpt.com/g/g-p-fixture/c/sibling'
def correct_threshold(browser):
 p,q=setup_pref(browser,1,{OLD:DIALOG,OTHER:FILTER,SAME:FILTER});start(q);tick(p,25);assert not state(p)['navigation'] and [x['text'] for x in state(p)['sends']]==['WORK DIALOG'],state(p);p.close()
def exact_threshold(browser):
 p,q=setup_pref(browser,30,{OLD:DIALOG,OTHER:FILTER,SAME:FILTER});start(q);tick(p,25);assert state(p)['navigation'] and not state(p)['sends'];p.evaluate('window.__next()');tick(p,25);assert [x['text'] for x in state(p)['sends']]==['RESUME DIALOG'],state(p);p.evaluate('window.__finish("CONTINUE")');tick(p,30);assert [x['text'] for x in state(p)['sends']]==['RESUME DIALOG','WORK DIALOG'],state(p);p.close()
def unrelated_alert(browser):
 p,q=setup_pref(browser,1,{OLD:DIALOG});p.evaluate('''()=>{let n=document.createElement('nav');n.innerHTML='<div role="alert">You have reached the maximum length for this conversation</div>';document.body.append(n)}''');start(q);tick(p,25);assert not state(p)['navigation'] and [x['text'] for x in state(p)['sends']]==['WORK DIALOG'],state(p);p.close()
def switch_same_project(browser):
 p,q=setup_pref(browser,1,{OLD:DIALOG,SAME:FILTER});show(q);assert q.locator('#resumePrompt').input_value()=='RESUME DIALOG';p.evaluate('window.__test.path="/g/g-p-fixture/c/sibling"');tick(p,5);assert q.locator('#resumePrompt').input_value()=='RESUME FILTER';p.evaluate('window.__test.path="/g/g-p-fixture/c/old"');tick(p,5);assert q.locator('#resumePrompt').input_value()=='RESUME DIALOG';start(q);tick(p,25);assert not state(p)['navigation'] and state(p)['sends'][0]['text']=='WORK DIALOG';p.close()
def frozen_across_reload(browser):
 p,q=setup_pref(browser,30,{OLD:DIALOG});start(q);tick(p,25);assert state(p)['navigation'];saved=state(p)['state'];saved['prompts']={'project':'g-p-fixture','work':'WORK FILTER','resume':'RESUME FILTER'};p.close()
 p=browser.new_page();p.set_content(HTML);p.evaluate(CORE);p.evaluate('seed=>window.__seedPrefs=seed',{OLD:DIALOG,NEW:FILTER});reloaded=code.replace('now:0,state:null','now:30000,state:'+json.dumps(saved,ensure_ascii=False)).replace("path:'/g/g-p-fixture/c/old'","path:'/g/g-p-fixture/project'");p.evaluate(reloaded,{'source':CONTENT,'prior':0,'mode':'normal'});q=p.locator('#chatflow-host');q.locator('#start').wait_for();tick(p,30);assert [x['text'] for x in state(p)['sends']]==['RESUME DIALOG'],state(p);p.close()
def safety_stops_only_current(browser):
 p,q=setup_pref(browser,1,{OLD:DIALOG});start(q);tick(p,25);p.evaluate('window.__finish("This content cannot be shown for safety reasons")');tick(p,25);assert len(state(p)['sends'])==1 and not state(p)['navigation'] and state(p)['state']['phase']=='paused',state(p);p.close()
with sync_playwright() as pw:
 browser=pw.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox']);passed=0
 for fn in [correct_threshold,exact_threshold,unrelated_alert,switch_same_project,frozen_across_reload,safety_stops_only_current]:
  try:fn(browser);passed+=1;print('PASS '+fn.__name__,flush=True)
  except Exception as e:print('FAIL '+fn.__name__+' '+str(e)[:1000],flush=True)
 browser.close();print(f'RESULT {passed}/6',flush=True)
 if passed!=6:raise SystemExit(1)
