"""Render actual dashboard UI using synthetic Chrome storage and tab state."""
from pathlib import Path
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[1]/'extension'
html=(root/'popup.html').read_text().replace('<script src="popup.js"></script>','')
with sync_playwright() as pw:
 browser=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'],headless=True)
 page=browser.new_page(viewport={'width':1180,'height':760},color_scheme='light')
 page.set_content(html)
 page.evaluate('''() => {window.actions=[];const tabs=[{id:1,title:'GeoLog — привязка Memory',active:true,windowId:1},{id:2,title:'Kingdom Chess — визуал',active:false,windowId:1},{id:3,title:'Startup Lab — исследование',active:false,windowId:1}];const db={'chatflow:1':{phase:'waiting',project:'g-p-test',round:4,turns:7,total:6,rolls:1,reason:'ChatGPT готовит ответ',log:['Цикл запущен']},'chatflow:2':{phase:'paused',project:'g-p-test2',round:3,turns:7,total:2,rolls:0,reason:'Требуется проверка результата'},'chatflow:3':{phase:'idle',project:'standalone:demo',round:2,reason:''},'chatflow-watch:1':{phase:'waiting',status:'ok',lastSeen:Date.now(),recoveries:0}};window.chrome={runtime:{getURL:p=>'chrome-extension://fixture/'+p},storage:{session:{get:async()=>db}},tabs:{query:async()=>tabs,update:async(id,o)=>actions.push(['update',id,o]),create:async(o)=>actions.push(['create',o])},windows:{update:async(id,o)=>actions.push(['focus',id,o])}};}''')
 page.evaluate('source=>{const location={search:"?view=dashboard"};eval(source)}',(root/'popup.js').read_text());page.locator('article').first.wait_for();assert page.locator('body').evaluate('(e)=>e.classList.contains("dashboard")');assert page.locator('#active').text_content()=='1' and page.locator('#total').text_content()=='3' and page.locator('#issues').text_content()=='1'
 page.screenshot(path=str(root.parent/'previews'/'dashboard_0.6.0.png'));print('PASS: full-page overview with accurate synthetic counts')
 page.get_by_role('button',name='Перейти к чату').first.click();assert page.evaluate('actions[1][1]')==2 and not page.is_closed();print('PASS: attention first: opens paused chat without closing dashboard')
 page.get_by_role('button',name='Проекты и задачи').click();assert page.evaluate('actions[2][1].url')=='chrome-extension://fixture/studio.html';print('PASS: explicit projects link opens Studio')
 page.set_viewport_size({'width':360,'height':700});assert page.evaluate('document.documentElement.scrollWidth <= innerWidth');print('PASS: narrow full-page overview has no horizontal overflow')
 browser.close()
