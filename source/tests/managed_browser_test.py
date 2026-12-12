"""Actual content script + Chromium DOM; fake server, storage, clock. No live account."""
from pathlib import Path
fixture=Path(__file__).with_name('mixed_layout_test.py')
exec(compile(fixture.read_text().split('with sync_playwright() as p:')[0],str(fixture),'exec'))
def open_card(panel):
 if not panel.locator('#settings').evaluate('(e)=>e.open'):panel.locator('#settings > summary').click()
 panel.locator('#contextDetails summary').click()
CARD='Цель: GeoLog. Repo: sitepushlic/GeoLog-Unified. main/NEXT.md. TEM и 0.44 не менять. Требуются GitHub и тесты.'
INJECT=INJECT.replace('({source,prior,mode})','({source,prior,mode,cfg})').replace('now:0,state:null,tick:null','now:0,state:null,cfg,tick:null').replace("if(m.type==='context-get')return {ok:true,data:{enabled:false,card:'',rev:0}};", "if(m.type==='context-get')return t.cfg===null?{ok:false,error:'storage failed'}:{ok:true,data:t.cfg};if(m.type==='context-save'){if(m.rev!==t.cfg.rev)return {ok:false,error:'revision conflict'};t.cfg={...m.value,rev:t.cfg.rev+1};return {ok:true,data:t.cfg};}if(m.type==='context-progress'){if(t.failProgress)return {ok:false,error:'storage failed'};if(t.state.checkpoint.at!==m.at||t.state.checkpoint.answerId!==m.answerId||t.state.contextRun.rev!==t.cfg.rev)return {ok:false,error:'stale progress'};if(t.state.progressNote)t.cfg.progressNote=JSON.parse(JSON.stringify(t.state.progressNote));else delete t.cfg.progressNote;return {ok:true,data:{saved:!!t.cfg.progressNote}};}")
# Bound task simulation: the actual UI and dispatch code run; worker replies are fixtures.
INJECT=INJECT.replace("if(m.type==='identity')", "if(m.type==='context-check'){if(t.checkUnavailable)return undefined;return t.cfg.blocked||!t.state?.contextRun?.link||t.state.contextRun.rev!==t.cfg.rev?{ok:false,error:'Связь со Studio отозвана'}:{ok:true,data:true};}if(m.type==='context-unlink'){if(m.rev!==t.cfg.rev)return {ok:false,error:'revision conflict'};t.cfg={enabled:false,card:'',rev:t.cfg.rev+1};return {ok:true,data:t.cfg};}if(m.type==='identity')").replace("if(m.type==='state-put'){t.state=", "if(m.type==='state-put'){if(m.state.contextRun?.link&&['active','sending','waiting','handoff','rollover'].includes(m.state.phase)&&(t.cfg.blocked||(t.rejectFinal&&m.state.phase==='sending'&&m.state.pending?.clicked))){t.cfg.blocked='Связь со Studio отозвана';return {ok:false,revoked:true,error:t.cfg.blocked};}t.state=")
def setup_managed(browser,prior=3,cfg=None):
 page=browser.new_page();page.set_content(HTML);page.evaluate(CORE);page.evaluate(INJECT,{'source':CONTENT,'prior':prior,'mode':'normal','cfg':cfg if cfg is not None else {'enabled':True,'card':CARD,'rev':1}});panel=page.locator('#chatflow-host');panel.locator('#start').wait_for();return page,panel
def phase(page):return state(page)['state']['phase']
def nsend(page):return len(state(page)['sends'])
def begin(page,panel):start(panel);tick(page,25);assert nsend(page)==1 and phase(page)=='waiting',state(page)
def finish(page,text):page.evaluate('v=>window.__finish(v)',text);tick(page,25)
def await_roll(page):
 # Since 0.6.3, a newly scrollable transcript needs a top dwell and tail restoration.
 # Wait for the navigation event, not an arbitrary earlier sampling point.
 for _ in range(60):
  if state(page)['navigation']:return
  tick(page,1)
 assert state(page)['navigation'],state(page)
def full_then_compact(page,panel):
 begin(page,panel);assert CARD in state(page)['sends'][0]['text'];finish(page,'Проверки выполнены\nCONTINUE');assert nsend(page)==2 and CARD not in state(page)['sends'][1]['text'];assert phase(page)=='waiting'
def rollover_card(page,panel):
 begin(page,panel);finish(page,'Проверки выполнены\nCONTINUE');await_roll(page);page.evaluate('window.__next()');tick(page,25);assert nsend(page)==2 and CARD in state(page)['sends'][-1]['text'] and phase(page)=='waiting';finish(page,'BLOCKED\nНет доступа к GitHub');assert nsend(page)==2 and phase(page)=='paused'
def initial_over_threshold(page,panel):
 start(panel);tick(page,25);assert nsend(page)==0 and state(page)['navigation'];page.evaluate('window.__next()');tick(page,25);assert nsend(page)==1 and CARD in state(page)['sends'][0]['text'];assert phase(page)=='waiting'
def stop_status(text,expected='paused'):
 def scenario(page,panel):
  begin(page,panel);finish(page,text);assert nsend(page)==1 and phase(page)==expected,state(page);tick(page,100);assert nsend(page)==1
 return scenario
def quota(page,panel):
 page.evaluate("document.body.insertAdjacentHTML('beforeend','<div role=alert>message limit</div>')");start(panel);tick(page,25);assert nsend(page)==0 and phase(page)=='paused' and not state(page)['navigation']
def unsaved(page,panel):
 open_card(panel);panel.locator('#contextCard').fill(CARD+' Изменение');start(panel);tick(page,25);assert nsend(page)==0 and phase(page)=='idle';panel.locator('#contextSave').click();panel.locator('#contextStatus').get_by_text('Проектный режим',exact=False).wait_for() if False else None;tick(page,3);start(panel);tick(page,25);assert nsend(page)==1 and 'Изменение' in state(page)['sends'][0]['text']
def scope_isolation(page,panel):
 # Current run is pinned to one project, even with a stored card.
 begin(page,panel);page.evaluate("window.__test.path='/g/g-p-other/c/other'");tick(page,5);assert nsend(page)==1 and phase(page)=='paused'
def config_failure(page,panel):
 page.evaluate('window.__test.cfg=null');start(panel);tick(page,25);assert nsend(page)==0 and phase(page)=='idle'
REPORT='Результат сохранён\nСохранено: commit abc123\nИсточник: main/NEXT.md\nСледующий шаг: импорт LAS\nCONTINUE'
def progress_rollover(page,panel):
 begin(page,panel);finish(page,REPORT);await_roll(page);assert state(page)['state']['progressNote']['fields']['saved']=='commit abc123',state(page);page.evaluate('window.__next()');tick(page,25);msg=state(page)['sends'][-1]['text'];assert CARD in msg and 'commit abc123' in msg and 'НЕ проверен и не принят' in msg and 'импорт LAS' in msg

def progress_missing_clears(page,panel):
 begin(page,panel);finish(page,REPORT);assert state(page)['state']['progressNote'];
 for _ in range(60):
  if nsend(page)==2 and phase(page)=='waiting':break
  tick(page,1)
 assert nsend(page)==2 and phase(page)=='waiting',state(page)
 finish(page,'Новый отчёт без полей\nCONTINUE');assert 'progressNote' not in state(page)['state'];await_roll(page);page.evaluate('window.__next()');tick(page,25);assert 'commit abc123' not in state(page)['sends'][-1]['text']

def progress_secret(page,panel):
 begin(page,panel);finish(page,REPORT.replace('commit abc123','ghp_'+'a'*36));assert 'progressNote' not in state(page)['state'];await_roll(page);page.evaluate('window.__next()');tick(page,25);assert 'ghp_'+'a'*36 not in state(page)['sends'][-1]['text']

def progress_blocked(page,panel):
 begin(page,panel);finish(page,REPORT.replace('CONTINUE','BLOCKED'));assert phase(page)=='paused' and 'progressNote' not in state(page)['state'] and not state(page)['navigation']

def progress_card_revision(page,panel):
 begin(page,panel);finish(page,REPORT);assert state(page)['state']['progressNote'];panel.locator('#stop').click();tick(page,3);open_card(panel);panel.locator('#contextCard').fill(CARD+' Новая задача');panel.locator('#contextSave').click();tick(page,3);start(panel);tick(page,25);assert 'progressNote' not in state(page)['state'];assert 'commit abc123' not in state(page)['sends'][-1]['text']

def progress_restored_after_restart(page,panel):
 cfg={'enabled':True,'card':CARD,'rev':1,'progressNote':{'project':'g-p-fixture','rev':1,'url':'https://chatgpt.com/g/g-p-fixture/c/previous','fields':{'saved':'commit old123','source':'main/NEXT.md','next':'продолжить импорт'}}}
 page.evaluate('v=>window.__test.cfg=v',cfg);open_card(panel);panel.locator('#contextReload').click();tick(page,3);assert 'продолжить импорт' in panel.locator('#progressStatus').text_content();begin(page,panel);assert 'commit old123' in state(page)['sends'][0]['text']

def progress_storage_failure(page,panel):
 begin(page,panel);page.evaluate('window.__test.failProgress=true');finish(page,REPORT);assert phase(page)=='paused' and nsend(page)==1 and not state(page)['navigation'];assert 'Не удалось сохранить сводку' in panel.locator('#reason').text_content()

def progress_durable_saved_and_cleared(page,panel):
 begin(page,panel);finish(page,REPORT);assert state(page)['cfg']['progressNote']['fields']['saved']=='commit abc123';finish(page,'Новый отчёт без полей\nCONTINUE');assert 'progressNote' not in state(page)['cfg']

def linked(page,panel,blocked=False):
 cfg={'enabled':True,'card':CARD,'rev':1,'link':{'project':'p','task':'t','run':'r1','revoked':blocked}}
 if blocked:cfg['blocked']='Связь со Studio отозвана'
 page.evaluate('v=>window.__test.cfg=v',cfg);open_card(panel);panel.locator('#contextReload').click();tick(page,3)

def linked_normal(page,panel):
 linked(page,panel);assert panel.locator('#contextSave').is_disabled();begin(page,panel);assert state(page)['state']['contextRun']['link']['run']=='r1';finish(page,'Результат сохранён\nCONTINUE');assert nsend(page)==2 and phase(page)=='waiting'

def linked_revoked_waiting(page,panel):
 linked(page,panel);begin(page,panel);page.evaluate("window.__test.cfg.blocked='Связь со Studio отозвана'");tick(page,3);assert phase(page)=='paused' and nsend(page)==1;finish(page,'Сохранено\nCONTINUE');assert nsend(page)==1 and not state(page)['navigation']

def linked_revoked_initial(page,panel):
 linked(page,panel,True);start(panel);tick(page,25);assert nsend(page)==0 and phase(page)=='idle' and 'отозвана' in panel.locator('#reason').text_content()

def linked_revoked_before_click(page,panel):
 linked(page,panel);page.evaluate('window.__test.rejectFinal=true');start(panel);tick(page,25);assert nsend(page)==0 and phase(page)=='paused',state(page);assert state(page)['state']['uncertain']['text'];assert 'отозвана' in panel.locator('#reason').text_content()

def linked_revoked_during_roll(page,panel):
 linked(page,panel);begin(page,panel);finish(page,'Результат\nCONTINUE');await_roll(page);page.evaluate("window.__next();window.__test.cfg.blocked='Связь со Studio отозвана'");tick(page,25);assert nsend(page)==1 and phase(page)=='paused'

def linked_unlink(page,panel):
 linked(page,panel,True);page.on('dialog',lambda d:d.accept());panel.locator('#contextUnlink').click();tick(page,3);assert panel.locator('#contextCard').input_value()=='' and not panel.locator('#contextSave').is_disabled();assert not panel.locator('#contextUnlink').is_visible();assert nsend(page)==0

def linked_check_failure(page,panel):
 linked(page,panel);begin(page,panel);page.evaluate('window.__test.checkUnavailable=true');tick(page,3);assert phase(page)=='paused' and nsend(page)==1;assert 'Не удалось подтвердить' in panel.locator('#reason').text_content()

cases=[('linked attempt normal dispatch',linked_normal,3),('revoked while waiting never repeats',linked_revoked_waiting,3),('revoked card cannot start',linked_revoked_initial,3),('revocation at last persist before click',linked_revoked_before_click,3),('revocation during rollover',linked_revoked_during_roll,6),('explicit unlink clears card',linked_unlink,3),('failed lifecycle check stops safely',linked_check_failure,3),('persisted note restores on explicit start',progress_restored_after_restart,3),('storage failure stops before another send',progress_storage_failure,6),('durable note saved and cleared',progress_durable_saved_and_cleared,3),('carry fresh report to new chat',progress_rollover,6),('missing report clears stale progress',progress_missing_clears,5),('recognizable secret not transferred',progress_secret,6),('blocked report never accepted',progress_blocked,6),('new card revision clears prior report',progress_card_revision,3),('full then compact',full_then_compact,3),('rollover then missing tools',rollover_card,6),('existing 7 responses -> new full task',initial_over_threshold,7),('leading BLOCKED',stop_status('BLOCKED\nНет инструментов. Не буду имитировать.'),3),('NEED_USER',stop_status('Нужен ввод\nNEED_USER'),3),('DONE awaits human review',stop_status('Результат\nDONE','done'),3),('missing status stops',stop_status('Результат без статуса'),3),('conflicting statuses stop',stop_status('BLOCKED\nОшибка\nCONTINUE'),3),('actual quota holds',quota,3),('unsaved card protected and saved update',unsaved,3),('other project does not get card',scope_isolation,3),('config storage failure no fallback',config_failure,3)]
with sync_playwright() as p:
 browser=p.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox']);passed=0
 for name,fn,prior in cases:
  page,panel=setup_managed(browser,prior)
  try:fn(page,panel);passed+=1;print('PASS: '+name,flush=True)
  except Exception as e:print('FAIL: '+name+' '+str(e)[:1500],flush=True)
  finally:page.close()
 browser.close();print(f'RESULT {passed}/{len(cases)} PASS');assert passed==len(cases)
