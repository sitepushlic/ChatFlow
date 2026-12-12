"""Local Chromium, real scrolling, simulated lazy history and clock."""
from pathlib import Path
fixture=Path(__file__).with_name('mixed_layout_test.py')
exec(compile(fixture.read_text().split('with sync_playwright() as p:')[0],str(fixture),'exec'))
import sys

def make(browser,source,prior=9):
    page=browser.new_page(viewport={'width':1000,'height':800})
    css='#messages{height:240px;overflow-y:auto;overflow-anchor:none}#messages [data-dil-response]{min-height:3200px}#messages [data-search-result-target]{min-height:30px}'
    page.set_content(HTML.replace('</style>',css+'</style>'));page.evaluate(CORE)
    code=INJECT.replace(' eval(source);','''
    m.scrollTop=m.scrollHeight;
    m.addEventListener('scroll',()=>{if(m.scrollTop<=1&&!window.__loaded){window.__loaded=true;window.__older();}});
    eval(source);''')
    page.evaluate(code,{'source':source,'prior':prior,'mode':'late'});panel=page.locator('#chatflow-host');panel.locator('#start').wait_for();return page,panel

def drive(page,n=1):
    for _ in range(n):tick(page,1);page.wait_for_timeout(15)

with sync_playwright() as p:
    browser=p.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox']);passed=0
    if len(sys.argv)>1:
        baseline=Path(sys.argv[1]).read_text()
        page,panel=make(browser,baseline)
        start(panel);drive(page,35)
        assert not page.evaluate('!!window.__loaded') and state(page)['state']['round']==3 and not state(page)['navigation']
        print('BASELINE reproduced: still 3/9 after 35 simulated seconds',flush=True);page.close()
    page,panel=make(browser,CONTENT)
    assert state(page)['state']['round']==3
    drive(page,5);assert not page.evaluate('!!window.__loaded')
    start(panel)
    for i in range(35):
        drive(page)
        if page.evaluate('!!window.__loaded') and '9' in count(panel):break
    assert page.evaluate('!!window.__loaded') and state(page)['state']['round']==9 and not state(page)['sends'],(i,count(panel),state(page)['state'])
    print('PASS: 3 -> 9 without manual scrolling, live count before completion',flush=True);passed+=1
    for i in range(50):
        drive(page)
        if state(page)['navigation']:break
    assert state(page)['navigation'] and not state(page)['sends'],(count(panel),state(page)['state'])
    print('PASS: no command sent below threshold before full traversal; transfer after restored tail',flush=True);passed+=1;page.close()
    page,panel=make(browser,CONTENT);start(panel);drive(page,4);panel.locator('#stop').click();pos=page.evaluate('document.querySelector("#messages").scrollTop');drive(page,20);assert page.evaluate('document.querySelector("#messages").scrollTop')==pos and not state(page)['sends'] and not state(page)['navigation'];print('PASS: stop cancels accelerated scan',flush=True);passed+=1;page.close()
    browser.close();print(f'RESULT {passed}/3 PASS')
