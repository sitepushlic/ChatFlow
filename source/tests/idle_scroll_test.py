"""Real Chromium DOM; site, clock and extension storage simulated."""
from pathlib import Path
fixture=Path(__file__).with_name('mixed_layout_test.py')
exec(compile(fixture.read_text().split('with sync_playwright() as p:')[0],str(fixture),'exec'))

def make(browser,paused=False):
    page=browser.new_page(viewport={'width':1000,'height':800})
    page.set_content(HTML.replace('</style>','#messages{height:160px;overflow-y:auto;overflow-anchor:none}#messages>div{min-height:110px}</style>'));page.evaluate(CORE)
    code=INJECT.replace(' eval(source);', '''
      m.scrollTop=m.scrollHeight;
      window.__scrollCalls=[];
      const orig=m.scrollTo.bind(m);
      m.scrollTo=(opts)=>{window.__scrollCalls.push(opts.top);orig(opts);};
      m.addEventListener('scroll',()=>{if(m.scrollTop<=1&&!window.__loaded){window.__loaded=true;window.__older();}});
      eval(source);''')
    if paused: code=code.replace('eval(source);', "t.state={owner:1,phase:'paused',armed:true,log:[],reason:'NEED_USER',round:0,total:0,rolls:0};eval(source);")
    page.evaluate(code,{'source':CONTENT,'prior':7,'mode':'late'});panel=page.locator('#chatflow-host');panel.locator('#start').wait_for();return page,panel

def drive(page,n=1):
    for i in range(n):tick(page,1);page.wait_for_timeout(10)
def calls(page):return page.evaluate('window.__scrollCalls.length')
def position(page):return page.evaluate('document.querySelector("#messages").scrollTop')
def user_scroll(page,top):page.evaluate('v=>document.querySelector("#messages").scrollTop=v',top);page.wait_for_timeout(40)
def recount(panel):
    if panel.locator('#settings').get_attribute('open') is None:panel.locator('#settings > summary').click()
    if not panel.locator('#recount').is_visible():panel.get_by_text('Диагностика и сброс',exact=True).click()
    panel.locator('#recount').click()

with sync_playwright() as p:
    browser=p.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox']);passed=0
    for paused in [False,True]:
        page,panel=make(browser,paused);initial=position(page);drive(page,25)
        assert position(page)==initial and calls(page)==0,(paused,position(page),initial,calls(page))
        user_scroll(page,20);drive(page,15);assert position(page)==20 and calls(page)==0
        user_scroll(page,0);drive(page,10);assert page.evaluate('!!window.__loaded') and calls(page)==0
        user_scroll(page,210);drive(page,15);assert position(page)==210 and calls(page)==0 and not state(page)['sends'] and state(page)['state']['round']==7
        print('PASS: passive scroll, paused='+str(paused),flush=True);passed+=1;page.close()
    page,panel=make(browser);recount(panel)
    for i in range(100):
        drive(page)
        if count(panel)=='7 / 7' and panel.locator('#recount').text_content()=='Пересчитать историю':break
    assert count(panel)=='7 / 7' and calls(page)>0 and page.evaluate('!!window.__loaded') and not state(page)['sends'],(count(panel),calls(page))
    n=calls(page);user_scroll(page,210);drive(page,20);assert calls(page)==n and position(page)==210
    print('PASS: manual recount finishes and releases viewport',flush=True);passed+=1;page.close()
    page,panel=make(browser);recount(panel);drive(page,3);assert calls(page)>0;recount(panel);n=calls(page);user_scroll(page,20);drive(page,30);assert calls(page)==n and position(page)==20 and not state(page)['sends'];print('PASS: manual recount cancel',flush=True);passed+=1;page.close()
    for quota in [False,True]:
        page,panel=make(browser);start(panel)
        for i in range(30):
            drive(page)
            if calls(page)>0:break
        assert calls(page)>0
        if quota:
            page.evaluate('''()=>{const d=document.createElement('div');d.setAttribute('role','alert');d.textContent='You have reached your usage limit';document.body.append(d)}''');drive(page,2)
        else:panel.locator('#stop').click()
        assert state(page)['state']['phase']=='paused';n=calls(page);user_scroll(page,20);drive(page,30);assert calls(page)==n and position(page)==20 and not state(page)['navigation'] and not state(page)['sends'];print('PASS: active scan stopped, quota='+str(quota),flush=True);passed+=1;page.close()
    page,panel=make(browser);recount(panel);drive(page,3);n=calls(page);page.evaluate("window.__test.path='/g/g-p-fixture/c/other'");user_scroll(page,20);drive(page,25);assert calls(page)==n and position(page)==20;print('PASS: route change cancels manual scan',flush=True);passed+=1;page.close()
    browser.close();print(f'RESULT {passed}/7 PASS')
