"""Ten independent fault injections against production content/core, synthetic Chromium UI.
Optional baseline content and core arguments. No live ChatGPT requests.
"""
from pathlib import Path
import sys
fixture=Path(__file__).with_name('transfer_continuity_test.py')
exec(compile(fixture.read_text().split('cases=[before_confirmation')[0],str(fixture),'exec'))
# transfer fixture includes mixed layout helpers; pull in card builder only.
source=Path(__file__).with_name('passive_history_safety_test.py').read_text()
exec(compile(source[source.index('def card('):source.index('def long(')],'card-helper','exec'))
if len(sys.argv)>1: CONTENT=Path(sys.argv[1]).read_text()
if len(sys.argv)>2: CORE=Path(sys.argv[2]).read_text()
# Inject test-only fault controls and capture diagnostic RPCs. Existing script runs unchanged.
INJECT=INJECT.replace('seq:0,path:', 'seq:0,diagnostics:[],path:').replace("if(m.type==='recovery-get')", "if(m.type==='diagnostic-event'){t.diagnostics.push(m.data);return {ok:true};}if(m.type==='recovery-get')").replace('request:async(a,b,cb)=>cb({})','request:async(a,b,cb)=>cb(window.__failLease?null:{})')
ALIAS='/c/new'

def check_pending(p,expected='sending'):
    assert phase(p)==expected and len(sent(p))==1,(phase(p),state(p)['state'].get('reason'),sent(p))
def first_alias(p,q):
    first(p,q,False);path(p,ALIAS);tick(p,8);check_pending(p);path(p,NEW);tick(p,3);check_pending(p,'waiting');finish(p)
def first_alias_persistent(p,q):
    first(p,q,False);path(p,ALIAS);tick(p,10);check_pending(p);p.evaluate('window.__finish("CONTINUE")');tick(p,30)
    assert state(p)['navigation']=='https://chatgpt.com'+NEW and len(sent(p))==1,(phase(p),state(p)['navigation'])
    path(p,NEW);p.evaluate('window.__test.navigation=null');tick(p,5);tick(p,20)
    assert len(sent(p))==2 and sent(p)[1]['path']==NEW and sent(p)[1]['text']==WORK,(phase(p),sent(p))
def foreign_alias_before_confirm(p,q):
    first(p,q,False);path(p,'/c/unrelated');tick(p,8);assert phase(p)=='paused' and len(sent(p))==1 and not state(p)['navigation']
def stop_during_alias(p,q):
    first(p,q,False);path(p,ALIAS);tick(p,5);q.locator('#stop').click();path(p,NEW);p.evaluate('window.__finish("CONTINUE")');tick(p,20);assert phase(p)=='paused' and len(sent(p))==1 and not state(p)['state']['armed']
def foreign_project(p,q):
    first(p,q,False);path(p,'/g/g-p-other/c/new');tick(p,5);assert phase(p)=='paused' and len(sent(p))==1 and not state(p)['navigation']

def report_begin(p,q):
    q.locator('#roll').fill('20');q.locator('#roll').press('Tab');start(q);tick(p,18);assert len(sent(p))==1,(phase(p),sent(p))
def report_assert(p,q):
    text=q.locator('#safeFollowup').input_value();assert len(sent(p))==2 and sent(p)[-1]['text']==text and phase(p)=='paused' and not state(p)['navigation'],(phase(p),sent(p),q.locator('#safeFollowupFeedback').text_content())
    assert 'Не выполняй эти задачи' in text and 'не используй инструменты' in text.lower()
def report_button(p,q):
    report_begin(p,q);card(p);p.evaluate('document.querySelector("#composer-submit-button").disabled=true');tick(p,5);assert len(sent(p))==1
    p.evaluate('document.querySelector("#composer-submit-button").disabled=false');tick(p,10);report_assert(p,q)
def report_lease(p,q):
    report_begin(p,q);card(p);p.evaluate('window.__failLease=true');tick(p,5);assert len(sent(p))==1
    p.evaluate('window.__failLease=false');tick(p,10);report_assert(p,q)
def report_start_on_warning(p,q):
    card(p);tick(p,5);assert len(sent(p))==0;start(q);tick(p,10)
    assert len(sent(p))==1 and sent(p)[0]['text']==q.locator('#safeFollowup').input_value() and phase(p)=='paused',(phase(p),sent(p))
    tick(p,10);assert len(sent(p))==1

def report_never_repeat(p,q):
    report_begin(p,q);card(p);tick(p,10);report_assert(p,q);card(p);tick(p,20);assert len(sent(p))==2
    # Explicit restart must not queue another report on a blocked report.
    start(q);tick(p,10);assert len(sent(p))==2 and phase(p)=='paused'
def report_draft_and_stop(p,q):
    report_begin(p,q);card(p);p.evaluate('document.querySelector("#prompt-textarea").textContent="Мой черновик"');tick(p,5);assert len(sent(p))==1
    q.locator('#stop').click();p.evaluate('document.querySelector("#prompt-textarea").textContent=""');tick(p,40);assert len(sent(p))==1 and not state(p)['state']['armed']

cases=[first_alias,first_alias_persistent,foreign_alias_before_confirm,stop_during_alias,foreign_project,report_button,report_lease,report_start_on_warning,report_never_repeat,report_draft_and_stop]
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox']);passed=0
    for fn in cases:
        p,q=setup(browser,7 if fn in cases[:5] else 3)
        try:fn(p,q);passed+=1;print('PASS '+fn.__name__,flush=True)
        except Exception as e:print('FAIL '+fn.__name__+' '+str(e)[:1300],flush=True)
        finally:p.close()
    browser.close();print(f'RESULT {passed}/{len(cases)}',flush=True);sys.exit(0 if passed==len(cases) else 1)
