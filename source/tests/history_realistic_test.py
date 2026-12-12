"""Local Chromium scroll regression. Real DOM, simulated site and clock."""
from pathlib import Path
fixture=Path(__file__).with_name('mixed_layout_test.py')
exec(compile(fixture.read_text().split('with sync_playwright() as p:')[0],str(fixture),'exec'))
import sys

def make(browser,kind):
    page=browser.new_page(viewport={'width':1000,'height':800})
    css='#messages{height:160px;overflow-y:'+('hidden' if kind=='hidden' else 'auto')+';overflow-anchor:none}#messages>div{min-height:110px}'
    page.set_content(HTML.replace('</style>',css+'</style>'));page.evaluate(CORE)
    code=INJECT.replace(' eval(source);', '''
      m.scrollTop=m.scrollHeight;
      m.addEventListener('scroll',()=>{if(m.scrollTop<=1&&!window.__loaded&&window.__due==null){window.__due=t.now+'''+('9000' if kind=='delayed' else '0')+''';}});
      eval(source);''')
    page.evaluate(code,{'source':CONTENT,'prior':7,'mode':'late'});panel=page.locator('#chatflow-host');panel.locator('#start').wait_for();return page,panel

def drive(page,panel,active,kind):
    if active:start(panel)
    else:
        panel.locator('#settings > summary').click();panel.get_by_text('Диагностика и сброс',exact=True).click();panel.locator('#recount').click()
    for i in range(110):
        if kind=='remount' and i==1:
            page.evaluate("""()=>{const old=document.querySelector('#messages'),next=old.cloneNode(false);next.append(...old.children);old.replaceWith(next);next.scrollTop=next.scrollHeight;next.addEventListener('scroll',()=>{if(next.scrollTop<=1&&!window.__loaded){window.__loaded=true;const u=next.firstChild,a=next.lastChild;for(let i=0;i<6;i++){const nu=u.cloneNode(true),na=a.cloneNode(true);nu.querySelector('[dir=auto]').textContent='Older '+i;na.querySelector('[data-dil-response]').setAttribute('data-dil-message-id','older-'+i);next.prepend(nu,na);}}});}""")
        page.evaluate('''()=>{if(window.__due!=null&&window.__test.now>=window.__due&&!window.__loaded){window.__loaded=true;window.__older();}}''')
        tick(page,1);page.wait_for_timeout(15)
        if (state(page)['navigation'] if active else count(panel)=='7 / 7'):break
    t=state(page)
    assert page.evaluate('!!window.__loaded'),(count(panel),t['state'].get('reason',''))
    if active:assert t['navigation'] and not t['sends'],(count(panel),t)
    else:assert count(panel)=='7 / 7' and not t['sends'],(count(panel),t)
    assert page.evaluate('''()=>{const m=document.querySelector('#messages');return Math.abs(m.scrollTop-(m.scrollHeight-m.clientHeight))<4}''')

with sync_playwright() as p:
    browser=p.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox']);passed=0
    for kind in ['hidden','delayed','remount']:
        for active in ([True] if kind=='remount' else [False,True]):
            page,panel=make(browser,kind)
            try:
                drive(page,panel,active,kind)
                print('PASS',kind,'active' if active else 'manual',flush=True);passed+=1
            except AssertionError as e:
                print('FAIL',kind,'active' if active else 'manual',str(e)[:300],flush=True)
            finally:page.close()
    browser.close();print(f'RESULT {passed}/5 PASS');sys.exit(0 if passed==5 else 1)
