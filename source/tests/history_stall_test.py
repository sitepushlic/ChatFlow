"""Local Chromium: lazy scroll history + 30-minute stall policy. No real account.
Clock, storage and project navigation are simulated; DOM and scrolling are real.
"""
from pathlib import Path
fixture=Path(__file__).with_name('mixed_layout_test.py')
exec(compile(fixture.read_text().split('with sync_playwright() as p:')[0],str(fixture),'exec'))

def advance(page, minutes=1, n=1):
    page.evaluate('''async ([ms,n])=>{for(let i=0;i<n;i++){window.__test.now+=ms;await window.__test.tick();await Promise.resolve()}}''',[minutes*60000,n])

def lazy(browser,load=True):
    page=browser.new_page();page.set_content(HTML.replace('</style>','#messages{height:160px;overflow-y:auto;overflow-anchor:none}#messages>div{min-height:110px}</style>'));page.evaluate(CORE)
    inject=INJECT.replace(' eval(source);', '''
    m.scrollTop=m.scrollHeight;
    if(window.__older && '''+('true' if load else 'false')+''')m.addEventListener('scroll',()=>{if(m.scrollTop<=1&&!window.__loaded){window.__loaded=true;window.__older();}});
    eval(source);''')
    page.evaluate(inject,{'source':CONTENT,'prior':7,'mode':'late'});panel=page.locator('#chatflow-host');panel.locator('#start').wait_for();return page,panel

with sync_playwright() as p:
    browser=p.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox']);passed=0
    page,panel=lazy(browser);start(panel)
    tick(page,25);t=state(page);assert not page.evaluate('!!window.__loaded') and not t['navigation'] and len(t['sends'])==1 and t['state']['historyIncomplete'],(count(panel),t)
    print('PASS: passive minimum, no automatic scrolling, continue confirmed tail',flush=True);passed+=1;page.close()
    page,panel=lazy(browser)
    panel.locator('#settings > summary').click();panel.get_by_text('Диагностика и сброс',exact=True).click();panel.locator('#recount').click()
    for i in range(100):
        tick(page,1);page.wait_for_timeout(20)
        if count(panel)=='7 / 7':break
    assert count(panel)=='7 / 7' and page.evaluate('''()=>{const m=document.querySelector('#messages');return Math.abs(m.scrollTop-(m.scrollHeight-m.clientHeight))<4}'''),(count(panel),state(page))
    tick(page,10);assert count(panel)=='7 / 7' and not state(page)['sends'];print('PASS: explicit manual scan, restore tail, no duplicate IDs, no sends',flush=True);passed+=1;page.close()
    page,panel=setup(browser,1);start(panel);tick(page,25);assert state(page)['state']['phase']=='waiting';advance(page,n=29);assert not state(page)['navigation'];advance(page,n=2);assert state(page)['navigation'] and len(state(page)['sends'])==1,state(page);print('PASS: 29 min no transfer, after 30 min same-project transfer while busy',flush=True);passed+=1;page.close()
    page,panel=setup(browser,1);start(panel);tick(page,25);advance(page,n=20);page.evaluate('window.__native("More generated content", "pair")');advance(page,n=20);assert not state(page)['navigation'];advance(page,n=11);assert state(page)['navigation'];print('PASS: changing answer resets the 30-minute clock',flush=True);passed+=1;page.close()
    page,panel=setup(browser,1);start(panel);tick(page,25);advance(page,n=20);panel.locator('#stop').click();advance(page,n=35);assert not state(page)['navigation'] and state(page)['state']['phase']=='paused';print('PASS: manual stop prevents automatic transfer',flush=True);passed+=1;page.close()
    page,panel=setup(browser,1);start(panel);tick(page,25);advance(page,n=20);page.evaluate('''()=>{const d=document.createElement('div');d.setAttribute('role','alert');d.textContent='You have reached your usage limit';document.body.append(d)}''');advance(page,n=35);assert not state(page)['navigation'],state(page);print('PASS: quota alert prevents automatic transfer',flush=True);passed+=1;page.close()
    page,panel=setup(browser,1);start(panel);tick(page,25);advance(page,n=20);page.locator('#prompt-textarea').fill('My draft');advance(page,n=35);assert not state(page)['navigation'] and page.locator('#prompt-textarea').text_content()=='My draft';print('PASS: user draft blocks forced transfer',flush=True);passed+=1;page.close()
    page,panel=setup(browser,1);start(panel);tick(page,25);advance(page,n=20);advance(page,minutes=60);assert not state(page)['navigation'];print('PASS: computer sleep/large clock jump does not trigger a transfer',flush=True);passed+=1;page.close()
    browser.close();print(f'RESULT {passed}/8 PASS')
