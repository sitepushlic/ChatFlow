"""Try the real MV3 extension with a synthetic page, all page requests intercepted.
Never signs in or contacts ChatGPT. Report environment restrictions separately.
"""
from pathlib import Path
from playwright.sync_api import sync_playwright
import tempfile,sys
EXT=Path(__file__).resolve().parents[1]/'extension'
URL='https://chatgpt.com/g/g-p-fixture/c/old'
HTML='''<!doctype html><meta charset=utf-8><main><div data-message-author-role="user" data-message-id="u1">Prior request</div><div data-message-author-role="assistant" data-message-id="a1">CONTINUE</div><form><textarea id="prompt-textarea"></textarea><button type="button" data-testid="send-button">Send</button></form></main>'''
with sync_playwright() as pw,tempfile.TemporaryDirectory() as tmp:
    ctx=pw.chromium.launch_persistent_context(tmp,executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox',f'--disable-extensions-except={EXT}',f'--load-extension={EXT}'])
    ctx.route('**/*',lambda route:route.fulfill(status=200,content_type='text/html',body=HTML) if route.request.url==URL else route.abort())
    page=ctx.pages[0]
    try:page.goto(URL,timeout=12000)
    except Exception as e:
        print('NAVIGATION_BLOCKED_OR_FAILED: '+str(e)[:800]);ctx.close();sys.exit(2)
    try:
        q=page.locator('#chatflow-host');q.locator('#start').wait_for(timeout=10000)
        q.locator('#start').click();page.wait_for_timeout(2000);q.locator('#stop').click();page.wait_for_timeout(1000)
        workers=ctx.service_workers
        assert workers,'MV3 service worker missing'
        d=workers[0].evaluate('async()=> (await chrome.storage.local.get("chatflow-diagnostics-v1"))["chatflow-diagnostics-v1"]')
        assert d and any(x['code']=='manual-stop' for x in d),d
        print('PASS: real MV3 loaded, real Chrome local storage captured a manual stop')
    except Exception as e:
        print('INTEGRATION_NOT_CONFIRMED: '+str(e)[:800]);ctx.close();sys.exit(1)
    ctx.close()
