"""Actual browser download of a diagnostic JSON, from popup with mocked Chrome storage."""
from pathlib import Path
from playwright.sync_api import sync_playwright
import json
root=Path(__file__).resolve().parents[1]/'extension'
html=(root/'popup.html').read_text().replace('<script src="popup.js"></script>','')
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'],headless=True)
    page=browser.new_page(viewport={'width':360,'height':750},accept_downloads=True)
    page.set_content(html)
    page.evaluate('''() => {window.chrome={runtime:{getManifest:()=>({version:'0.6.25'})},storage:{session:{get:async()=>({})},local:{get:async()=>({'chatflow-diagnostics-v1':[{at:123,tab:1,code:'route-stop',detail:'route-unrecognized'},{at:456,tab:2,code:'report-click'}]})}},tabs:{query:async()=>[]}};}''')
    page.evaluate((root/'popup.js').read_text())
    with page.expect_download() as info:
        page.locator('#downloadDiagnostics').click()
    download=info.value
    assert download.suggested_filename.startswith('ChatFlow-logs-') and download.suggested_filename.endswith('.json')
    data=json.loads(Path(download.path()).read_text())
    assert data['version']=='0.6.25' and len(data['events'])==2 and data['events'][0]['detail']=='route-unrecognized'
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
    print('PASS: Chrome download of JSON, exact events, version, filename and narrow popup')
    browser.close()
