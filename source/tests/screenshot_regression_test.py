"""Local Chromium scenarios; screenshot-derived text, reconstructed DOM."""
from pathlib import Path
fixture=Path(__file__).with_name('mixed_layout_test.py')
exec(compile(fixture.read_text().split('with sync_playwright() as p:')[0],str(fixture),'exec'))
import sys
base='Вы достигли максимальной длины этого обсуждения, но можете продолжить обсуждение, начав новый чат.'
source=Path(sys.argv[1]).read_text() if len(sys.argv)>1 else CONTENT
core=Path(sys.argv[2]).read_text() if len(sys.argv)>2 else CORE

def make(browser,prior=3,nested=False):
    page=browser.new_page(viewport={'width':1000,'height':800})
    css='#messages{height:240px;overflow-y:auto;overflow-anchor:none}#messages>div{min-height:120px}.inner-scroll{height:35px;overflow:auto}.inner-scroll>div{min-height:200px}' if nested else ''
    page.set_content(HTML.replace('</style>',css+'</style>'));page.evaluate(core)
    code=INJECT
    if nested:
        code=code.replace(' eval(source);','''
        const lastUser=m.children[m.children.length-2];const inner=document.createElement('div');inner.className='inner-scroll';lastUser.before(inner);inner.append(lastUser);
        m.scrollTop=m.scrollHeight;inner.scrollTop=inner.scrollHeight;
        m.addEventListener('scroll',()=>{if(m.scrollTop<=1&&!window.__loaded){window.__loaded=true;window.__older();}});
        eval(source);''')
    page.evaluate(code,{'source':source,'prior':prior,'mode':'late' if nested else 'normal'})
    panel=page.locator('#chatflow-host');panel.locator('#start').wait_for();return page,panel

def drive(page,n=1):
    for _ in range(n):tick(page,1);page.wait_for_timeout(12)

def banner(page,where='outside',role=False):
    page.evaluate('''([text,where,role])=>{const box=document.createElement('div');box.id='limit-card';if(role)box.setAttribute('role','alert');box.innerHTML='<span></span><div><button>Начать новый чат</button></div>';box.firstChild.textContent=text;const parent=where==='quote'?document.querySelector('[data-dil-response]'):where==='hidden'?document.querySelector('#messages'):document.body;if(where==='hidden')box.hidden=true;parent.append(box)}''',[base,where,role])

def waiting(browser):
    p,panel=make(browser);start(panel);drive(p,25);assert len(state(p)['sends'])==1,state(p);p.evaluate('window.__busy(false)');return p,panel

def quota(p):p.evaluate("()=>{const d=document.createElement('div');d.setAttribute('role','alert');d.textContent='You have reached your usage limit';document.body.append(d)}")
def nav(p):return state(p)['navigation']

def a01(browser):
    p,panel=waiting(browser);banner(p);drive(p,3);assert nav(p) and state(p)['state']['rolls']==1 and len(state(p)['sends'])==1;assert '/g/g-p-fixture/project' in nav(p);p.close()
def a02(browser):
    p,panel=make(browser);banner(p,role=True);start(panel);drive(p,3);assert nav(p) and not state(p)['sends'];p.close()
def a03(browser):
    p,panel=make(browser);banner(p,'quote');start(panel);drive(p,25);assert not nav(p) and len(state(p)['sends'])==1;p.close()
def a04(browser):
    p,panel=make(browser);banner(p,'hidden');start(panel);drive(p,25);assert not nav(p) and len(state(p)['sends'])==1;p.close()
def a05(browser):
    p,panel=waiting(browser);banner(p);quota(p);drive(p,3);assert not nav(p) and state(p)['state']['phase']=='waiting';p.close()
def a06(browser):
    p,panel=waiting(browser);panel.locator('#stop').click();banner(p);drive(p,10);assert not nav(p) and len(state(p)['sends'])==1;p.close()
def a07(browser):
    p,panel=waiting(browser);p.locator('#prompt-textarea').fill('Мой черновик');banner(p);drive(p,4);assert not nav(p) and state(p)['state']['phase']=='paused' and p.locator('#prompt-textarea').text_content()=='Мой черновик';p.close()
def a08(browser):
    p,panel=make(browser,9,True);assert state(p)['state']['round']==3;start(panel)
    # 0.6.14: never traverse history automatically. The three known answers
    # are a lower bound, so a hidden threshold cannot block a confirmed reply.
    drive(p,25)
    assert not p.evaluate('!!window.__loaded') and not nav(p) and len(state(p)['sends'])==1 and state(p)['state']['historyIncomplete'];p.close()
def a09(browser):
    p,panel=make(browser,9,True);start(panel);drive(p,3);banner(p);drive(p,3);assert nav(p) and not state(p)['sends'];p.close()
def a10(browser):
    p,panel=waiting(browser);banner(p);drive(p,3);assert nav(p);p.evaluate("document.querySelector('#limit-card').remove();window.__next()");drive(p,25);assert len(state(p)['sends'])==2 and state(p)['sends'][-1]['text']==RESUME;drive(p,10);assert len(state(p)['sends'])==2;p.close()

with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox']);passed=0
    for f in [a01,a02,a03,a04,a05,a06,a07,a08,a09,a10]:
        try:f(browser);passed+=1;print('PASS',f.__name__,flush=True)
        except Exception as e:print('FAIL',f.__name__,str(e)[:500],flush=True)
        finally:
            for page in [p for c in browser.contexts for p in c.pages]:page.close()
    browser.close();print(f'RESULT {passed}/10',flush=True)
    sys.exit(0 if passed==10 else 1)
