"""Synthetic project UI served locally by Playwright routing; no real account contacted."""
from pathlib import Path
from playwright.sync_api import sync_playwright
import tempfile, json, shutil
EXT=Path(__file__).resolve().parents[1]/'extension'
ROOT='http://localhost:8765/g/g-p-test'
HANDOFF='Goal: maintain the project. Completed: checked sample. Next: finish the final independent verification. Constraints: no secrets.'
HTML='''<!doctype html><meta charset=utf-8><main><div id="messages"></div><form><textarea id="prompt-textarea"></textarea><button type="button" data-testid="send-button">Send</button></form></main><script>
const m=document.querySelector('#messages'), e=document.querySelector('textarea'), b=document.querySelector('button');
function msg(role,text){const d=document.createElement('div');d.dataset.messageAuthorRole=role;d.textContent=text;d.style.whiteSpace='pre-wrap';m.append(d);}
const root='/g/g-p-test';if(location.pathname.endsWith('/c/old')){msg('user','Prior request');msg('assistant','Prior answer\\nCONTINUE');}
b.onclick=()=>{const t=e.value;if(!t)return;e.value='';msg('user',t);b.dataset.testid='stop-button';b.textContent='Stop';
if(location.pathname===root||location.pathname===root+'/project')history.pushState({},'',root+'/c/new');
setTimeout(()=>{let a=t==='Прочитай последний чат,Продолжай разработку без микроэтапов'?'Final result\\nDONE':'Working result\\nCONTINUE';msg('assistant',a);b.dataset.testid='send-button';b.textContent='Send';},150);};
</script>'''.replace('__PAYLOAD__',json.dumps(HANDOFF))
with sync_playwright() as p, tempfile.TemporaryDirectory() as tmp:
    ext=Path(tmp)/'test-extension';shutil.copytree(EXT,ext)
    for name in ['manifest.json','core.js','background.js']:
        f=ext/name;f.write_text(f.read_text().replace('https://chatgpt.com','http://localhost' if name=='manifest.json' else 'http://localhost:8765'))
    ctx=p.chromium.launch_persistent_context(str(Path(tmp)/'profile'),executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox',f'--disable-extensions-except={ext}',f'--load-extension={ext}'])
    ctx.route('http://localhost:8765/**',lambda r:r.fulfill(status=200,content_type='text/html',body=HTML))
    page=ctx.pages[0];page.goto(ROOT+'/c/old');panel=page.locator('#chatflow-host')
    panel.locator('#start').wait_for(timeout=10000)
    page.evaluate("document.body.insertAdjacentHTML('beforeend', '<div role=alert>maximum conversation length</div>')");panel.locator('#start').click()
    page.wait_for_url(ROOT+'/c/new',timeout=40000)
    page.wait_for_function("document.querySelector('#chatflow-host')?.shadowRoot?.querySelector('#state')?.textContent.includes('команд 1')",timeout=20000)
    panel.locator('#stop').click()
    assert page.locator('[data-message-author-role=user]').count()==1
    assert page.locator('[data-message-author-role=user]').inner_text()=='Прочитай последний чат,Продолжай разработку без микроэтапов'
    assert 'команд 1' in panel.locator('#state').inner_text()
    print('PASS: context limit → project root → new chat → manual stop; exact new prompt',flush=True)
    page.goto(ROOT+'/c/old');panel.locator('#start').wait_for()
    page.evaluate("document.body.insertAdjacentHTML('beforeend', '<div role=alert>Usage limit reached</div>')")
    panel.locator('#start').click()
    page.wait_for_function("document.querySelector('#chatflow-host')?.shadowRoot?.querySelector('#state')?.textContent.includes('Пауза')",timeout=10000)
    assert page.locator('[data-message-author-role=user]').count()==1
    print('PASS: quota alert prevents submission',flush=True)
    ctx.close()
