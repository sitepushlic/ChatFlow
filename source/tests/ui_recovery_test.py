"""Local Chromium DOM: non-semantic errors, modal guards and UI dashboard."""
from pathlib import Path
fixture=Path(__file__).with_name('mixed_layout_test.py')
exec(compile(fixture.read_text().split('with sync_playwright() as p:')[0],str(fixture),'exec'))
import json, time
from playwright.sync_api import sync_playwright
PREVIEW=Path(__file__).resolve().parents[1]/'previews';PREVIEW.mkdir(exist_ok=True)
def banner(page,text):page.evaluate('v=>{const el=document.createElement("p");el.id="banner";el.textContent=v;document.body.append(el)}',text)
def clear(page):page.evaluate('document.querySelector("#banner")?.remove()')
def phase(page):return state(page)['state']['phase']
def nsend(page):return len(state(page)['sends'])
def begin(page,panel):start(panel);tick(page,25);assert nsend(page)==1 and phase(page)=='waiting',state(page)
def plain_error(page,panel):
 banner(page,'Network error');start(panel);tick(page,25);assert nsend(page)==0 and phase(page)=='active',state(page);clear(page);tick(page,25);assert nsend(page)==1,state(page)
def stream_failure(page,panel):
 begin(page,panel);page.evaluate('window.__finish("Partial")');banner(page,'Error in the message stream');tick(page,90);assert nsend(page)==1 and phase(page)=='waiting',state(page);clear(page);tick(page,30);assert nsend(page)==1,state(page);page.evaluate('document.querySelector("#messages > div:last-child p").textContent="Full recovered reply"');tick(page,25);assert nsend(page)==2,state(page)
def quoted_error(page,panel):
 page.evaluate('document.querySelector("[data-dil-response] p").textContent="Network error"');begin(page,panel)
def modal(page):page.evaluate('document.body.insertAdjacentHTML("beforeend",\'<div id="modal" role="dialog" aria-modal="true">Confirmation required</div>\')')
def dismiss(page):page.evaluate('document.querySelector("#modal").remove()')
def modal_before_send(page,panel):
 modal(page);start(panel);tick(page,40);assert nsend(page)==0 and phase(page)=='active',state(page);dismiss(page);tick(page,30);assert nsend(page)==1,state(page)
def modal_after_reply(page,panel):
 begin(page,panel);page.evaluate('window.__finish("Final response")');modal(page);tick(page,40);assert nsend(page)==1 and phase(page)=='waiting',state(page);dismiss(page);tick(page,30);assert nsend(page)==2,state(page)
def fake_editor_in_reply(page,panel):
 page.evaluate('document.querySelector("[data-dil-response]").insertAdjacentHTML("beforeend",\'<div class="ProseMirror" contenteditable="true" style="min-height:25px">Fake editor</div>\')');begin(page,panel)

def dashboard(browser):
 page=browser.new_page(viewport={'width':430,'height':650},color_scheme='light');page.set_content((EXT/'popup.html').read_text().replace('<script src="popup.js"></script>',''))
 db={
 'chatflow:1':{'phase':'waiting','project':'g-p-demo','round':4,'turns':7,'total':11,'rolls':2,'reason':'Ждём ответ','log':['10:00 Команда подтверждена'],'prompts':{'work':'secret-do-not-export'}},
 'chatflow-watch:1':{'phase':'waiting','status':'ok','lastSeen':int(time.time()*1000)-12000,'reason':'Идёт генерация'},
 'chatflow:2':{'phase':'active','project':'standalone:study','round':8,'total':3,'rolls':0,'reason':'Ожидание сети','log':[]},
 'chatflow-watch:2':{'phase':'active','status':'offline','recoveries':1,'reason':'Нет сети'},
 'chatflow:3':{'phase':'paused','project':'g-p-demo2','round':5,'turns':7,'total':1,'rolls':0,'reason':'Не подтверждена доставка','log':[]}}
 tabs=[{'id':1,'windowId':1,'title':'GeoLog — обработка данных','active':True},{'id':2,'windowId':2,'title':'Обучение — обычный чат','active':False},{'id':3,'windowId':2,'title':'<img src=x onerror=alert(1)>','active':False}]
 page.evaluate('''({db,tabs})=>{window.chrome={storage:{session:{get:async()=>db}},tabs:{query:async()=>tabs,update:async(id,o)=>{window.focusedTab=id}},windows:{update:async()=>{}}};Object.defineProperty(navigator,'clipboard',{value:{writeText:async t=>{window.copied=t}},configurable:true});window.close=()=>{}}''',{'db':db,'tabs':tabs});page.evaluate((EXT/'popup.js').read_text());page.locator('article').first.wait_for(timeout=5000)
 assert page.locator('#active').inner_text()=='2' and page.locator('#total').inner_text()=='3' and page.locator('#issues').inner_text()=='2';assert page.locator('article').count()==3
 assert page.locator('article img').count()==0 and 'Идёт генерация' in page.locator('#sessions').inner_text()
 page.locator('#copy').click();page.wait_for_function('window.copied');d=json.loads(page.evaluate('window.copied'));assert len(d['sessions'])==3 and 'secret-do-not-export' not in page.evaluate('window.copied') and '<img' not in page.evaluate('window.copied')
 page.locator('article').filter(has_text='Обучение — обычный чат').get_by_text('Перейти к чату').click();assert page.evaluate('window.focusedTab')==2
 page.locator('#feedback').evaluate('(e)=>e.textContent=""');page.screenshot(path=str(PREVIEW/'dashboard.png'));page.close()

def panel_preview(browser):
 page,panel=setup(browser,3);start(panel);tick(page,25);page.locator('#chatflow-host').locator('section').screenshot(path=str(PREVIEW/'panel.png'));page.close()

with sync_playwright() as p:
 browser=p.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox']);passed=0
 cases=[plain_error,stream_failure,quoted_error,modal_before_send,modal_after_reply,fake_editor_in_reply]
 for fn in cases:
  page,panel=setup(browser,3)
  try:fn(page,panel);passed+=1;print('PASS: '+fn.__name__,flush=True)
  except Exception as e:print('FAIL: '+fn.__name__+' | '+str(e)[:1200],flush=True)
  finally:page.close()
 try:dashboard(browser);passed+=1;print('PASS: dashboard_multi_tab_and_safe_export',flush=True)
 except Exception as e:print('FAIL: dashboard_multi_tab_and_safe_export | '+str(e)[:1200],flush=True)
 panel_preview(browser);browser.close();print(f'RESULT {passed}/{len(cases)+1} PASS',flush=True)
 if passed!=len(cases)+1:raise SystemExit(1)
