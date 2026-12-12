"""Real extension-only integration; no ChatGPT navigation or live account.
Headless Linux cannot confirm a native Windows toast or audible sound."""
from pathlib import Path
from playwright.sync_api import sync_playwright
import tempfile,sys
EXT=Path(__file__).resolve().parents[1]/'extension'
with sync_playwright() as pw,tempfile.TemporaryDirectory() as tmp:
 ctx=pw.chromium.launch_persistent_context(tmp,executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox',f'--disable-extensions-except={EXT}',f'--load-extension={EXT}'])
 try:
  worker=ctx.service_workers[0] if ctx.service_workers else ctx.wait_for_event('serviceworker',timeout=8000)
  info=worker.evaluate('''async()=>({version:chrome.runtime.getManifest().version,offscreen:!!chrome.offscreen?.createDocument,notification:await chrome.notifications.getPermissionLevel()})''')
  print('REAL MV3 API '+str(info),flush=True)
  result=worker.evaluate('async()=>await playAttentionSound(true)')
  print('OFFSCREEN AUDIO API RESULT '+str(result),flush=True)
  assert info['version']=='0.6.28' and result=='audio-started',result
  print('PASS: Chrome offscreen audio started; audible output and native Windows toast not observed',flush=True)
 except Exception as e:
  print('INTEGRATION_NOT_CONFIRMED '+str(e)[:800],flush=True);sys.exit(1)
 finally:ctx.close()
