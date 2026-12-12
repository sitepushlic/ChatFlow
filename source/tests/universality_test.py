"""20 adversarial browser scenarios. Actual Chromium DOM; synthetic ChatGPT routes and server.
Run baseline with CHATFLOW_EXT=/path/to/old/extension; no account or external network.
"""
import os
from pathlib import Path
# Reuse the previous fixture without running its test cases.
fixture=Path(__file__).with_name('mixed_layout_test.py')
exec(compile(fixture.read_text().split('with sync_playwright() as p:')[0],str(fixture),'exec'))
EXT=Path(os.environ.get('CHATFLOW_EXT',str(Path(__file__).resolve().parents[1]/'extension')))
CORE=(EXT/'core.js').read_text(); CONTENT=(EXT/'content.js').read_text()
results=[]
def case(name,fn):
 page,panel=setup(browser,2);page.set_default_timeout(3000)
 try:
  fn(page,panel);results.append((name,True));print('PASS: '+name,flush=True)
 except Exception as e:
  results.append((name,False));print('FAIL: '+name+' | '+str(e)[:350],flush=True)
 finally:page.close()
def run(page,panel,n=24):start(panel);tick(page,n);return state(page)
def edit(page,js):page.evaluate(js);tick(page,2)
def expected_send(page,panel,txt=WORK):
 t=run(page,panel);assert len(t['sends'])==1 and t['sends'][0]['text']==txt,t

def custom(panel,work,resume):
 panel.locator('#settings > summary').click();panel.get_by_text('Команды и восстановление',exact=True).click();panel.locator('#workPrompt').fill(work,timeout=1000);panel.locator('#workPrompt').press('Tab');panel.locator('#resumePrompt').fill(resume,timeout=1000);panel.locator('#resumePrompt').press('Tab')
def task(page,panel,w,r):
 custom(panel,w,r);expected_send(page,panel,w)
def new_task(page,panel):
 custom(panel,'Продолжи исследование','Прочитай предыдущий чат и продолжи исследование');panel.locator('#roll').fill('2');panel.locator('#roll').press('Tab');t=run(page,panel);assert t['navigation'] and not t['sends'],t;page.evaluate('window.__next()');tick(page,24);t=state(page);assert len(t['sends'])==1 and t['sends'][0]['text']=='Прочитай предыдущий чат и продолжи исследование',t

def answer_alert(page,panel,txt):
 edit(page,"()=>{let a=document.querySelector('[data-dil-response]');let n=document.createElement('div');n.setAttribute('role','alert');n.textContent="+repr(txt)+";a.append(n)}");expected_send(page,panel)
def user_alert(page,panel):
 edit(page,"()=>{let a=document.querySelector('[data-search-result-target]');let n=document.createElement('span');n.setAttribute('role','alert');n.textContent='Usage limit reached';a.append(n)}");expected_send(page,panel)
def real_quota(page,panel):
 edit(page,"()=>{let n=document.createElement('div');n.setAttribute('role','alert');n.textContent='Usage limit reached';document.body.append(n)}");t=run(page,panel);assert not t['sends'] and t['state']['phase']=='paused',t

def image_answer(page,panel):
 edit(page,"()=>{window.__user('Create image');let a=document.createElement('div');a.setAttribute('data-dil-response','');a.dataset.dilMessageId='media-final';document.querySelector('#messages').append(a);a.innerHTML='<img src=\"data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 width=%221%22 height=%221%22/%3E\" alt=\"Generated image\">'}");assert count(panel)=='3 / 7',count(panel);expected_send(page,panel)
def empty_answer(page,panel):
 edit(page,"()=>{window.__user('Request without reply');let a=document.createElement('div');a.setAttribute('data-dil-response','');a.dataset.dilMessageId='empty-final';document.querySelector('#messages').append(a)}");t=run(page,panel);assert not t['sends'] and count(panel)=='2 / 7',t

def hidden_branch(page,panel):
 edit(page,"()=>{window.__user('Hidden user').style.display='none';let a=window.__native('Hidden answer');a.style.display='none'}");assert count(panel)=='2 / 7',count(panel);expected_send(page,panel)
def recount_branch(page,panel):
 edit(page,"()=>{document.querySelector('#messages').firstChild.remove();document.querySelector('#messages').firstChild.remove()}");assert count(panel)=='2 / 7';panel.locator('#settings > summary').click();panel.get_by_text('Диагностика и сброс',exact=True).click();panel.locator('#recount').click(timeout=1000);tick(page,2);assert count(panel)=='1 / 7',count(panel)
def offscreen(page,panel):
 edit(page,"()=>{document.querySelector('#messages').firstChild.style.contentVisibility='hidden'}");assert count(panel)=='2 / 7';expected_send(page,panel)
def duplicate_role(page,panel):
 edit(page,"()=>{let u=document.querySelector('#messages').firstChild;u.dataset.messageAuthorRole='user';u.dataset.messageId='same-user';let a=document.querySelector('#messages').children[1];a.dataset.messageAuthorRole='assistant';a.dataset.messageId='same-reply';document.querySelector('#messages').append(u.cloneNode(true),a.cloneNode(true))}");assert count(panel)=='2 / 7',count(panel)
def draft_custom(page,panel):
 custom(panel,'Продолжи статью','Прочитай предыдущий чат');page.evaluate("document.querySelector('#prompt-textarea').textContent='Мой личный черновик'");t=run(page,panel);assert not t['sends'] and t['state']['phase']=='paused' and page.locator('#prompt-textarea').text_content()=='Мой личный черновик',t

def custom_default(page,panel):
 custom(panel,'','');expected_send(page,panel)
def custom_untrusted(page,panel):
 panel.locator('#settings > summary').click();panel.get_by_text('Команды и восстановление',exact=True).click();page.evaluate("()=>{let e=document.querySelector('#chatflow-host').shadowRoot.querySelector('#workPrompt');if(e){e.value='Injected';e.dispatchEvent(new Event('change',{bubbles:true}))}}")
 expected_send(page,panel)
def custom_reset(page,panel):
 custom(panel,'Продолжи план курса','Продолжи курс в новом чате');panel.get_by_text('Диагностика и сброс',exact=True).click();panel.locator('#reset').click();tick(page,2);expected_send(page,panel,'Продолжи план курса')
def custom_while_running(page,panel):
 custom(panel,'Продолжи аудит','Возобнови аудит');expected_send(page,panel,'Продолжи аудит');assert panel.locator('#workPrompt').is_disabled() and panel.locator('#resumePrompt').is_disabled()
def foreign_route(page,panel):
 # Ordinary chat has a separate scope and no automatic project rollover.
 page.evaluate("window.__test.path='/c/non-project'");t=run(page,panel);assert len(t['sends'])==1 and not t['navigation'] and t['state']['phase']=='waiting',t
with sync_playwright() as p:
 browser=p.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox'])
 for name,fn in [
 ('01 research custom prompt',lambda p,q:task(p,q,'Продолжи проверку источников','Прочитай предыдущий чат и продолжи проверку')),
 ('02 content creator custom prompt',lambda p,q:task(p,q,'Продолжи подготовку сценария','Прочитай предыдущий чат и продолжи сценарий')),
 ('03 learning custom prompt',lambda p,q:task(p,q,'Дай следующий урок','Прочитай предыдущий чат и продолжи курс')),
 ('04 research transfer uses custom first message',new_task),
 ('05 defaults unchanged after clearing custom settings',custom_default),
 ('06 custom prompt with user draft protected',draft_custom),
 ('07 reset preserves deliberate project configuration',custom_reset),
 ('08 active command configuration locked',custom_while_running),
 ('09 synthetic DOM event cannot alter command',custom_untrusted),
 ('10 quoted quota alert in security research reply',lambda p,q:answer_alert(p,q,'Usage limit reached')),
 ('11 quoted context alert in support reply',lambda p,q:answer_alert(p,q,'maximum conversation length')),
 ('12 quota words in user message not system alert',user_alert),
 ('13 real model quota still blocks',real_quota),
 ('14 image-only assistant reply counts',image_answer),
 ('15 empty streaming placeholder never sends',empty_answer),
 ('16 CSS-hidden alternate branch excluded',hidden_branch),
 ('17 explicit recount after edited branch',recount_branch),
 ('18 content-visibility hidden history still counted',offscreen),
 ('19 duplicate native ID not extra turn',duplicate_role),
 ('20 ordinary non-project chat isolated',foreign_route),
 ]:case(name,fn)
 browser.close()
 print(f'RESULT {sum(ok for _,ok in results)}/{len(results)} PASS',flush=True)
 if not all(ok for _,ok in results):raise SystemExit(1)
