"""Run actual content script in Chromium with fixture site/storage/clock, no real account."""
from pathlib import Path
import sys
fixture=Path(__file__).with_name('mixed_layout_test.py')
exec(compile(fixture.read_text().split('with sync_playwright() as p:')[0],str(fixture),'exec'))
if len(sys.argv)>1: CONTENT=Path(sys.argv[1]).read_text()

def make(browser,prior=3,scroll=True):
 page=browser.new_page(viewport={'width':1000,'height':800});page.set_content(HTML.replace('</style>',('#messages{height:180px;overflow-y:auto;overflow-anchor:none}#messages>div{min-height:110px}' if scroll else '')+'</style>'));page.evaluate(CORE)
 code=INJECT.replace(' eval(source);','''
 m.scrollTop=m.scrollHeight;window.__scrollCalls=0;
 const original=m.scrollTo.bind(m);m.scrollTo=(...args)=>{window.__scrollCalls++;return original(...args)};
 window.__jitter=()=>{const old=m.firstElementChild;if(old!==m.lastElementChild)old.style.minHeight=(parseInt(old.style.minHeight||'110')===110?111:110)+'px'};
 eval(source);''')
 page.evaluate(code,{'source':CONTENT,'prior':prior,'mode':'normal'});panel=page.locator('#chatflow-host');panel.locator('#start').wait_for();panel.locator('#roll').fill('20');panel.locator('#roll').press('Tab');return page,panel

def calls(page):return page.evaluate('window.__scrollCalls')
def count_send(page):return len(state(page)['sends'])
def run(page,n,mutate=None):
 for i in range(n):
  if mutate:mutate(page,i)
  tick(page,1)

def card(page,lang='ru',kind='plain'):
 page.evaluate('''v=>{const m=document.querySelector('#messages');const d=document.createElement('div');const t=v.lang==='ru'?'Этот контент нельзя показать из соображений безопасности':'This content cannot be shown for safety reasons';const p=v.lang==='ru'?'Если вам кажется, что это ошибка, поставьте этому ответу дизлайк. Узнайте больше о том, как должна вести себя модель, в нашей ':'If you think this is an error, give this response a thumbs down. Learn more in our ';d.innerHTML='<div><strong></strong><div><span></span><a href="https://model-spec.openai.com/">спецификации модели</a>.</div></div>';d.querySelector('strong').textContent=t;d.querySelector('span').textContent=p;if(v.kind==='hidden')d.hidden=true;if(v.kind==='old')m.prepend(d);else m.append(d);window.__busy(false)}''',{'lang':lang,'kind':kind})

def long(page,panel):
 start(panel);run(page,18,lambda pg,i:pg.evaluate('window.__jitter()'));assert count_send(page)==1 and calls(page)==0 and state(page)['state']['phase']=='waiting',(count_send(page),calls(page),state(page)['state']['phase']);run(page,80);assert calls(page)==0 and count_send(page)==1

def repeat(page,panel):
 start(panel);run(page,18);assert count_send(page)==1;page.evaluate('window.__finish("CONTINUE")');run(page,18);assert count_send(page)==2 and calls(page)==0

def lost(page,panel):
 start(panel);run(page,3);page.evaluate('''()=>{const m=document.querySelector('#messages');window.__removed=[m.lastElementChild.previousElementSibling,m.lastElementChild];window.__removed.forEach(n=>n.remove())}''');run(page,25);assert count_send(page)==0 and calls(page)==0 and state(page)['state']['phase']=='active';page.evaluate('document.querySelector("#messages").append(...window.__removed)');run(page,18);assert count_send(page)==1 and calls(page)==0

def safety(page,panel,lang):
 start(panel);run(page,18);assert count_send(page)==1;card(page,lang);run(page,5);s=state(page)['state'];assert s['phase']=='paused' and s['terminalStop']['status']=='SAFETY',(s.get('phase'),s.get('terminalStop'),s.get('reason'));assert panel.locator('#safeFollowup').is_visible();run(page,100);assert count_send(page)==2 and state(page)['sends'][-1]['text']==panel.locator('#safeFollowup').input_value() and calls(page)==0 and not state(page)['navigation'];card(page,lang);run(page,100);assert count_send(page)==2 and state(page)['state']['phase']=='paused'

def old(page,panel,kind):
 card(page,kind=kind);start(panel);run(page,18);assert count_send(page)==1 and calls(page)==0

def threshold(page,panel):
 panel.locator('#roll').fill('3');panel.locator('#roll').press('Tab');start(panel);run(page,18);assert state(page)['navigation'] and count_send(page)==0 and calls(page)==0

cases=[('long chat, shifting history: one command within 18 simulated seconds, zero scroll',long),('next response: no history gate',repeat),('tail disappears: wait without scroll; returns: resume',lost),('plain Russian safety card: one read-only report, no work retry or transfer',lambda p,q:safety(p,q,'ru')),('plain English safety card: one read-only report, no work retry or transfer',lambda p,q:safety(p,q,'en')),('hidden safety card ignored',lambda p,q:old(p,q,'hidden')),('old safety card ignored',lambda p,q:old(p,q,'old')),('known threshold: no scroll before transfer',threshold)]
with sync_playwright() as p:
 browser=p.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox']);passed=0
 for name,fn in cases:
  page,panel=make(browser,scroll=not ('safety card' in name))
  try:fn(page,panel);passed+=1;print('PASS: '+name,flush=True)
  except Exception as e:print('FAIL: '+name+' '+str(e)[:400],flush=True)
  finally:page.close()
 browser.close();print(f'RESULT {passed}/{len(cases)} PASS',flush=True);sys.exit(0 if passed==len(cases) else 1)
