"""Adversarial liveness tests: actual content code, Chromium, simulated clock/server."""
from pathlib import Path
fixture=Path(__file__).with_name('network_recovery_test.py')
exec(compile(fixture.read_text().split('cases=[offline_before')[0],str(fixture),'exec'))
def jump(page,seconds):
 page.evaluate('n=>window.__test.now+=n*1000',seconds);tick(page,3)
def paused(page,n=1,reason=None):
 t=state(page);assert len(t['sends'])==n and not t['navigation'] and t['state']['phase']=='paused', (t['state']['phase'],t['state'].get('reason'),len(t['sends']),t['navigation'])
 if reason:assert reason in t['state'].get('reason',''),t['state'].get('reason')
def fail_stream(page,panel,text='Ошибка в потоке сообщений',role=False):
 begin(page,panel);page.evaluate('window.__busy(false)');banner(page,text,role);tick(page,4)
def expire(page):jump(page,23*60)
def stalled_ru(page,panel):fail_stream(page,panel);expire(page);paused(page)
def stalled_en(page,panel):fail_stream(page,panel,'Error in the message stream',True);expire(page);paused(page)
def generic_error(page,panel):fail_stream(page,panel,'Network error',True);expire(page);paused(page)
def gateway_timeout(page,panel):fail_stream(page,panel,'Gateway timeout');expire(page);paused(page)
def waiting_forever(page,panel):fail_stream(page,panel,BANNER);expire(page);paused(page)
def gone_without_reply(page,panel):fail_stream(page,panel);clear(page);tick(page,4);expire(page);paused(page)
def gone_with_partial(page,panel):
 begin(page,panel);page.evaluate('window.__finish("Partial")');banner(page,'Ошибка в потоке сообщений');tick(page,4);clear(page);tick(page,4);expire(page);paused(page)
def flickering_kind(page,panel):
 fail_stream(page,panel);jump(page,12*60);clear(page);banner(page,'Network error',True);tick(page,4);jump(page,11*60);paused(page)
def offline_then_online(page,panel):
 fail_stream(page,panel);online(page,False);tick(page,4);jump(page,60*60);no_send(page);online(page,True);tick(page,4);expire(page);paused(page)
def flapping_connection(page,panel):
 fail_stream(page,panel);jump(page,12*60);online(page,False);tick(page,4);jump(page,60*60);no_send(page);online(page,True);tick(page,4);jump(page,11*60);paused(page)
def persistent_offline_is_not_timeout(page,panel):
 fail_stream(page,panel);online(page,False);tick(page,4);jump(page,100*60);no_send(page)
def successful_late_reply(page,panel):
 fail_stream(page,panel);jump(page,8*60);clear(page);page.evaluate('window.__finish("Recovered reply")');tick(page,25);no_send(page,2)
def manual_stop_during_error(page,panel):
 fail_stream(page,panel);panel.locator('#stop').click();clear(page);page.evaluate('window.__finish("Recovered reply")');expire(page);paused(page)
def quota_wins_over_network(page,panel):
 fail_stream(page,panel);page.evaluate('''()=>{let x=document.createElement('div');x.setAttribute('role','alert');x.textContent='Usage limit reached';document.body.append(x)}''');tick(page,3);assert state(page)['state']['phase'] in ('active','waiting') and 'Лимит' in state(page)['state']['reason']
def safety_wins_over_network(page,panel):
 fail_stream(page,panel);page.evaluate('''()=>{let x=document.createElement('div');x.setAttribute('role','alert');x.textContent='Этот контент нельзя показать из соображений безопасности';document.body.append(x)}''');tick(page,3);paused(page,reason='безопасности')
def hidden_error_ignored(page,panel):
 banner(page,'Ошибка в потоке сообщений');page.locator('#network-notice').evaluate('e=>e.hidden=true');begin(page,panel)
def quote_error_ignored(page,panel):
 page.evaluate('document.querySelector("[data-dil-response] p").textContent="Ошибка в потоке сообщений"');begin(page,panel)
def before_click_recovery(page,panel):
 banner(page,'Ошибка в потоке сообщений');start(panel);tick(page,20);no_send(page,0);clear(page);tick(page,25);no_send(page)
def missing_editor_forever(page,panel):
 start(panel);page.evaluate('document.querySelector("[data-type=unified-composer]").remove()');tick(page,20);jump(page,121);paused(page,0)
def dialog_forever(page,panel):
 begin(page,panel);page.evaluate('''()=>{let x=document.createElement('div');x.setAttribute('role','dialog');x.setAttribute('aria-modal','true');x.textContent='Подтвердите действие';document.body.append(x)}''');tick(page,4);jump(page,121);paused(page)
def dialog_recovers(page,panel):
 begin(page,panel);page.evaluate('''()=>{let x=document.createElement('div');x.id='test-dialog';x.setAttribute('role','dialog');x.setAttribute('aria-modal','true');x.textContent='Подтвердите действие';document.body.append(x)}''');tick(page,4);jump(page,60);page.evaluate('document.querySelector("#test-dialog").remove();window.__finish("Recovered")');tick(page,25);no_send(page,2)
cases=[stalled_ru,stalled_en,generic_error,gateway_timeout,waiting_forever,gone_without_reply,gone_with_partial,flickering_kind,offline_then_online,flapping_connection,persistent_offline_is_not_timeout,successful_late_reply,manual_stop_during_error,quota_wins_over_network,safety_wins_over_network,hidden_error_ignored,quote_error_ignored,before_click_recovery,missing_editor_forever,dialog_forever,dialog_recovers]
with sync_playwright() as p:
 browser=p.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox']);passed=0
 for fn in cases:
  page,panel=setup(browser,2)
  try:fn(page,panel);passed+=1;print('PASS: '+fn.__name__,flush=True)
  except Exception as e:print('FAIL: '+fn.__name__+' | '+str(e)[:800],flush=True)
  finally:page.close()
 browser.close();print(f'RESULT {passed}/{len(cases)} PASS',flush=True)
 if passed!=len(cases):raise SystemExit(1)
