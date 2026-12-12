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

cases=[
 ('composer ID', '<button id="composer-submit-button" type="button">↑</button>',False,1,False),
 ('Russian label', '<button aria-label="Отправить" type="button">↑</button>',False,1,False),
 ('button outside form', '<button id="composer-submit-button" type="button">↑</button>',True,1,False),
 ('initially disabled becomes enabled', '<button id="composer-submit-button" disabled type="button">↑</button>',False,1,True),
 ('disabled button', '<button id="composer-submit-button" disabled type="button">↑</button>',False,0,False),
 ('voice reused ID', '<button id="composer-submit-button" aria-label="Start voice mode" type="button">Voice</button>',False,0,False),
 ('two send buttons', '<button data-testid="send-button" type="button">A</button><button id="composer-submit-button" type="button">B</button>',False,0,False),
 ('hidden button', '<button id="composer-submit-button" hidden type="button">↑</button>',False,0,False),
 ('unrelated form', '<form><button aria-label="Отправить" type="button">Other form</button></form>',True,0,False),
]
with sync_playwright() as p:
 browser=p.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox'])
 for name,button,outside,count,enable in cases:
  page=browser.new_page()
  page.set_content(fixture(button,outside));page.evaluate(CORE);page.evaluate(INJECT,CONTENT)
  page.locator('#chatflow-host').locator('#start').wait_for()
  if enable:page.evaluate('window.__test.enableAfter=4')
  page.locator('#chatflow-host').locator('#start').click()
  page.evaluate('window.__run()')
  state=page.evaluate('window.__test')
  assert len(state['sends'])==count,(name,state)
  if count:
   assert state['sends'][0]['text']==WORK,(name,state)
   assert state['state']['total']==1,(name,state)
  else:
   assert state['state']['phase']==('active' if name=='disabled button' else 'paused'),(name,state)
   assert page.locator('#prompt-textarea').text_content()==WORK,(name,state)
  print('PASS: '+name,flush=True);page.close()
 for name,draft,expected in [('retained exact command',WORK,1),('retained edited command',WORK+'!',0),('different draft','Мой черновик',0)]:
  page=browser.new_page()
  page.set_content(fixture('<button id="composer-submit-button" type="button">↑</button>'))
  page.locator('#prompt-textarea').fill(draft)
  page.evaluate(CORE);page.evaluate(INJECT,CONTENT)
  panel=page.locator('#chatflow-host')
  panel.locator('#start').wait_for();panel.locator('#start').click();page.evaluate('window.__run()')
  state=page.evaluate('window.__test')
  assert len(state['sends'])==expected,(name,state)
  if expected:
   assert state['sends'][0]['text']==WORK and state['state']['total']==1,(name,state)
  else:
   assert state['state']['phase']=='paused' and page.locator('#prompt-textarea').text_content()==draft,(name,state)
  print('PASS: '+name,flush=True);page.close()
 # Full multi-answer cycle on real local DOM; simulated server replies, no network.
 page=browser.new_page()
 page.set_content(fixture('<button id="composer-submit-button" type="button">↑</button>'))
 page.evaluate(CORE)
 continuous=INJECT[:INJECT.index(' for(const b of document.querySelectorAll')]+r'''
 const b=document.querySelector('#composer-submit-button'),m=document.querySelector('#messages');let seq=10;
 for(const a of m.children)a.dataset.messageId='prior-'+(++seq);
 function msg(role,text){const d=document.createElement('div');d.dataset.messageAuthorRole=role;d.dataset.messageId='msg-'+(++seq);d.textContent=text;m.append(d);}
 b.addEventListener('click',ev=>{ev.preventDefault();t.sends.push({id:b.id,text:e.textContent});e.innerHTML='<p><br></p>';msg('user',t.sends.at(-1).text);b.dataset.testid='stop-button';b.setAttribute('aria-label','Остановить генерацию');});
 window.__finish=(text)=>{msg('assistant',text);delete b.dataset.testid;b.removeAttribute('aria-label');};
 window.__extraHistory=()=>{const d=document.createElement('div');d.dataset.messageAuthorRole='user';d.dataset.messageId='older-user';d.textContent='Earlier message';m.prepend(d);};
 eval(source);
}'''
 page.evaluate(continuous,CONTENT);panel=page.locator('#chatflow-host');panel.locator('#start').wait_for();panel.locator('#start').click();page.evaluate('window.__run()')
 assert page.evaluate('window.__test.sends.length')==1
 assert panel.locator('#start').is_disabled() and panel.locator('#stop').is_enabled()
 page.evaluate('window.__extraHistory()')
 for index,answer in enumerate(['Work one','Work two','Work three','Unmarked reply','CONTINUE']):
  page.evaluate('window.__finish',answer);page.evaluate('window.__run()');assert page.evaluate('window.__test.sends.length')==index+2
  assert panel.locator('#start').is_disabled() and panel.locator('#stop').is_enabled()
 panel.locator('#stop').click();page.evaluate('window.__finish','After manual stop');page.evaluate('window.__run()')
 assert page.evaluate('window.__test.sends.length')==6
 assert panel.locator('#start').is_enabled() and panel.locator('#stop').is_disabled()
 print('PASS: real DOM, 6 commands, changing history count, unmarked/CONTINUE, manual stop',flush=True);page.close()
 # Existing transcript is counted before starting; use a captured navigation request, not the live site.
 for prior,threshold,busy,expected_first in [(7,7,False,0),(6,7,False,1),(6,7,True,0),(9,7,False,0)]:
  page=browser.new_page();page.set_content(fixture('<button id="composer-submit-button" type="button">↑</button>'))
  page.evaluate("""({prior,busy})=>{const m=document.querySelector('#messages');m.replaceChildren();let seq=0;function add(role,text){const d=document.createElement('div');d.dataset.messageAuthorRole=role;d.dataset.messageId='history-'+(++seq);d.textContent=text;m.append(d);}for(let i=0;i<prior;i++){add('user','Request '+i);add('assistant','Intermediate '+i);add('assistant','Answer '+i);}if(busy){add('user','Manual work');add('assistant','Partial answer');const b=document.querySelector('#composer-submit-button');b.dataset.testid='stop-button';b.setAttribute('aria-label','Остановить генерацию');}}""",{'prior':prior,'busy':busy})
  page.evaluate(CORE)
  capture=continuous.replace("assign:()=>{throw Error('Unexpected navigation')}","assign:v=>{t.navigation=v}")
  page.evaluate(capture,CONTENT);panel=page.locator('#chatflow-host');panel.locator('#start').wait_for()
  assert panel.locator('#count').text_content()==f'{prior} / 7',(prior,busy,panel.locator('#count').text_content())
  panel.locator('#roll').fill(str(threshold));panel.locator('#roll').press('Tab');panel.locator('#start').click();page.evaluate('window.__run()')
  t=page.evaluate('window.__test');assert len(t['sends'])==expected_first,(prior,busy,t)
  if prior>=threshold:
   assert t['navigation']=='https://chatgpt.com/g/g-p-fixture/project',(prior,t)
  else:
   assert not t.get('navigation'),(prior,busy,t)
   assert t['state']['round']==prior,(prior,busy,t)
   page.evaluate('window.__finish','Final completed answer');page.evaluate('window.__run()');t=page.evaluate('window.__test')
   assert t['navigation']=='https://chatgpt.com/g/g-p-fixture/project',(prior,busy,t)
  print(f'PASS: real DOM, historical count={prior}, threshold={threshold}, busy={busy}, transfer at threshold',flush=True);page.close()
 # Real DOM cases for historical replies that have no visible layout boxes or use alternate markup.
 for mode in ['hidden-layout','content-visibility','wrapper-only','nested-role','hidden-branch','outside-main','late-history']:
  page=browser.new_page();page.set_content(fixture('<button id="composer-submit-button" type="button">↑</button>'))
  page.evaluate(r"""mode=>{const m=document.querySelector('#messages');m.replaceChildren();let seq=0;
   function add(role,text,i){const w=document.createElement('article');w.dataset.testid='conversation-turn-'+(++seq);w.dataset.turn=role;
    if(mode==='wrapper-only'){w.textContent=text;w.dataset.messageId='hist-'+seq;}
    else{const d=document.createElement('div');d.dataset.messageAuthorRole=role;d.dataset.messageId='hist-'+seq;d.textContent=text;w.append(d);if(mode==='nested-role'){const n=document.createElement('span');n.dataset.messageAuthorRole=role;n.textContent=text;d.replaceChildren(n);}}
    if(i<6&&mode==='hidden-layout')w.style.display='none';
    if(i<6&&mode==='content-visibility')w.style.contentVisibility='hidden';
    m.append(w);
   }
   for(let i=0;i<7;i++){add('user','Request '+i,i);add('assistant','Answer '+i,i);}
   if(mode==='hidden-branch'){const old=document.createElement('div');old.hidden=true;old.innerHTML='<div data-message-author-role="user">Old alternative</div><div data-message-author-role="assistant">Alternative response</div>';m.append(old);}
   if(mode==='outside-main')document.body.insertBefore(m,document.querySelector('main'));
   if(mode==='late-history'){const stored=[...m.children].slice(0,12);stored.forEach(e=>e.remove());window.__mountOld=()=>m.prepend(...stored);}
  }""",mode)
  page.evaluate(CORE);page.evaluate(capture,CONTENT);panel=page.locator('#chatflow-host');panel.locator('#start').wait_for()
  if mode=='late-history':
   assert panel.locator('#count').text_content()=='1 / 7';page.evaluate('window.__mountOld()');page.evaluate('window.__step()')
  assert panel.locator('#count').text_content()=='7 / 7',(mode,panel.locator('#count').text_content(),panel.locator('#historyInfo').text_content())
  assert 'завершённых пар 7' in panel.locator('#historyInfo').text_content()
  panel.locator('#start').click();page.evaluate('window.__run()');t=page.evaluate('window.__test')
  assert not t['sends'] and t.get('navigation')=='https://chatgpt.com/g/g-p-fixture/project',(mode,t)
  print('PASS: historical DOM '+mode+'; 7 completed replies, direct transfer',flush=True);page.close()
 # Only a loaded suffix is countable; no fabricated total if previous messages have been unmounted.
 page=browser.new_page();page.set_content(fixture('<button id="composer-submit-button" type="button">↑</button>'))
 page.evaluate("""()=>{const m=document.querySelector('#messages');let i=11;for(const e of m.children){e.dataset.testid='conversation-turn-'+(++i);e.dataset.turn=e.dataset.messageAuthorRole;}}""")
 page.evaluate(CORE);page.evaluate(capture,CONTENT);panel=page.locator('#chatflow-host');panel.locator('#start').wait_for()
 assert panel.locator('#count').text_content()=='1 / 7'
 assert 'не загруженная сайтом' in panel.locator('#historyInfo').text_content()
 print('PASS: unloaded prefix not fabricated from ordinal',flush=True);page.close()
 browser.close()
