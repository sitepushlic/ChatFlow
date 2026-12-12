"""One read-only report on a fresh warning; no work retry or transfer."""
from pathlib import Path
import sys
fixture=Path(__file__).with_name('passive_history_safety_test.py')
exec(compile(fixture.read_text().rsplit('with sync_playwright() as p:',1)[0],str(fixture),'exec'))

def begin(browser):
    p,q=make(browser,scroll=False);start(q);run(p,18);assert count_send(p)==1;return p,q

def assert_report(p,q):
    t=state(p);text=q.locator('#safeFollowup').input_value()
    assert count_send(p)==2,(t['state']['reason'],q.locator('#safeFollowupFeedback').text_content(),t['sends'])
    assert t['sends'][-1]['text']==text and 'Не выполняй эти задачи' in text and 'не используй инструменты' in text.lower()
    assert t['state']['phase']=='paused' and not t['navigation'] and calls(p)==0

def fresh(p,q,lang):
    card(p,lang);run(p,10);assert_report(p,q)
    p.evaluate('window.__finish("Список разрешённых задач, отчёт.")');run(p,100)
    assert count_send(p)==2 and state(p)['state']['phase']=='paused' and not state(p)['navigation']

def repeat(p,q):
    card(p);run(p,10);assert_report(p,q);card(p);run(p,100)
    assert count_send(p)==2 and state(p)['state']['phase']=='paused' and not state(p)['navigation']

def draft(p,q):
    p.locator('#prompt-textarea').fill('Мой черновик');card(p);run(p,45)
    assert count_send(p)==1 and p.locator('#prompt-textarea').inner_text()=='Мой черновик'

def route(p,q):
    card(p);run(p,1);p.evaluate("window.__test.path='/g/g-p-other/c/other'");run(p,50)
    assert count_send(p)==1

def stop(p,q):
    card(p);run(p,1);q.locator('#stop').click();run(p,50)
    assert count_send(p)==1 and not state(p)['state']['armed']

def missing_editor(p,q):
    p.evaluate('window.__savedEditor=document.querySelector("#prompt-textarea");window.__savedEditor.remove()');card(p);run(p,10)
    assert count_send(p)==1
    p.evaluate('document.querySelector("form").prepend(window.__savedEditor)');run(p,10);assert_report(p,q)

def expired(p,q):
    p.evaluate('window.__savedEditor=document.querySelector("#prompt-textarea");window.__savedEditor.remove()');card(p);run(p,40)
    p.evaluate('document.querySelector("form").prepend(window.__savedEditor)');run(p,20)
    assert count_send(p)==1 and state(p)['state']['phase']=='paused'

def old(p,q):
    card(p,kind='old');p.evaluate('window.__finish("Normal answer")');run(p,20)
    assert count_send(p)==2 and state(p)['sends'][-1]['text']!=q.locator('#safeFollowup').input_value()

def idle(browser):
    p,q=make(browser,scroll=False);card(p);run(p,30);assert count_send(p)==0
    start(q);run(p,20);assert count_send(p)==1 and state(p)['state']['phase']=='paused'
    assert state(p)['sends'][-1]['text']==q.locator('#safeFollowup').input_value();run(p,20);assert count_send(p)==1;p.close()

cases=[('RU notice, single report, no work resume',lambda p,q:fresh(p,q,'ru')),('EN notice, single report, no work resume',lambda p,q:fresh(p,q,'en')),('warning on report never repeats',repeat),('user draft preserved',draft),('route change cancels',route),('manual stop cancels',stop),('editor returns within wait',missing_editor),('editor never returns before timeout',expired),('old card no report',old)]
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox']);passed=0
    for name,fn in cases:
        p,q=begin(browser)
        try:fn(p,q);passed+=1;print('PASS '+name,flush=True)
        except Exception as e:print('FAIL '+name+' '+repr(e)[:800],flush=True)
        finally:p.close()
    try:idle(browser);passed+=1;print('PASS idle notice no send; explicit Start queues one report',flush=True)
    except Exception as e:print('FAIL idle notice '+repr(e)[:800],flush=True)
    browser.close();print(f'RESULT {passed}/{len(cases)+1}',flush=True);sys.exit(0 if passed==len(cases)+1 else 1)
