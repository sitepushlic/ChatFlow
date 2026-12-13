"""Reconstructed native context-length cards. No live DOM capture or account."""
from pathlib import Path
import os,sys
fixture=Path(__file__).with_name('durable_preferences_browser_test.py')
exec(compile(fixture.read_text().split('with sync_playwright() as pw:')[0],str(fixture),'exec'))
if os.environ.get('CHATFLOW_BASELINE_CONTENT'): CONTENT=Path(os.environ['CHATFLOW_BASELINE_CONTENT']).read_text()
DIALOG={'value':{'refresh':True,'refreshMinutes':10,'transfer':True,'transferMinutes':30},'preferences':{'turns':30,'work':'WORK DIALOG','resume':'RESUME DIALOG'}}
TEXT='Вы достигли максимальной длины этого обсуждения, но можете продолжить обсуждение, начав новый чат.'
ROOT='https://chatgpt.com/g/g-p-fixture/project'
def waiting(browser):
 p,q=setup_pref(browser,10,{OLD:DIALOG});start(q);tick(p,25);assert len(state(p)['sends'])==1 and state(p)['state']['phase']=='waiting';p.evaluate('window.__busy(false)');return p,q

def card(p,kind):
 p.evaluate('''([kind,text])=>{const box=document.createElement('div');box.id='native-limit';const a=document.createElement('button');a.textContent='Начать новый чат';const v=document.createElement('p');v.textContent=text;box.append(a,v);if(kind==='split'){v.innerHTML='<span>Вы достигли максимальной длины этого обсуждения,</span> <span>но можете продолжить обсуждение, начав новый чат.</span>';}if(kind==='deep'){let w=a;for(let i=0;i<7;i++){const div=document.createElement('div');w.replaceWith(div);div.append(w);w=div;}}if(kind==='label')a.setAttribute('aria-label','Open new conversation');if(kind==='system')box.dataset.turn='system';if(kind==='assistant-alert'){box.dataset.turn='assistant';box.setAttribute('data-testid','conversation-error');}if(kind==='assistant-unmarked')box.dataset.turn='assistant';if(kind==='hidden')box.hidden=true;if(kind==='hidden-text')v.hidden=true;if(kind==='help')v.textContent='Справка: '+text;if(kind==='negative')v.textContent='Вы не достигли максимальной длины этого обсуждения.';if(kind==='quote')document.querySelector('[data-dil-response]').append(box);else if(kind==='user')document.querySelector('[data-search-result-target]').append(box);else document.querySelector('#messages').append(box);if(kind==='quota'||kind==='safety'){let d=document.createElement('div');d.setAttribute('role','alert');d.textContent=kind==='quota'?'Usage limit reached':'Этот контент нельзя показать из соображений безопасности';document.body.append(d)}}''',[kind,TEXT])

def check(browser,kind,positive):
 p,q=waiting(browser);card(p,kind);tick(p,8);t=state(p)
 if positive:
  assert t['navigation']==ROOT and t['state']['rolls']==1 and len(t['sends'])==1,(t['navigation'],t['state']['phase'],t['state']['reason'])
  p.evaluate("document.querySelector('#native-limit').remove();window.__next()")
  tick(p,35);t=state(p);assert [v['text'] for v in t['sends']]==['WORK DIALOG','RESUME DIALOG'],t['sends'];assert t['state']['phase']=='waiting';tick(p,10);assert len(state(p)['sends'])==2
 else:
  assert not t['navigation'] and len(t['sends'])==1,(t['navigation'],t['sends']);
  if kind=='safety':assert t['state']['phase']=='paused',t['state']
  if kind=='quota':assert t['state']['phase'] in ('active','waiting'),t['state']
 p.close()

cases=[(k,True) for k in ['action-first','split','deep','label','system','assistant-alert']]+[(k,False) for k in ['quote','user','hidden','hidden-text','help','negative','assistant-unmarked','quota','safety']]
with sync_playwright() as pw:
 browser=pw.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox']);passed=0
 for k,pos in cases:
  try:check(browser,k,pos);passed+=1;print('PASS '+k,flush=True)
  except Exception as e:print('FAIL '+k+' '+repr(e)[:800],flush=True)
  finally:
   for page in [p for c in browser.contexts for p in c.pages]:page.close()
 browser.close();print(f'RESULT {passed}/{len(cases)}',flush=True);sys.exit(0 if passed==len(cases) else 1)
