"""Local Chromium DOM: actual content script; fake transport/clock, no ChatGPT account."""
from pathlib import Path
import sys,json
fixture=Path(__file__).with_name('passive_history_safety_test.py')
exec(compile(fixture.read_text().rsplit('with sync_playwright() as p:',1)[0],str(fixture),'exec'))
BASE_INJECT=INJECT
SRC='https://chatgpt.com/g/g-p-source/c/source'
TARGET='https://chatgpt.com/g/g-p-fixture/c/old'
TASK='Проверь тесты модуля визуализации и перечисли сбои.'
RUN={'source':SRC,'route':TARGET,'prompt':TASK}
# Mock only Chrome calls. Source and target claims/blocks are tested against the real worker in the JS suite.
INJECT=INJECT.replace('seq:0,path:', 'seq:0,eligible:false,blocked:false,claims:0,diag:[],path:')
INJECT=INJECT.replace("if(m.type==='recovery-get')", "if(m.type==='independent-get')return {ok:true,blocked:t.blocked,tasks:[],active:false,eligible:t.eligible};if(m.type==='independent-claim'){if(!t.eligible)return {ok:false};t.claims++;t.eligible=false;return {ok:true,task:"+json.dumps(RUN,ensure_ascii=False)+"};}if(m.type==='diagnostic-event'){t.diag.push(m.data);return {ok:true};}if(m.type==='recovery-get')")
def eligible(p):p.evaluate('window.__test.eligible=true')
def s(p):return state(p)['state']
def n(p):return len(state(p)['sends'])
def runq(p,q):
 eligible(p);run(p,40);assert n(p)==1 and state(p)['sends'][0]['text']==TASK and s(p)['phase']=='waiting',(state(p)['sends'],s(p).get('reason'),s(p).get('phase'));assert state(p)['claims']==1

def warning(p,q,lang):
 start(q);run(p,18);assert n(p)==1;card(p,lang);run(p,80);assert n(p)==1 and s(p)['phase']=='paused' and s(p)['terminalStop']['status']=='SAFETY';assert not state(p)['navigation'];assert q.locator('#prepareSafeFollowup').count()==0

def no_reports(p,q):
 warning(p,q,'ru');card(p);run(p,80);assert n(p)==1 and s(p)['safetyBlocked']==TARGET

def queued(p,q):
 runq(p,q);p.evaluate('window.__finish("CONTINUE")');run(p,50);assert n(p)==1 and s(p)['phase']=='done' and s(p)['independentRun']['completed'];assert not state(p)['navigation']

def blocked_task(p,q):
 runq(p,q);card(p);run(p,50);assert n(p)==1 and s(p)['phase']=='paused' and s(p)['terminalStop']['status']=='SAFETY' and not state(p)['navigation']

def draft(p,q):
 p.locator('#prompt-textarea').fill('Личный черновик');eligible(p);run(p,60);assert n(p)==0 and state(p)['claims']==0 and p.locator('#prompt-textarea').inner_text()=='Личный черновик'

def active(p,q):
 start(q);run(p,18);assert n(p)==1;eligible(p);run(p,20);assert n(p)==1 and state(p)['claims']==0

def reload_block(p,q):
 warning(p,q,'ru');saved=s(p);p.set_content(HTML);p.evaluate(CORE);src=INJECT.replace('now:0,state:null','now:100000,state:'+json.dumps(saved,ensure_ascii=False));p.evaluate(src,{'source':CONTENT,'prior':3,'mode':'normal'});q=p.locator('#chatflow-host');q.locator('#start').wait_for();p.evaluate('window.__test.blocked=true');run(p,50);assert n(p)==0 and q.locator('#start').is_disabled() and s(p)['phase']=='paused' and s(p)['safetyBlocked']==TARGET

def reload_running(p,q):
 runq(p,q);saved=s(p);# Reconstruct the same request already being generated; no second click is allowed.
 p.set_content(HTML);p.evaluate(CORE);src=INJECT.replace('now:0,state:null','now:100000,state:'+json.dumps(saved,ensure_ascii=False)).replace("user('Manually sent');reply('Partial')",'user('+json.dumps(TASK,ensure_ascii=False)+');reply("Partial")');p.evaluate(src,{'source':CONTENT,'prior':3,'mode':'busy'});q=p.locator('#chatflow-host');q.locator('#start').wait_for();run(p,25);assert n(p)==0 and s(p)['phase']=='waiting',(s(p).get('reason'),s(p).get('pending'));p.evaluate('window.__finish("CONTINUE")');run(p,40);assert n(p)==0 and s(p)['phase']=='done',(s(p).get('phase'),s(p).get('reason'))

def no_early_transfer(p,q):
 # Cache from a prior virtualized/remounted branch is intentionally huge;
 # the actual DOM and verified pairs only have three answers.
 p.locator('#chatflow-host').locator('#roll').fill('7');p.locator('#chatflow-host').locator('#roll').press('Tab')
 saved=s(p);saved['counter']={'chat':'old','ids':['id'+str(i) for i in range(50)],'aliases':[],'count':50};saved['round']=50
 p.set_content(HTML);p.evaluate(CORE);src=INJECT.replace('now:0,state:null','now:1000,state:'+json.dumps(saved,ensure_ascii=False));p.evaluate(src,{'source':CONTENT,'prior':3,'mode':'normal'});q=p.locator('#chatflow-host');q.locator('#start').wait_for();start(q);run(p,35);assert n(p)==1 and not state(p)['navigation'],(s(p).get('rollEvidence'),s(p).get('reason'))

def old_notice(p,q):
 card(p,kind='old');start(q);run(p,35);assert n(p)==1 and s(p)['phase']=='waiting'

cases=[('RU notice: no report/retry',lambda p,q:warning(p,q,'ru')),('EN notice: no report/retry',lambda p,q:warning(p,q,'en')),('repeat warning does not send',no_reports),('independent exact one-shot completion',queued),('independent task safety excludes transfer/retry',blocked_task),('user draft protected',draft),('active target untouched',active),('reload blocked chat without warning',reload_block),('reload confirmed independent request',reload_running),('stale history cache cannot force early rollover',no_early_transfer),('old warning ignored',old_notice)]
with sync_playwright() as pw:
 browser=pw.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox']);passed=0
 for name,fn in cases:
  p,q=make(browser,scroll=False)
  try:fn(p,q);passed+=1;print('PASS '+name,flush=True)
  except Exception as e:print('FAIL '+name+' '+repr(e)[:800],flush=True)
  finally:p.close()
 browser.close();print(f'RESULT {passed}/{len(cases)}',flush=True);sys.exit(0 if passed==len(cases) else 1)
