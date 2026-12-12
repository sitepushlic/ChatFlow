"""Real Chromium DOM, local HTML only; mocked ChatGPT route/storage/clock, no network.
Run separately from browser_test.py (which requires localhost navigation).
"""
from pathlib import Path
from playwright.sync_api import sync_playwright
import html
EXT=Path(__file__).resolve().parents[1]/'extension'
CORE=(EXT/'core.js').read_text()
CONTENT=(EXT/'content.js').read_text()
WORK='Продолжай разработку без микроэтапов'
INJECT=r'''(source)=>{
 const t=window.__test={now:0,state:null,tick:null,sends:[],waits:0};
 const location={href:'https://chatgpt.com/g/g-p-fixture/c/old',pathname:'/g/g-p-fixture/c/old',assign:()=>{throw Error('Unexpected navigation')}};
 const chrome={runtime:{sendMessage:async m=>{if(m.type==='recovery-get')return {ok:true,value:null,preferences:null};if(m.type==='recovery-save')return {ok:true};if(m.type==='context-get')return {ok:true,data:{enabled:false,card:'',rev:0}};if(m.type==='identity')return {tabId:1};if(m.type==='state-get')return {state:t.state};if(m.type==='state-put'){t.state=JSON.parse(JSON.stringify(m.state));return {ok:true};}}}};
 const navigator={locks:{request:async(a,b,cb)=>cb({})}};
 const Date=class extends window.Date{static now(){return t.now}};
 const setInterval=f=>{t.tick=f};
 const setTimeout=f=>{t.waits++;if(t.enableAfter && t.waits>=t.enableAfter)document.querySelector('#composer-submit-button').disabled=false;window.setTimeout(f,0)};
 window.__step=async()=>{t.now+=1000;await t.tick();await Promise.resolve();};
 window.__run=async()=>{for(let i=0;i<18;i++)await window.__step();};
 const e=document.querySelector('#prompt-textarea');
 for(const b of document.querySelectorAll('main button'))b.addEventListener('click',ev=>{ev.preventDefault();t.sends.push({id:b.id,text:e.textContent});e.innerHTML='<p><br></p>';const d=document.createElement('div');d.dataset.messageAuthorRole='user';d.textContent=t.sends.at(-1).text;document.querySelector('#messages').append(d);});
 eval(source);
}'''

def fixture(button,outside=False):
 return f'''<!doctype html><meta charset=utf-8><style>main{{max-width:700px}} #prompt-textarea{{min-height:40px;border:1px solid gray}}button{{min-width:40px;min-height:30px}}</style><main><div id="messages"><div data-message-author-role="user">Old request</div><div data-message-author-role="assistant" style="white-space:pre-wrap">Previous work\nСтатус: CONTINUE.</div></div><div data-type="unified-composer"><form><div id="prompt-textarea" class="ProseMirror" contenteditable="true" role="textbox"><p><br></p></div>{'' if outside else button}</form>{button if outside else ''}</div></main>'''


with sync_playwright() as p:
 browser=p.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox'])
 for mode in ['observed-only','observed-plus-users','duplicate-fragment','hidden-branch']:
  page=browser.new_page();page.set_content(fixture('<button id="composer-submit-button" type="button">↑</button>'))
  page.evaluate(r"""mode=>{const m=document.querySelector('#messages');m.replaceChildren();for(let i=0;i<7;i++){
   if(mode==='observed-plus-users'){const u=document.createElement('div');u.dataset.messageAuthorRole='user';u.dataset.messageId='u'+i;u.textContent='Request '+i;m.append(u);}
   const a=document.createElement('div');a.setAttribute('data-dil-response','');a.setAttribute('data-dil-message-id','r'+i);a.innerHTML='<p>Answer</p>';m.append(a);
   if(mode==='duplicate-fragment')m.append(a.cloneNode(true));}
   if(mode==='hidden-branch'){const a=m.lastChild.cloneNode(true);a.setAttribute('data-dil-message-id','other');a.hidden=true;m.append(a);}}""",mode)
  page.evaluate(CORE);page.evaluate(INJECT.replace("assign:()=>{throw Error('Unexpected navigation')}","assign:v=>{t.navigation=v}"),CONTENT);panel=page.locator('#chatflow-host');panel.locator('#start').wait_for()
  info=panel.locator('#historyInfo').text_content();assert '7 уникальных непустых ответов' in info,(mode,info)
  if mode=='observed-plus-users':assert panel.locator('#count').text_content()=='7 / 7'
  else:assert 'Запросы не распознаны' in info
  panel.locator('#start').click();page.evaluate('window.__run()');t=page.evaluate('window.__test');assert not t['sends'],(mode,t)
  if mode=='observed-plus-users':assert t.get('navigation'),(mode,t)
  else:assert t['state']['phase']=='paused' and not t.get('navigation'),(mode,t)
  print('PASS: '+mode,flush=True);page.close()
 browser.close()
