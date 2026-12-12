"""A trusted user action can send one distinct report request; no automatic sending or resume.
Runs actual content.js with simulated site/clock/storage, not live ChatGPT.
"""
from pathlib import Path
import sys
fixture=Path(__file__).with_name('passive_history_safety_test.py')
exec(compile(fixture.read_text().rsplit('with sync_playwright() as p:',1)[0],str(fixture),'exec'))

def prepare(browser,lang='ru'):
    page,panel=make(browser,scroll=False)
    card(page,lang);start(panel);run(page,5);assert count_send(page)==0
    assert state(page)['state']['terminalStop']['status']=='SAFETY'
    return page,panel

def clean(page,panel):
    text=panel.locator('#safeFollowup').input_value()
    run(page,100);assert count_send(page)==0
    panel.locator('#prepareSafeFollowup').click()
    run(page,5)
    t=state(page)
    assert count_send(page)==1 and t['sends'][-1]['text']==text,t
    assert 'Не выполняй эти задачи' in text
    assert t['state']['phase']=='paused' and not t['navigation']
    assert 'по твоему нажатию' in panel.locator('#safeFollowupFeedback').inner_text()
    page.evaluate('window.__finish("Отчёт о выполненной разрешённой работе.")')
    run(page,100);assert count_send(page)==1 and state(page)['state']['phase']=='paused'

def preserve(page,panel):
    page.locator('#prompt-textarea').fill('Мой черновик')
    panel.locator('#prepareSafeFollowup').click()
    assert page.locator('#prompt-textarea').inner_text()=='Мой черновик'
    assert 'черновик сохранён' in panel.locator('#safeFollowupFeedback').inner_text()
    assert count_send(page)==0

def synthetic(page,panel):
    panel.locator('#prepareSafeFollowup').evaluate('(e)=>e.click()')
    assert not page.locator('#prompt-textarea').inner_text().strip()
    assert count_send(page)==0

def repeat_warning(page,panel):
    panel.locator('#prepareSafeFollowup').click();run(page,5)
    assert count_send(page)==1
    card(page,'ru');run(page,100)
    assert count_send(page)==1 and state(page)['state']['phase']=='paused'

def busy(page,panel):
    page.evaluate('window.__busy(true)')
    panel.locator('#prepareSafeFollowup').click()
    assert not page.locator('#prompt-textarea').inner_text().strip()
    assert count_send(page)==0

def wrongroute(page,panel):
    page.evaluate("window.__test.path='/g/g-p-other/c/other'")
    panel.locator('#prepareSafeFollowup').click()
    assert not page.locator('#prompt-textarea').inner_text().strip()
    assert count_send(page)==0

cases=[('Russian notice: one distinct report by explicit click; no automatic resume',clean,'ru'),('English notice: one distinct report by explicit click',clean,'en'),('Second warning never causes automated send',repeat_warning,'ru'),('Existing draft preserved',preserve,'ru'),('Synthetic click ignored',synthetic,'ru'),('Active generation prevents insertion',busy,'ru'),('Different route prevents insertion',wrongroute,'ru')]
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox'])
    passed=0
    for name,fn,lang in cases:
        page,panel=prepare(browser,lang)
        try:
            fn(page,panel);passed+=1;print('PASS: '+name,flush=True)
        except Exception as e:
            print('FAIL: '+name+' '+repr(e),flush=True)
        finally:page.close()
    browser.close();print(f'RESULT {passed}/{len(cases)} PASS',flush=True)
    sys.exit(0 if passed==len(cases) else 1)
