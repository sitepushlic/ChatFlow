"""Local Chromium regression: native manual navigation and exact-source preferences."""
from pathlib import Path
import os,sys,json
fixture=Path(__file__).with_name('durable_preferences_browser_test.py')
exec(compile(fixture.read_text().split('with sync_playwright() as pw:')[0],str(fixture),'exec'))
if os.environ.get('CHATFLOW_BASELINE_CONTENT'): CONTENT=Path(os.environ['CHATFLOW_BASELINE_CONTENT']).read_text()
P={'value':{'refresh':False,'refreshMinutes':17,'transfer':True,'transferMinutes':41},'preferences':{'turns':19,'work':'Продолжи именно GeoLog','resume':'Восстанови именно GeoLog','countTransfer':False}}
Q={'value':{'refresh':True,'refreshMinutes':8,'transfer':False,'transferMinutes':12},'preferences':{'turns':8,'work':'Other own work','resume':'Other own resume','countTransfer':True}}
ROOT='/g/g-p-fixture/project'; TARGET='/g/g-p-fixture/c/new'; FOREIGN='/g/g-p-other/c/new'
def nav(p,path,history=0):
 p.evaluate('''([path,n])=>{window.__test.path=path;document.querySelector('#messages').replaceChildren();window.__busy(false);for(let i=0;i<n;i++){window.__user('manual '+i);if(n>1)window.__finish('reply '+i)}}''',[path,history]);tick(p,12)
def fields(q,pref):
 f=pref['preferences'];v=pref['value'];assert q.locator('#workPrompt').input_value()==f['work'];assert q.locator('#resumePrompt').input_value()==f['resume'];assert q.locator('#roll').input_value()==str(f['turns']);assert q.locator('#countTransfer').is_checked()==f.get('countTransfer',True);assert q.locator('#busyRecovery').is_checked()==v['refresh'];assert q.locator('#refreshMinutes').input_value()==str(v['refreshMinutes']);assert q.locator('#stallTransfer').is_checked()==v['transfer'];assert q.locator('#transferMinutes').input_value()==str(v['transferMinutes'])
def reload(p):
 t=state(p);p.set_content(HTML);p.evaluate(CORE);p.evaluate('seed=>window.__seedPrefs=seed',t['prefs']);newcode=code.replace('now:0,state:null','now:'+str(t['now']+1000)+',state:'+json.dumps(t['state'],ensure_ascii=False)).replace("path:'/g/g-p-fixture/c/old'",'path:'+json.dumps(t['path']));p.evaluate(newcode,{'source':CONTENT,'prior':0,'mode':'normal'});p.locator('#chatflow-host').locator('#start').wait_for();tick(p,10)
def check(browser,kind):
 seed={OLD:P}
 if kind=='known':seed[NEW]=Q
 if kind=='blank-known':seed[NEW]={'value':Q['value'],'preferences':{'turns':8,'work':'','resume':'','countTransfer':True}}
 p,q=setup_pref(browser,3,seed);show(q)
 if kind=='active':start(q);tick(p,25)
 if kind=='stopped':start(q);tick(p,25);q.locator('#stop').click();tick(p,3)
 sent=len(state(p)['sends'])
 if kind in ('root','root-display','root-reload','one-user','known','blank-known','foreign','read-error','return','active','stopped'):
  nav(p,ROOT)
  if kind=='root-display':fields(q,P);p.close();return
  if kind=='root-reload':reload(p);q=p.locator('#chatflow-host');show(q);fields(q,P)
 if kind=='read-error':p.evaluate('window.__test.failReads=1')
 if kind=='foreign':nav(p,FOREIGN);assert q.locator('#workPrompt').input_value()=='' and q.locator('#resumePrompt').input_value()=='';p.close();return
 if kind=='return':nav(p,'/g/g-p-fixture/c/old',2);fields(q,P);p.close();return
 nav(p,TARGET,2 if kind=='existing-history' else 1 if kind=='one-user' else 0)
 if kind=='read-error':tick(p,20)
 if kind=='known':fields(q,Q)
 elif kind=='blank-known':fields(q,seed[NEW])
 elif kind=='existing-history':assert q.locator('#workPrompt').input_value()=='' and q.locator('#resumePrompt').input_value()==''
 else:
  fields(q,P);assert state(p)['prefs'][NEW]==P,state(p)['prefs']
 if kind=='target-reload':reload(p);q=p.locator('#chatflow-host');show(q);fields(q,P)
 if kind=='two-successors':nav(p,'/g/g-p-fixture/c/third');fields(q,P)
 if kind=='separate-tab':
  p2,q2=setup_pref(browser,3,{OLD:Q});show(q2);nav(p2,ROOT);nav(p2,TARGET);fields(q2,Q);fields(q,P);p2.close()
 assert len(state(p)['sends'])==(0 if kind in ('target-reload','root-reload') else sent),(kind,state(p)['sends'])
 if kind not in ('existing-history','return'):assert state(p)['state']['round']==0,state(p)['state']
 p.close()
cases=['root','root-display','root-reload','one-user','known','blank-known','foreign','read-error','return','active','stopped','direct','existing-history','target-reload','two-successors','separate-tab']
with sync_playwright() as pw:
 browser=pw.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox']);passed=0
 for k in cases:
  try:check(browser,k);passed+=1;print('PASS '+k,flush=True)
  except Exception as e:print('FAIL '+k+' '+repr(e)[:800],flush=True)
  finally:
   for page in [p for c in browser.contexts for p in c.pages]:page.close()
 browser.close();print(f'RESULT {passed}/{len(cases)}',flush=True);sys.exit(0 if passed==len(cases) else 1)
