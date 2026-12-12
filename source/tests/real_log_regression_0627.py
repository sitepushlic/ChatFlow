"""Fault injection against production content/core in local Chromium; no live ChatGPT requests.
Usage: python tests/real_log_regression_0627.py [baseline content.js].
"""
from pathlib import Path
import sys,json
fixture=Path(__file__).with_name('mixed_layout_test.py')
exec(compile(fixture.read_text().split('with sync_playwright() as p:')[0],str(fixture),'exec'))
if len(sys.argv)>1: CONTENT=Path(sys.argv[1]).read_text()
INJECT=INJECT.replace('seq:0,path:', 'seq:0,diagnostics:[],fakeClicks:0,path:').replace("if(m.type==='recovery-get')", "if(m.type==='diagnostic-event'){t.diagnostics.push(m.data);return {ok:true};}if(m.type==='recovery-get')").replace("t.state=JSON.parse(JSON.stringify(m.state));return {ok:true};", "t.state=JSON.parse(JSON.stringify(m.state));if(t.hideBeforeFill&&m.state.phase==='sending'&&!m.state.pending?.clicked){t.hideBeforeFill=false;document.querySelector('#prompt-textarea').hidden=true;}if(t.pluginBeforeClick&&m.state.phase==='sending'&&m.state.pending?.clicked){t.pluginBeforeClick=false;let chip=document.createElement('span');chip.dataset.testid='app-chip';chip.textContent='Selected app';document.querySelector('[data-type=unified-composer]').append(chip);}return {ok:true};")
ROOT='https://chatgpt.com/g/g-p-fixture/project'
def phase(p):return state(p)['state']['phase']
def nsend(p):return len(state(p)['sends'])
def reason(p):return state(p)['state'].get('reason','')
def go(p,q):
 start(q);tick(p,25);assert state(p)['navigation']==ROOT,state(p)['navigation'];p.evaluate('window.__next()')
def chip(p):p.evaluate('''()=>{let e=document.createElement('span');e.dataset.testid='app-chip';e.textContent='Selected app';document.querySelector('[data-type=unified-composer]').append(e)}''')
def hydration(p,q):
 start(q);tick(p,4);assert nsend(p)==0,state(p)['sends'];p.evaluate('window.__user("Loaded request");window.__native("Loaded answer", "pair")');tick(p,25);assert nsend(p)==1 and phase(p)=='waiting',(reason(p),state(p)['sends'])
def editor_flicker(p,q):
 p.evaluate('window.__test.hideBeforeFill=true');start(q);tick(p,18);assert phase(p)=='active' and nsend(p)==0,(phase(p),reason(p));p.evaluate('document.querySelector("#prompt-textarea").hidden=false');tick(p,30);assert nsend(p)==1 and phase(p)=='waiting',(phase(p),reason(p))
def root_editor_flicker(p,q):
 go(p,q);p.evaluate('window.__test.hideBeforeFill=true');tick(p,15);assert nsend(p)==0 and phase(p)=='rollover',(phase(p),reason(p));p.evaluate('document.querySelector("#prompt-textarea").hidden=false');tick(p,35);assert nsend(p)==1 and phase(p)=='waiting' and state(p)['sends'][0]['text']==RESUME,(phase(p),reason(p),state(p)['sends']);p.evaluate('window.__finish("CONTINUE")');tick(p,25);assert nsend(p)==2 and state(p)['sends'][1]['text']==WORK

def plugin_current(p,q):
 chip(p);start(q);tick(p,25);assert nsend(p)==0 and phase(p)=='paused' and 'плагин' in reason(p),(phase(p),reason(p),state(p)['sends'])
def plugin_root(p,q):
 go(p,q);chip(p);tick(p,25);assert nsend(p)==0 and phase(p)=='paused' and 'плагин' in reason(p),(phase(p),reason(p),state(p)['sends'])
def plugin_race(p,q):
 p.evaluate('window.__test.pluginBeforeClick=true');start(q);tick(p,25);assert nsend(p)==0 and phase(p)=='paused',(phase(p),reason(p),state(p)['sends'])
def focus_stolen(p,q):
 p.evaluate('''()=>{const x=document.createElement('div');x.id='foreign';x.contentEditable='true';document.body.append(x);document.querySelector('#prompt-textarea').focus=()=>x.focus()}''');start(q);tick(p,25);assert nsend(p)==0 and p.locator('#foreign').text_content()=='' and phase(p)=='paused',(phase(p),reason(p),p.locator('#foreign').text_content())
def false_nav_send(p,q):
 p.evaluate('''()=>{const b=document.querySelector('#composer-submit-button');b.id='unrecognized-control';b.removeAttribute('aria-label');const nav=document.createElement('nav');nav.innerHTML='<button type="button" aria-label="Отправить">Fake</button>';document.querySelector('form').append(nav);nav.firstChild.onclick=()=>window.__test.fakeClicks++}''');start(q);tick(p,25);assert state(p)['fakeClicks']==0 and nsend(p)==0,(state(p)['fakeClicks'],reason(p))
def trigger_threshold(p,q):
 start(q);tick(p,25);events=state(p)['diagnostics'];r=[e for e in events if e['code']=='rollover-intent'];assert len(r)==1 and r[0]['detail']=='threshold' and r[0]['round']==7 and r[0]['threshold']==7,(r,events[-2:]);assert state(p)['navigation']==ROOT

def trigger_manual(p,q):
 start(q);tick(p,25);q.locator('#new').click();p.evaluate('window.__finish("CONTINUE")');tick(p,25);r=[e for e in state(p)['diagnostics'] if e['code']=='rollover-intent'];assert len(r)==1 and r[0]['detail']=='manual',(r,reason(p));assert state(p)['navigation']==ROOT

def stale_clock(p,q):
 # Simulate persisted state immediately after a prior command; the restored
 # stall clock is 30 minutes old but the current confirmed send is only 18m old.
 start(q);tick(p,25);saved=state(p)['state'];assert phase(p)=='waiting';saved['pending']['text']='Manually sent';saved['pending']['confirmedUsers']=4;saved['pending']['confirmedUserId']='';saved['pending']['sentAt']=720000;saved['pending']['answerId']='reply-3';saved['round']=3
 sig=p.evaluate('''()=>{let C=ChatFlowCore;return C.fingerprint(JSON.stringify(['https://chatgpt.com/g/g-p-fixture/c/old',C.fingerprint('Manually sent'),'reply-4',C.fingerprint('Partial'),true]))}''')
 saved['stallClock']={'sig':sig,'since':0,'seen':1799000};p.set_content(HTML);p.evaluate(CORE)
 src=INJECT.replace('now:0,state:null','now:1800000,state:'+json.dumps(saved,ensure_ascii=False))
 p.evaluate(src,{'source':CONTENT,'prior':3,'mode':'busy'});p.locator('#chatflow-host').locator('#start').wait_for();tick(p,5);assert not state(p)['navigation'] and phase(p)=='waiting',(phase(p),reason(p),state(p)['navigation'])
 # The stored clock is accepted once actual elapsed send time reaches the threshold.
 p.evaluate('''async()=>{for(let i=0;i<13;i++){window.__test.now+=60000;await window.__test.tick()}}''');assert state(p)['navigation']==ROOT,(reason(p),state(p)['navigation'])

def stop_priority(p,q):
 start(q);tick(p,25);p.evaluate('window.__finish("BLOCKED — требуется пользователь")');tick(p,25);assert nsend(p)==1 and phase(p)=='paused' and not state(p)['navigation']

cases=[(hydration,0),(editor_flicker,3),(root_editor_flicker,7),(plugin_current,3),(plugin_root,7),(plugin_race,3),(focus_stolen,3),(false_nav_send,3),(trigger_threshold,7),(trigger_manual,3),(stale_clock,3),(stop_priority,3)]
with sync_playwright() as pw:
 browser=pw.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox']);passed=0
 for fn,prior in cases:
  p,q=setup(browser,prior)
  try:fn(p,q);passed+=1;print('PASS: '+fn.__name__,flush=True)
  except Exception as e:print('FAIL: '+fn.__name__+' | '+str(e)[:800],flush=True)
  finally:p.close()
 browser.close();print(f'RESULT {passed}/{len(cases)} PASS',flush=True)
 if passed!=len(cases):raise SystemExit(1)
