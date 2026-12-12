"""Actual popup DOM with synthetic extension storage; native OS toasts are not simulated here."""
from pathlib import Path
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[1]/'extension'
html=(root/'popup.html').read_text().replace('<script src="popup.js"></script>','')
with sync_playwright() as pw:
 browser=pw.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox'])
 page=browser.new_page(viewport={'width':430,'height':750},color_scheme='light');page.set_content(html)
 page.evaluate('''()=>{const tabs=[1,2,3,4].map(id=>({id,windowId:1,title:['GeoLog','AI Development Studio','Axel-Filter','ChatFlow'][id-1],active:id===1}));const db={'chatflow:1':{phase:'waiting',armed:true,round:14,turns:30,project:'g-p-a'},'chatflow:2':{phase:'paused',armed:true,reason:'BLOCKED — требуется независимая проверка',project:'g-p-b'},'chatflow:3':{phase:'done',armed:true,reason:'DONE — работа завершена',project:'g-p-c'},'chatflow:4':{phase:'paused',armed:false,reason:'Остановлено пользователем',project:'g-p-d'},'chatflow-watch:1':{phase:'waiting',status:'ok',lastSeen:Date.now()},'chatflow-attention':{'2':{code:'paused:BLOCKED'},'3':{code:'done'}}};window.chrome={runtime:{getURL:p=>'chrome-extension://fixture/'+p},storage:{session:{get:async()=>db}},tabs:{query:async()=>tabs,update:async(id,o)=>window.selected=id},windows:{update:async()=>{}}};window.close=()=>{}}''')
 page.evaluate((root/'popup.js').read_text());page.locator('article').first.wait_for();assert page.locator('#active').inner_text()=='1' and page.locator('#total').inner_text()=='4' and page.locator('#issues').inner_text()=='2'
 assert page.locator('article').first.get_attribute('data-tab')=='2' and page.locator('article').nth(1).get_attribute('data-tab')=='3'
 page.locator('article').first.get_by_text('Перейти к чату').click();assert page.evaluate('window.selected')==2
 print('PASS: four-tab overview, stopped and completed first, click correct chat')
 page.screenshot(path=str(root.parent/'previews'/'attention_0.6.13.png'));browser.close()
