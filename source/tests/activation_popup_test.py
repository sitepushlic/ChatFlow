from pathlib import Path
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[1]/'extension'
html=(root/'popup.html').read_text().replace('<script src="popup.js"></script>','')
with sync_playwright() as pw:
 browser=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'],headless=True)
 page=browser.new_page(viewport={'width':400,'height':650});page.set_content(html)
 page.evaluate('''()=>{window.calls=[];let availability={enabled:true,rev:0};const tab={id:1,title:'ChatGPT',active:true,windowId:1,url:'https://chatgpt.com/c/demo'};window.chrome={runtime:{getURL:p=>'chrome-extension://fixture/'+p,sendMessage:async m=>{calls.push(m);if(m.type==='availability-get')return {ok:true,value:availability};if(m.type==='availability-set'){availability={enabled:m.enabled,rev:availability.rev+1};return {ok:true,value:availability}}if(m.type==='panel-show')return {ok:true}}},tabs:{query:async()=>[tab],update:async()=>{}},windows:{update:async()=>{}},storage:{session:{get:async()=>({})}}};window.close=()=>{};}''')
 page.evaluate((root/'popup.js').read_text());page.get_by_role('button',name='Выключить ChatFlow').wait_for();assert page.locator('#showPanel').is_enabled();page.get_by_role('button',name='Выключить ChatFlow').click();page.get_by_role('button',name='Включить ChatFlow',exact=True).wait_for();assert page.locator('#showPanel').is_disabled();print('PASS: popup deactivation disables show button',flush=True)
 page.get_by_role('button',name='Включить ChatFlow',exact=True).click();page.get_by_role('button',name='Выключить ChatFlow').wait_for();assert page.locator('#showPanel').is_enabled();page.get_by_role('button',name='Показать панель').click();assert page.evaluate("calls.some(m=>m.type==='panel-show'&&m.tabId===1)");print('PASS: activate and reveal current ChatGPT tab',flush=True)
 page.screenshot(path=str(root.parent/'previews'/'activation_0.6.8.png'));browser.close()
