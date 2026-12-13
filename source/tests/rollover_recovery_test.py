"""Regression tests for the first command in a transferred chat (local DOM only)."""
from pathlib import Path
fixture=Path(__file__).with_name('mixed_layout_test.py')
exec(compile(fixture.read_text().split('with sync_playwright() as p:')[0],str(fixture),'exec'))
ROOT='/g/g-p-fixture/project'
NEW='/g/g-p-fixture/c/new'

def move(page,panel):
 panel.locator('#roll').fill('7');panel.locator('#roll').press('Tab');start(panel);tick(page,25)
 assert state(page)['navigation'],state(page)
 page.evaluate('window.__next()')

def first(page,panel):
 move(page,panel);tick(page,25)
 t=state(page);assert len(t['sends'])==1 and t['sends'][0]['text']==RESUME and t['state']['phase']=='waiting',t

def route_bounce(page,panel):
 first(page,panel)
 page.evaluate('(path)=>window.__test.path=path',ROOT);tick(page,15)
 t=state(page);assert t['state']['phase']=='waiting' and len(t['sends'])==1,t
 page.evaluate('(path)=>window.__test.path=path',NEW);page.evaluate('window.__finish("First reply in new chat")');tick(page,25)
 t=state(page);assert t['state']['phase']=='waiting' and len(t['sends'])==2 and t['sends'][1]['text']==WORK and t['state']['round']==1,t

def preallocated(page,panel):
 # A generic button, even if it happens to lead to a preallocated chat in
 # this fixture, is no longer sufficient evidence of project membership.
 move(page,panel)
 page.evaluate('''()=>{const f=document.querySelector('[data-type="unified-composer"]');f.hidden=true;let b=document.createElement('button');b.textContent='Новый чат';document.body.append(b);b.onclick=()=>{window.__test.path='/g/g-p-fixture/c/new';f.hidden=false;b.remove()}}''')
 tick(page,15);t=state(page);assert len(t['sends'])==0 and t['state']['phase']=='rollover' and t['path']==ROOT,t
 page.evaluate("document.querySelector('[data-type=\"unified-composer\"]').hidden=false")
 tick(page,25);t=state(page);assert len(t['sends'])==1 and t['sends'][0]['text']==RESUME and t['state']['phase']=='waiting',t
 page.evaluate('window.__finish("First reply")');tick(page,25);assert len(state(page)['sends'])==2,state(page)

def wrong_project(page,panel):
 first(page,panel);page.evaluate('window.__test.path="/g/g-p-other/c/new"');tick(page,3);t=state(page);assert t['state']['phase']=='paused' and len(t['sends'])==1,t

def wrong_chat(page,panel):
 first(page,panel);page.evaluate('window.__test.path="/g/g-p-fixture/c/other"');tick(page,3);t=state(page);assert t['state']['phase']=='paused' and len(t['sends'])==1,t

def prolonged_root(page,panel):
 first(page,panel);page.evaluate('(path)=>window.__test.path=path',ROOT);tick(page,125);t=state(page);assert t['state']['phase']=='waiting' and t['state']['pending']['confirmed'] and len(t['sends'])==1,t
 page.evaluate('(path)=>window.__test.path=path',NEW);page.evaluate('window.__finish("First reply in new chat")');tick(page,25)
 t=state(page);assert t['state']['phase']=='waiting' and len(t['sends'])==2 and t['sends'][-1]['text']==WORK,t

def stop_during_root(page,panel):
 first(page,panel);page.evaluate('(path)=>window.__test.path=path',ROOT);tick(page,2);panel.locator('#stop').click(timeout=1500);page.evaluate('(path)=>window.__test.path=path',NEW);page.evaluate('window.__finish("First reply")');tick(page,25);t=state(page);assert t['state']['phase']=='paused' and len(t['sends'])==1,t

cases=[route_bounce,preallocated,wrong_project,wrong_chat,prolonged_root,stop_during_root]
with sync_playwright() as p:
 browser=p.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox']);passed=0
 for fn in cases:
  page,panel=setup(browser,7)
  try:fn(page,panel);passed+=1;print('PASS: '+fn.__name__,flush=True)
  except Exception as e:print('FAIL: '+fn.__name__+' | '+str(e)[:1400],flush=True)
  finally:page.close()
 browser.close();print(f'RESULT {passed}/{len(cases)} PASS',flush=True)
 if passed!=len(cases):raise SystemExit(1)
