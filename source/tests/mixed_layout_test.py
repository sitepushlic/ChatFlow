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
 function native(text,kind='pair'){const w=document.createElement('div');w.innerHTML='<div class="native-answer"><p></p></div><div class="actions"><button data-testid="copy-turn-action-button">Copy</button>'+ (kind==='pair'?'<button data-testid="good-response-turn-action-button" aria-label="Good response"></button><button data-testid="bad-response-turn-action-button" aria-label="Bad response"></button>':kind==='single'?'<button aria-label="Good response"></button>':'')+'</div>';w.querySelector('p').textContent=text;m.append(w);return w;}
 window.__native=(text,kind)=>native(text,kind);window.__user=user;window.__busy=busy;window.__trim=()=>{while(m.children.length>2)m.firstChild.remove();};
 if(mode==='native-last'){user('Fourth request');native('Final answer');}
 if(mode==='missing-id'){user('Fourth request');reply('Final answer').querySelector('[data-dil-response]').removeAttribute('data-dil-message-id');}
 if(mode==='direct-feedback'){user('Fourth request');const w=native('Final answer');const a=w.querySelector('.actions');w.append(...a.children);a.remove();}
 if(mode==='legacy-last'){user('Fourth request');const w=document.createElement('div');w.dataset.messageAuthorRole='assistant';w.dataset.messageId='legacy-final';w.textContent='Final answer';m.append(w);}
 if(mode==='copy-only'){user('Fourth request');native('Unrecognized content','copy');}
 if(mode==='single-feedback'){user('Fourth request');native('Unrecognized content','single');}
 if(mode==='busy-native'){user('Fourth request');native('Partial answer');busy(true);}
 if(mode==='native-duplicate'){const w=m.lastChild;w.innerHTML+='<div class="actions"><button aria-label="Good response"></button><button aria-label="Bad response"></button></div>';}
 if(mode==='no-users')for(const w of [...m.children])if(!w.querySelector('[data-dil-response]'))w.remove();
 b.addEventListener('click',ev=>{ev.preventDefault();t.sends.push({path:t.path,text:e.textContent});user(e.textContent);if(window.__virtualize)while(m.children.length>1)m.firstChild.remove();e.innerHTML='<p><br></p>';busy(true);if(!t.path.includes('/c/'))t.path='/g/g-p-fixture/c/new';});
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
 for mode in ['native-last','legacy-last','missing-id','direct-feedback']:
  page,panel=setup(browser,3,mode);assert count(panel)=='4 / 7',(mode,count(panel),panel.locator('#historyInfo').text_content());start(panel);tick(page);t=state(page);assert len(t['sends'])==1 and t['state']['phase']=='waiting',(mode,t);check(mode+': mixed history counts four, sends exactly once');page.close()
 page,panel=setup(browser,3,'native-last');panel.locator('#roll').fill('4');panel.locator('#roll').press('Tab');start(panel);tick(page);assert state(page)['navigation'] and not state(page)['sends'];check('native fourth response triggers transfer at four');page.close()
 for mode in ['copy-only','single-feedback']:
  page,panel=setup(browser,3,mode);assert count(panel)=='3 / 7';start(panel);tick(page,30);assert not state(page)['sends'] and not state(page)['navigation'];assert 'не распознан' in panel.locator('#reason').text_content();check(mode+': no invented completion or extra send');page.close()
 page,panel=setup(browser,3,'busy-native');assert count(panel)=='3 / 7';start(panel);tick(page,30);assert not state(page)['sends'];page.evaluate('window.__busy(false)');tick(page);assert len(state(page)['sends'])==1;check('feedback pair while generating never triggers early send');page.close()
 page,panel=setup(browser,3,'native-duplicate');assert count(panel)=='3 / 7';start(panel);tick(page);assert len(state(page)['sends'])==1;check('feedback controls on already counted answer do not duplicate');page.close()
 page,panel=setup(browser,3);start(panel);tick(page);assert state(page)['state']['phase']=='waiting';page.evaluate('window.__native("Completed native reply", "pair");window.__busy(false)');tick(page);t=state(page);assert len(t['sends'])==2 and t['state']['round']==4,t;check('native reply after automated command, continuous loop');page.close()
 # Reproduces DOM virtualization after answer four, including constant counts for subsequent turns.
 page,panel=setup(browser,3);start(panel);tick(page);page.evaluate('window.__finish("Answer four")');tick(page);assert state(page)['state']['round']==4 and len(state(page)['sends'])==2
 page.evaluate('window.__finish("Answer five");window.__trim();window.__virtualize=true');tick(page);assert state(page)['state']['round']==5 and len(state(page)['sends'])==3,state(page)
 page.evaluate('window.__finish("Answer six")');tick(page);assert state(page)['state']['round']==6 and len(state(page)['sends'])==4,state(page)
 page.evaluate('window.__finish("Answer seven")');tick(page);t=state(page);assert t['navigation'] and t['state']['rolls']==1 and len(t['sends'])==4,t
 page.evaluate('window.__next()');tick(page);t=state(page);assert len(t['sends'])==5 and t['sends'][-1]['text']==RESUME and t['state']['phase']=='waiting',t;check('fourth answer -> history collapse -> fifth and sixth -> transfer after seventh -> new command');page.close()
 # Adversarial: server finishes before the next polling tick, while older DOM nodes vanish.
 page,panel=setup(browser,3);page.evaluate('window.__trim();window.__virtualize=true');start(panel)
 for i in range(25):
  tick(page,1)
  if state(page)['sends']:break
 assert len(state(page)['sends'])==1 and state(page)['state']['phase']=='sending',state(page)
 page.evaluate('window.__finish("Instant completed answer")');tick(page,25);t=state(page)
 assert len(t['sends'])==2 and t['state']['round']==4 and t['state']['phase']=='waiting',t
 check('audit: instant reply before next poll, no user ID, virtualized history');page.close()
 # Adversarial: failed send, older messages hydrate, explicit restart cannot resend blindly.
 page=browser.new_page();page.set_content(HTML);page.evaluate(CORE)
 failed=INJECT.replace('t.sends.push({path:t.path,text:e.textContent});user(e.textContent);','t.sends.push({path:t.path,text:e.textContent});return;user(e.textContent);')
 page.evaluate(failed,{'source':CONTENT,'prior':7,'mode':'late'});panel=page.locator('#chatflow-host');panel.locator('#start').wait_for();panel.locator('#roll').fill('20');panel.locator('#roll').press('Tab');start(panel);tick(page,120)
 assert len(state(page)['sends'])==1 and state(page)['state']['phase']=='paused',state(page)
 page.evaluate('window.__older()');start(panel);tick(page,25);t=state(page)
 assert len(t['sends'])==1 and t['state']['phase']=='paused',t
 check('audit: failed delivery plus history hydration cannot trigger another send');page.close()
 # One historical turn may be represented by an answer ID and later by a user ID.
 page,panel=setup(browser,4);assert count(panel)=='4 / 7';page.evaluate("""()=>{document.querySelectorAll('[data-search-result-target]').forEach((el,i)=>el.dataset.messageId='hydrated-user-'+i)}""");tick(page,2)
 assert count(panel)=='4 / 7',(count(panel),panel.locator('#historyInfo').text_content())
 page.evaluate("""()=>{document.querySelectorAll('[data-search-result-target]').forEach(el=>el.removeAttribute('data-message-id'))}""");tick(page,2);assert count(panel)=='4 / 7'
 check('audit: replacing fallback reply keys with user IDs must not double count');page.close()
 # The conversation can be inside main while the active composer is outside.
 page,panel=setup(browser,6,'busy');assert count(panel)=='6 / 7';page.evaluate("""()=>{const m=document.querySelector('#messages'),main=document.createElement('main');m.before(main);main.append(m)}""");tick(page,2)
 assert count(panel)=='6 / 7',(count(panel),panel.locator('#historyInfo').text_content());start(panel);tick(page,25)
 assert not state(page)['navigation'] and not state(page)['sends'] and state(page)['state']['phase']=='active',state(page)
 page.evaluate('window.__finish("Seventh reply complete")');tick(page,25);assert state(page)['navigation'] and not state(page)['sends'],state(page)
 check('audit: busy composer outside main prevents premature transfer');page.close()
 browser.close()
