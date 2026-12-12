"""Local Chromium: bounded history traversal, latest-turn stability, manual transfer.
The site, clock, and storage are fixtures, not a real ChatGPT account.
"""
from pathlib import Path
fixture=Path(__file__).with_name('mixed_layout_test.py')
exec(compile(fixture.read_text().split('with sync_playwright() as p:')[0],str(fixture),'exec'))
import sys
if len(sys.argv)>1: CONTENT=Path(sys.argv[1]).read_text()

def make(browser,mode='normal',scroll=True):
    page=browser.new_page(viewport={'width':1000,'height':800});page.set_content(HTML.replace('</style>',('#messages{height:180px;overflow-y:auto;overflow-anchor:none}#messages>div{min-height:110px}' if scroll else '')+'</style>'));page.evaluate(CORE)
    code=INJECT.replace(' eval(source);','''
    m.scrollTop=m.scrollHeight;window.__scrollCalls=0;
    const original=m.scrollTo.bind(m);m.scrollTo=(...args)=>{window.__scrollCalls++;return original(...args)};
    window.__jitter=()=>{const old=m.firstElementChild;if(old!==m.lastElementChild)old.style.minHeight=(parseInt(old.style.minHeight||'110')===110?111:110)+'px'};
    eval(source);''')
    page.evaluate(code,{'source':CONTENT,'prior':3,'mode':mode});panel=page.locator('#chatflow-host');panel.locator('#start').wait_for();panel.locator('#roll').fill('20');panel.locator('#roll').press('Tab');return page,panel

def run(page,n,mutate=None):
    for i in range(n):
        if mutate:mutate(page,i)
        tick(page,1);page.wait_for_timeout(5)

with sync_playwright() as p:
    browser=p.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox']);passed=0
    cases=[]
    # At top the viewport height never settles. Old scanner loops until 600s,
    # then retries forever. Candidate restores the verified tail and sends once.
    def noisy(page,panel):
        start(panel)
        run(page,125,lambda pg,i:pg.evaluate('window.__jitter()'))
        t=state(page);assert len(t['sends'])==1 and not t['navigation'] and t['state']['historyIncomplete'],(t['state']['reason'],len(t['sends']))
        before=page.evaluate('window.__scrollCalls');run(page,20);assert page.evaluate('window.__scrollCalls')==before and len(state(page)['sends'])==1
    cases.append(('unstable history bounded; verified tail resumes once',noisy,True))
    def manual(page,panel):
        start(panel);run(page,5);panel.locator('#new').click();run(page,20)
        t=state(page);assert t['navigation'] and not t['sends'],(t['state']['reason'],len(t['sends']))
        page.evaluate('window.__next()');run(page,20);t=state(page);assert len(t['sends'])==1 and t['sends'][0]['text']==RESUME,t['state']
    cases.append(('manual transfer does not wait on full scan',manual,True))
    def churn(page,panel):
        page.evaluate('''()=>{const m=document.querySelector('#messages');const old=m.firstElementChild,reply=old.nextElementSibling;window.__churn=()=>{if(old.isConnected){old.remove();reply.remove()}else m.prepend(old,reply)}}''')
        start(panel);run(page,20,lambda pg,i:pg.evaluate('window.__churn()'))
        assert len(state(page)['sends'])==1,state(page)['state']['reason']
    cases.append(('older message mount/unmount cannot reset latest answer timer',churn,False))
    def missingtail(page,panel):
        start(panel);run(page,5);page.evaluate('''()=>{const m=document.querySelector('#messages');m.lastElementChild.remove();m.lastElementChild.remove()}''');run(page,160,lambda pg,i:pg.evaluate('window.__jitter()'))
        t=state(page);assert not t['sends'] and not t['navigation'] and t['state']['phase']=='paused',t['state']['reason']
        before=page.evaluate('window.__scrollCalls');run(page,20);assert page.evaluate('window.__scrollCalls')==before
    # Remove the tail and keep changing older geometry. A fresh retry may establish
    # a different last turn; the safety rule must never silently accept it.
    cases.append(('missing tail: pause, no false continuation or repeated scroll',missingtail,True))
    for name,fn,scroll in cases:
        page,panel=make(browser,scroll=scroll)
        try:fn(page,panel);print('PASS',name,flush=True);passed+=1
        except AssertionError as e:print('FAIL',name,str(e)[:250],flush=True)
        finally:page.close()
    browser.close();print(f'RESULT {passed}/{len(cases)} PASS');sys.exit(0 if passed==len(cases) else 1)
