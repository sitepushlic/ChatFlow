"""Reconstructed native context-error markup. No live DOM capture."""
from pathlib import Path
import os,sys
f=Path(__file__).with_name('context_card_0633.py')
exec(compile(f.read_text().split('cases=[(k,True)')[0],str(f),'exec'))
def mount(p,kind):
 p.evaluate('''([kind,text])=>{
 const m=document.querySelector('#messages'),w=document.createElement('article');w.id='native-limit';w.dataset.turn='assistant';w.dataset.messageId='error-msg';
 const c=document.createElement('div');c.style.cssText='display:flex;align-items:center;gap:12px;border:1px solid rgb(253,186,186);padding:10px;color:rgb(220,38,38)';
 const t=document.createElement('div');t.textContent=text;const b=document.createElement('button');b.type='button';b.textContent='Начать новый чат';c.append(t,b);w.append(c);
 if(kind==='role')w.dataset.messageAuthorRole='assistant';
 if(kind==='dil-shell')w.setAttribute('data-dil-response','');
 if(kind==='explicit'){c.dataset.testid='conversation-length-error';c.style.color='black';c.style.borderColor='gray';}
 if(kind==='deep'){let a=b;for(let i=0;i<13;i++){const d=document.createElement('div');a.replaceWith(d);d.append(a);a=d;}}
 if(kind==='tabindex'){const a=document.createElement('div');a.tabIndex=0;a.textContent=b.textContent;b.replaceWith(a);}
 if(kind==='labelled'){b.setAttribute('aria-label','Open chat');b.innerHTML='<span>Начать новый чат</span>';}
 if(kind==='action-first')c.prepend(b);
 if(kind==='split')t.innerHTML='<span>Вы достигли максимальной длины этого обсуждения,</span> <span>но можете продолжить обсуждение, начав новый чат.</span>';
 if(kind==='old')m.prepend(w);else if(kind==='user')m.lastChild.querySelector('[data-search-result-target]').append(w);else m.append(w);
 if(kind==='quote')t.className='markdown';
 if(kind==='neutral'){c.style.color='black';c.style.borderColor='gray';}
 if(kind==='authored'){t.dataset.dTextFlow='';t.dataset.dComponent='text';}
 if(kind==='hidden')w.hidden=true;
 if(kind==='hidden-action')b.hidden=true;
 if(kind==='unrelated'){const p=document.createElement('p');p.textContent='Справочная инструкция';c.prepend(p);}
 if(kind==='ambiguous')c.append(b.cloneNode(true));
 if(kind==='safety'||kind==='quota'){const a=document.createElement('div');a.setAttribute('role','alert');a.textContent=kind==='safety'?'Этот контент нельзя показать из соображений безопасности':'Usage limit reached';document.body.append(a);}
 }''',[kind,TEXT])
def check_new(browser,kind,positive):
 p,q=waiting(browser);mount(p,kind);tick(p,8);t=state(p)
 if positive:
  assert t['navigation']==ROOT and t['state']['rolls']==1 and len(t['sends'])==1,(t['navigation'],t['state']['phase'],t['state']['reason'])
  p.evaluate("document.querySelector('#native-limit').remove();window.__next()")
  tick(p,35);t=state(p);assert [v['text'] for v in t['sends']]==['WORK DIALOG','RESUME DIALOG'],t['sends'];assert t['state']['phase']=='waiting';tick(p,10);assert len(state(p)['sends'])==2
 else:
  assert not t['navigation'] and len(t['sends'])==1,(t['navigation'],t['sends'])
  if kind=='safety':assert t['state']['phase']=='paused',t['state']
  if kind=='quota':assert t['state']['phase'] in ('active','waiting'),t['state']
 p.close()
cases=[(k,True) for k in ['wrapped','role','dil-shell','explicit','deep','tabindex','labelled','action-first','split']]+[(k,False) for k in ['old','user','quote','neutral','authored','hidden','hidden-action','unrelated','ambiguous','safety','quota']]
with sync_playwright() as pw:
 browser=pw.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox']);passed=0
 for k,pos in cases:
  try:check_new(browser,k,pos);passed+=1;print('PASS '+k,flush=True)
  except Exception as e:print('FAIL '+k+' '+repr(e)[:800],flush=True)
  finally:
   for page in [p for c in browser.contexts for p in c.pages]:page.close()
 browser.close();print(f'RESULT {passed}/{len(cases)}',flush=True);sys.exit(0 if passed==len(cases) else 1)
