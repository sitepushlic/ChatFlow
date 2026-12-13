"""Local DOM fault injection; no live ChatGPT requests. Actual content script."""
from pathlib import Path
import os,sys,traceback
f=Path(__file__).with_name('route_restart_0635.py')
exec(compile(f.read_text().split('cases=[same_chat_returns')[0],str(f),'exec'))
if os.environ.get('CHATFLOW_EXT'):
 ext=Path(os.environ['CHATFLOW_EXT']);CONTENT=(ext/'content.js').read_text();CORE=(ext/'core.js').read_text()
# Interrupt only the durable intent write, before the actual button invocation.
script=script.replace("t.state=JSON.parse(JSON.stringify(m.state));return {ok:true};", """t.state=JSON.parse(JSON.stringify(m.state));if(t.fault&&m.state.pending?.clicked&&!m.state.pending.confirmed){const fault=t.fault;t.fault=null;if(fault==='empty-editor')document.querySelector('#prompt-textarea').innerHTML='<p><br></p>';if(fault==='empty-history'){window.__saved=[...document.querySelector('#messages').children];document.querySelector('#messages').replaceChildren();}if(fault==='foreign-draft')document.querySelector('#prompt-textarea').textContent='User draft';}return {ok:true};""")
def active_root_returns(p,q):
 p.evaluate('window.__busy(true)');start(q);tick(p,5);assert phase(p)=='active' and n(p)==0
 move(p,'/');tick(p,8);assert phase(p)=='active' and state(p)['state']['armed'] and not state(p)['navigation'] and n(p)==0
 move(p,ORIG);p.evaluate('window.__busy(false)');tick(p,35);assert n(p)==1 and phase(p)=='waiting'
def waiting_root_returns(p,q):
 go(p,q);move(p,'/');tick(p,8);assert_wait(p);move(p,ORIG);finish(p);tick(p,35);assert_next(p,ORIG)
def root_stop(p,q):
 go(p,q);move(p,'/');tick(p,8);assert_wait(p);q.locator('#stop').click();move(p,ORIG);finish(p);tick(p,40);assert n(p)==1 and phase(p)=='paused' and not state(p)['state']['armed']
def root_then_foreign(p,q):
 go(p,q);move(p,'/');tick(p,8);assert_wait(p);move(p,UNKNOWN.replace('/old','/different'));tick(p,40);assert n(p)==1 and not state(p)['navigation'] and phase(p)=='paused'
def root_stays(p,q):
 go(p,q);move(p,'/');tick(p,200);assert_wait(p)
def emptied_draft(p,q):
 p.evaluate("window.__test.fault='empty-editor'");start(q);tick(p,60);assert n(p)==1 and phase(p)=='waiting' and state(p)['sends'][0]['text']==P['preferences']['work']
def missing_history(p,q):
 p.evaluate("window.__test.fault='empty-history'");start(q);tick(p,30);assert n(p)==0 and state(p)['state'].get('technicalHold');p.evaluate("document.querySelector('#messages').append(...window.__saved)");tick(p,40);assert n(p)==1 and phase(p)=='waiting' and state(p)['sends'][0]['text']==P['preferences']['work']
def foreign_draft(p,q):
 p.evaluate("window.__test.fault='foreign-draft'");start(q);tick(p,60);assert n(p)==0 and phase(p)=='paused' and p.locator('#prompt-textarea').text_content()=='User draft'
def unanchor(p):
 # Simulate the confirmed request DOM being remounted and preceding history disappearing.
 p.evaluate("""()=>{const m=document.querySelector('#messages');window.__saved=[...m.children].slice(0,-2);const u=m.lastElementChild.previousElementSibling;u.replaceWith(u.cloneNode(true));while(m.children.length>2)m.firstChild.remove();}""")
def reply_timeout(p,q):
 go(p,q);finish(p);unanchor(p);tick(p,210);t=state(p);assert n(p)==1 and phase(p)=='waiting' and t['state']['pending']['confirmed'] and t['state'].get('replyHold'),(phase(p),t['state'].get('reason'));p.evaluate("document.querySelector('#messages').prepend(...window.__saved)");tick(p,40);assert_next(p,ORIG)
def reply_editor_missing(p,q):
 go(p,q);finish(p);p.evaluate("document.querySelector('#prompt-textarea').hidden=true");tick(p,140);assert n(p)==1 and phase(p)=='waiting' and state(p)['state'].get('replyHold');p.evaluate("document.querySelector('#prompt-textarea').hidden=false");tick(p,40);assert_next(p,ORIG)
def reply_manual_stop(p,q):
 go(p,q);finish(p);unanchor(p);tick(p,210);q.locator('#stop').click();p.evaluate("document.querySelector('#messages').prepend(...window.__saved)");tick(p,40);assert n(p)==1 and phase(p)=='paused' and not state(p)['state']['armed']
def reply_safety(p,q):
 go(p,q);finish(p);unanchor(p);tick(p,210);p.evaluate("""()=>{const a=document.createElement('div');a.setAttribute('role','alert');a.textContent='Этот контент нельзя показать из соображений безопасности';document.body.append(a)}""");tick(p,30);assert n(p)==1 and phase(p)=='paused' and state(p)['state']['terminalStop']['status']=='SAFETY'
def interrupted_unknown(p,q):
 go(p,q);p.evaluate("""()=>{const a=document.createElement('div');a.id='net';a.setAttribute('role','alert');a.textContent='Network error';document.body.append(a)}""");tick(p,5);p.evaluate("""()=>{document.querySelector('#net').remove();const m=document.querySelector('#messages');window.__saved=[...m.children].slice(0,-1);const u=m.lastElementChild;u.replaceWith(u.cloneNode(true));while(m.children.length>1)m.firstChild.remove();window.__busy(false);const a=document.createElement('div');a.id='marker';a.textContent='Вы остановили выполнение через 17 мин 49 с';m.append(a)}""");tick(p,25);assert n(p)==1 and phase(p)=='waiting' and state(p)['state']['network']['identityHold'];tick(p,140);assert n(p)==1 and phase(p)=='waiting'
 # A positive, fresh response following restored history, not another request.
 p.evaluate("""()=>{document.querySelector('#marker').remove();document.querySelector('#messages').prepend(...window.__saved);window.__finish('Recovered');const w=document.querySelector('#messages').lastElementChild.querySelector('[data-dil-response]').parentElement;w.insertAdjacentHTML('beforeend','<button aria-label="Good response"></button><button aria-label="Bad response"></button>')}""");tick(p,40);assert_next(p,ORIG)
cases=[active_root_returns,waiting_root_returns,root_stop,root_then_foreign,root_stays,emptied_draft,missing_history,foreign_draft,reply_timeout,reply_editor_missing,reply_manual_stop,reply_safety,interrupted_unknown]
with sync_playwright() as pw:
 browser=pw.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox']);passed=0;selected=[fn for fn in cases if not os.environ.get('ONLY') or fn.__name__==os.environ['ONLY']]
 for fn in selected:
  p,q=setup_route(browser)
  try:fn(p,q);passed+=1;print('PASS '+fn.__name__,flush=True)
  except Exception as e:print('FAIL '+fn.__name__+' '+repr(e)[:800],flush=True);traceback.print_exc()
  finally:p.close()
 browser.close();print(f'RESULT {passed}/{len(selected)}',flush=True);sys.exit(0 if passed==len(selected) else 1)
