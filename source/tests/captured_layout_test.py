"""Chromium fixtures reconstructed from the two DevTools screenshots.
No live account, server calls, or undocumented API. The actual send/transfer
functions are run against the fixture, with simulated model responses.
"""
from pathlib import Path
from playwright.sync_api import sync_playwright
EXT=Path(__file__).resolve().parents[1]/'extension'
CORE=(EXT/'core.js').read_text(); CONTENT=(EXT/'content.js').read_text()
WORK='Продолжай разработку без микроэтапов'
RESUME='Прочитай последний чат,Продолжай разработку без микроэтапов'
HTML='''<!doctype html><meta charset=utf-8><style>body{width:750px}#prompt-textarea{border:1px solid gray;min-height:40px}button{min-width:40px;min-height:30px}</style><div id="messages"></div><div data-type="unified-composer"><form><div id="prompt-textarea" contenteditable="true" class="ProseMirror" role="textbox"><p><br></p></div><button id="composer-submit-button" type="button" aria-label="Отправить">↑</button></form></div>'''
# No article, data-turn or data-message-author-role, as seen in the user's browser.
INJECT=r'''({source,prior,mode})=>{
 const t=window.__test={now:0,state:null,tick:null,sends:[],navigation:null,seq:0,path:'/g/g-p-fixture/c/old'};
 const location={get href(){return 'https://chatgpt.com'+t.path},get pathname(){return t.path},assign(v){t.navigation=v}};
 const chrome={runtime:{sendMessage:async m=>{if(m.type==='recovery-get')return {ok:true,value:null,preferences:null};if(m.type==='recovery-save')return {ok:true};if(m.type==='context-get')return {ok:true,data:{enabled:false,card:'',rev:0}};if(m.type==='identity')return {tabId:1};if(m.type==='state-get')return {state:t.state};if(m.type==='state-put'){t.state=JSON.parse(JSON.stringify(m.state));return {ok:true};}}}};
 const navigator={locks:{request:async(a,b,cb)=>cb({})}};
 const Date=class extends window.Date{static now(){return t.now}};
 const setInterval=f=>{t.tick=f};const setTimeout=f=>window.setTimeout(f,0);
 const m=document.querySelector('#messages'),e=document.querySelector('#prompt-textarea'),b=document.querySelector('#composer-submit-button');
 function user(text){const w=document.createElement('div');w.innerHTML='<div class="flex flex-col items-end gap-1"><div class="relative w-full min-w-0 text-size-chat leading-relaxed"><div data-search-result-target><div><div class="text-size-chat whitespace-pre-wrap" dir="auto"></div></div></div></div></div><div data-markdown-copy="contents" class="flex flex-row-reverse"></div>';w.querySelector('[dir=auto]').textContent=text;m.append(w);return w;}
 function reply(text,id){const w=document.createElement('div');w.innerHTML='<div class="contents"><div hidden></div><div class="relative" data-theme="light"><div dir="auto" data-dil-response data-d-direction="col" data-dil-message-id=""><p data-d-text-flow data-d-component="text"></p></div></div></div>';w.querySelector('[data-dil-response]').setAttribute('data-dil-message-id',id||'reply-'+(++t.seq));w.querySelector('p').textContent=text;m.append(w);return w;}
 function busy(flag){b.setAttribute('aria-label',flag?'Остановить генерацию':'Отправить');if(flag)b.setAttribute('data-testid','stop-button');else b.removeAttribute('data-testid');}
 for(let i=0;i<prior;i++){const u=user('Request '+i);const a=reply('Answer '+i);if(mode==='offscreen'&&i<prior-1){u.style.contentVisibility='hidden';a.style.contentVisibility='hidden';}}
 if(mode==='duplicate'){const a=m.lastChild.cloneNode(true);m.append(a);}
 if(mode==='hidden'){const u=user('Hidden alternative');const a=reply('Hidden answer');u.hidden=true;a.hidden=true;}
 if(mode==='nested-fake'){const a=m.lastChild.querySelector('[data-dil-response]');const fake=user('Fake user in assistant');a.append(fake);}
 if(mode==='dual'){for(const w of m.children){if(w.querySelector('[data-dil-response]'))w.dataset.messageAuthorRole='assistant';else w.dataset.messageAuthorRole='user';}}
 if(mode==='busy'){user('Manually sent');reply('Partial');busy(true);}
 if(mode==='late'){const older=[...m.children].slice(0,12);older.forEach(n=>n.remove());window.__older=()=>m.prepend(...older);}
 if(mode==='no-users')for(const w of [...m.children])if(!w.querySelector('[data-dil-response]'))w.remove();
 b.addEventListener('click',ev=>{ev.preventDefault();t.sends.push({path:t.path,text:e.textContent});user(e.textContent);e.innerHTML='<p><br></p>';busy(true);if(!t.path.includes('/c/'))t.path='/g/g-p-fixture/c/new';});
 window.__finish=(text)=>{if(mode==='busy'){m.lastChild.querySelector('p').textContent=text;mode='normal';}else reply(text);busy(false);};
 window.__next=()=>{t.path=new URL(t.navigation).pathname;t.navigation=null;m.replaceChildren();busy(false);};
 window.__tick=async(n=1)=>{for(let i=0;i<n;i++){t.now+=1000;await t.tick();await Promise.resolve();}};
 eval(source);
}'''

def setup(browser,prior,mode='normal'):
 page=browser.new_page();page.set_content(HTML);page.evaluate(CORE);page.evaluate(INJECT,{'source':CONTENT,'prior':prior,'mode':mode});panel=page.locator('#chatflow-host');panel.locator('#start').wait_for();return page,panel

def count(panel):return panel.locator('#count').text_content()
def state(page):return page.evaluate('window.__test')
def tick(page,n=18):page.evaluate('n=>window.__tick(n)',n)
def start(panel):panel.locator('#start').click()
def check(name):print('PASS: '+name,flush=True)

with sync_playwright() as p:
 browser=p.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox'])
 for mode in ['normal','duplicate','hidden','offscreen','nested-fake','dual','late']:
  page,panel=setup(browser,7,mode)
  if mode=='late':
   assert count(panel)=='1 / 7';page.evaluate('window.__older()');tick(page,1)
  assert count(panel)=='7 / 7',(mode,count(panel),panel.locator('#historyInfo').text_content())
  start(panel);tick(page);t=state(page)
  assert not t['sends'] and t['navigation']=='https://chatgpt.com/g/g-p-fixture/project',(mode,t)
  check(mode+': seven existing replies, no extra send, project transfer');page.close()
 # Exactly six prior answers: first send confirmed, wait for answer, then roll.
 page,panel=setup(browser,6);assert count(panel)=='6 / 7';start(panel);tick(page);t=state(page)
 assert len(t['sends'])==1 and t['sends'][0]['text']==WORK and t['state']['phase']=='waiting' and t['state']['total']==1,t
 assert panel.locator('#start').is_disabled();tick(page,120);assert len(state(page)['sends'])==1
 page.evaluate('window.__finish("Seventh reply")');tick(page);t=state(page)
 assert len(t['sends'])==1 and t['navigation']=='https://chatgpt.com/g/g-p-fixture/project',t
 check('six prior answers, exact command confirmed, no duplicates during generation, seventh triggers transfer')
 # Simulate project page/new chat, assert exact initial prompt and persistent active mode.
 page.evaluate('window.__next()');tick(page,24);t=state(page)
 assert len(t['sends'])==2 and t['sends'][1]['text']==RESUME and t['state']['chat']=='new' and t['state']['phase']=='waiting',t
 assert count(panel)=='0 / 7';page.evaluate('window.__finish("New chat reply")');tick(page);t=state(page)
 assert len(t['sends'])==3 and t['sends'][-1]['text']==WORK and count(panel)=='1 / 7' and panel.locator('#stop').is_enabled(),t
 panel.locator('#stop').click();page.evaluate('window.__finish("After stop")');tick(page);assert len(state(page)['sends'])==3
 check('project transfer and resume prompt, new counter, continues, manual stop');page.close()
 # Existing partial response not counted before stop signal disappears.
 page,panel=setup(browser,6,'busy');assert count(panel)=='6 / 7';start(panel);tick(page,30);assert not state(page)['sends'] and not state(page)['navigation'];page.evaluate('window.__finish("Final seventh")');tick(page);assert state(page)['navigation'];check('partial seventh reply not counted or interrupted');page.close()
 # Unknown user markup cannot trigger sends or navigation.
 page,panel=setup(browser,7,'no-users');assert count(panel)=='0 / 7';start(panel);tick(page);assert not state(page)['sends'] and not state(page)['navigation'] and state(page)['state']['phase']=='paused';check('unknown user markup fails closed');page.close()
 browser.close()
