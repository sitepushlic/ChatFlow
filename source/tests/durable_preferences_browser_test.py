"""Local Chromium UI; simulate service-worker storage, SPA and transient failures.
No live account; the production content script is the code under test.
"""
from pathlib import Path
fixture=Path(__file__).with_name('mixed_layout_test.py')
exec(compile(fixture.read_text().split('with sync_playwright() as p:')[0],str(fixture),'exec'))
import json
import sys
if len(sys.argv)>1: CONTENT=Path(sys.argv[1]).read_text()
OLD='https://chatgpt.com/g/g-p-fixture/c/old'
NEW='https://chatgpt.com/g/g-p-fixture/c/new'
PREF={'value':{'refresh':False,'refreshMinutes':14,'transfer':True,'transferMinutes':39},'preferences':{'turns':20,'work':'Продолжи по NEXT','resume':'Возобнови по HEAD'}}
code=INJECT.replace('const chrome={runtime:{sendMessage:', 't.prefs=window.__seedPrefs||{};t.failReads=0;t.failedReads=0;const chrome={runtime:{sendMessage:').replace("if(m.type==='recovery-get')return {ok:true,value:null,preferences:null};if(m.type==='recovery-save')return {ok:true};", "if(m.type==='recovery-get'){if(t.failReads>0){t.failReads--;t.failedReads++;return {ok:false};}return {ok:true,...(t.prefs[m.route]||{value:null,preferences:null})};}if(m.type==='recovery-save'){t.prefs[m.route]={value:JSON.parse(JSON.stringify(m.value)),preferences:JSON.parse(JSON.stringify(m.preferences))};return {ok:true};}")
def setup_pref(browser,prior,seed=None):
 page=browser.new_page();page.set_content(HTML);page.evaluate(CORE);page.evaluate('seed=>window.__seedPrefs=seed',seed or {});page.evaluate(code,{'source':CONTENT,'prior':prior,'mode':'normal'});panel=page.locator('#chatflow-host');panel.locator('#start').wait_for();tick(page,2);return page,panel

def edit(panel,field,value):
 panel.locator(field).fill(str(value));panel.locator(field).press('Tab');panel.locator('#recoveryStatus').filter(has_text='Настройки сохранены').wait_for()
def show(panel):
 panel.locator('#settings > summary').click();panel.locator('summary').filter(has_text='Команды и восстановление').click()

def prefs_survive(browser):
 page,panel=setup_pref(browser,3,{OLD:PREF});show(panel)
 assert panel.locator('#roll').input_value()=='20';assert panel.locator('#workPrompt').input_value()==PREF['preferences']['work'];assert panel.locator('#resumePrompt').input_value()==PREF['preferences']['resume'];assert not panel.locator('#busyRecovery').is_checked();assert panel.locator('#refreshMinutes').input_value()=='14';assert panel.locator('#transferMinutes').input_value()=='39'
 edit(panel,'#roll',12);edit(panel,'#workPrompt','Текущая команда');edit(panel,'#resumePrompt','Команда нового чата');edit(panel,'#transferMinutes',42);tick(page,2)
 saved=state(page)['prefs'];assert saved[OLD]['preferences']=={'turns':12,'work':'Текущая команда','resume':'Команда нового чата'},saved
 assert saved[OLD]['value']['transferMinutes']==42,saved
 page.close();page,panel=setup_pref(browser,3,saved);show(panel)
 assert panel.locator('#roll').input_value()=='12';assert panel.locator('#workPrompt').input_value()=='Текущая команда';assert panel.locator('#resumePrompt').input_value()=='Команда нового чата';assert panel.locator('#transferMinutes').input_value()=='42';assert not state(page)['sends'];assert state(page)['state']['phase']=='idle';page.close()

def transient_after_transfer(browser):
 seed={OLD:{**PREF,'preferences':{**PREF['preferences'],'turns':7}}};page,panel=setup_pref(browser,7,seed);start(panel);tick(page,25);assert state(page)['navigation'],state(page)
 page.evaluate('window.__next()');page.evaluate('window.__test.failReads=2');tick(page,25)
 t=state(page);assert len(t['sends'])==1 and t['sends'][0]['text']==PREF['preferences']['resume'],t
 assert t['state']['phase']=='waiting' and t['state']['armed'] and t['state']['pending']['confirmed'],t
 page.evaluate('window.__finish("First reply in new chat")');tick(page,30);t=state(page)
 assert t['failedReads']==2 and t['prefs'][NEW]['preferences']==seed[OLD]['preferences'],t
 assert t['prefs'][NEW]['value']==PREF['value'] and len(t['sends'])==2 and t['sends'][1]['text']==PREF['preferences']['work'],t
 page.close()

def missing_button_recovers(browser):
 page,panel=setup_pref(browser,7);start(panel);tick(page,25);assert state(page)['navigation'];page.evaluate('window.__next()')
 page.evaluate('document.querySelector("#composer-submit-button").hidden=true');tick(page,15);t=state(page);assert not t['sends'] and t['state']['armed'] and t['state']['phase']=='rollover',t
 assert page.locator('#prompt-textarea').inner_text()==RESUME
 page.evaluate('document.querySelector("#composer-submit-button").hidden=false');tick(page,55);t=state(page);assert len(t['sends'])==1 and t['state']['phase']=='waiting',t;page.close()

def missing_button_manual_stop(browser):
 page,panel=setup_pref(browser,7);start(panel);tick(page,25);page.evaluate('window.__next()');page.evaluate('document.querySelector("#composer-submit-button").hidden=true');tick(page,15);assert state(page)['state']['armed'];panel.locator('#stop').click();page.evaluate('document.querySelector("#composer-submit-button").hidden=false');tick(page,55);t=state(page);assert not t['sends'] and not t['state']['armed'] and t['state']['phase']=='paused',t;page.close()

def paused_before_preferences_commit(browser):
 seed={OLD:{**PREF,'preferences':{**PREF['preferences'],'turns':7}},NEW:{'value':{'refresh':True,'refreshMinutes':10,'transfer':True,'transferMinutes':30},'preferences':{'turns':7,'work':'','resume':''}}}
 page,panel=setup_pref(browser,7,seed);start(panel);tick(page,25);assert state(page)['navigation'];page.evaluate('window.__next()');page.evaluate('window.__test.failReads=100')
 tick(page,22);t=state(page);assert len(t['sends'])==1 and t['state']['phase']=='waiting',t
 panel.locator('#stop').click();tick(page,5);page.evaluate('window.__test.failReads=0');tick(page,20);show(panel)
 t=state(page);assert t['state']['phase']=='paused' and not t['state']['armed'] and len(t['sends'])==1,t
 assert panel.locator('#workPrompt').input_value()==PREF['preferences']['work'],t
 assert panel.locator('#resumePrompt').input_value()==PREF['preferences']['resume'],t
 assert panel.locator('#transferMinutes').input_value()=='39',t
 assert t['prefs'][NEW]==seed[OLD],t
 page.close()

with sync_playwright() as pw:
 browser=pw.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox']);passed=0
 for fn in [prefs_survive,transient_after_transfer,missing_button_recovers,missing_button_manual_stop,paused_before_preferences_commit]:
  try:fn(browser);passed+=1;print('PASS: '+fn.__name__,flush=True)
  except Exception as e:print('FAIL: '+fn.__name__+' | '+str(e)[:2500],flush=True)
 browser.close();print(f'RESULT {passed}/5 PASS',flush=True)
 if passed!=5:raise SystemExit(1)
