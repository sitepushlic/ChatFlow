"""Chromium fixtures: previously confirmed request remounts while history changes."""
from pathlib import Path
fixture=Path(__file__).with_name('network_recovery_test.py')
exec(compile(fixture.read_text().split('cases=[offline_before')[0],str(fixture),'exec'))
import sys
if len(sys.argv)>1: CONTENT=Path(sys.argv[1]).read_text()
def replace_user(page):
 page.evaluate('''()=>{const m=document.querySelector('#messages');const u=m.lastElementChild.previousElementSibling;u.replaceWith(u.cloneNode(true));m.firstElementChild.remove();m.firstElementChild.remove()}''')
def anchored(page,panel):
 begin(page,panel);page.evaluate('window.__finish("New completed answer\\nCONTINUE")');replace_user(page);tick(page,25);no_send(page,2)
def observed(page,panel):
 begin(page,panel);page.evaluate('window.__finish("New completed answer\\nCONTINUE")');tick(page,1);page.evaluate('''()=>{const m=document.querySelector('#messages');m.lastElementChild.previousElementSibling.replaceWith(m.lastElementChild.previousElementSibling.cloneNode(true));while(m.children.length>2)m.firstChild.remove()}''');tick(page,25);no_send(page,2)
def foreign(page,panel):
 begin(page,panel);page.evaluate('window.__finish("Completed\\nCONTINUE")');replace_user(page);page.evaluate('document.querySelectorAll("[data-search-result-target] div[dir=auto]").item(document.querySelectorAll("[data-search-result-target] div[dir=auto]").length-1).textContent="Different request"');tick(page,25);t=state(page);assert len(t['sends'])==1 and t['state']['phase']=='paused',t

def no_anchor(page,panel):
 begin(page,panel);page.evaluate('window.__finish("Unverified reply")');page.evaluate('''()=>{const m=document.querySelector('#messages');m.lastElementChild.previousElementSibling.replaceWith(m.lastElementChild.previousElementSibling.cloneNode(true));while(m.children.length>2)m.firstChild.remove()}''');tick(page,25);no_send(page)
def blocked(page,panel):
 begin(page,panel);page.evaluate('window.__finish("BLOCKED")');replace_user(page);tick(page,25);t=state(page);assert len(t['sends'])==1 and t['state']['phase']=='paused',t

def reconnect(page,panel):
 begin(page,panel);banner(page);tick(page,4);clear(page);page.evaluate('window.__finish("Recovered\\nCONTINUE")');replace_user(page);tick(page,25);no_send(page,2)

def hydrated(page,panel):
 begin(page,panel);page.evaluate('window.__finish("Completed after history hydration\\nCONTINUE")');page.evaluate('''()=>{const m=document.querySelector('#messages');const first=[...m.children].slice(0,2).map(n=>n.cloneNode(true));m.prepend(...first);const u=m.lastElementChild.previousElementSibling;u.replaceWith(u.cloneNode(true))}''');tick(page,25);no_send(page,2)
def manual_stop(page,panel):
 begin(page,panel);page.evaluate('window.__finish("Completed\\nCONTINUE")');replace_user(page);panel.locator('#stop').click();tick(page,25);t=state(page);assert len(t['sends'])==1 and t['state']['phase']=='paused',t

def need_user(page,panel):
 begin(page,panel);page.evaluate('window.__finish("NEED_USER")');replace_user(page);tick(page,25);t=state(page);assert len(t['sends'])==1 and t['state']['phase']=='paused',t

def previous_reply_not_new(page,panel):
 begin(page,panel);page.evaluate('''()=>{const m=document.querySelector('#messages');const old=m.lastElementChild.previousElementSibling.cloneNode(true);m.append(old);window.__busy(false)}''');replace_user(page);tick(page,25);no_send(page)
cases=[anchored,observed,foreign,no_anchor,blocked,reconnect,hydrated,manual_stop,need_user,previous_reply_not_new]
with sync_playwright() as p:
 browser=p.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox']);passed=0
 for fn in cases:
  page,panel=setup(browser,3)
  try:fn(page,panel);passed+=1;print('PASS: '+fn.__name__,flush=True)
  except Exception as e:print('FAIL: '+fn.__name__+' | '+str(e)[:600],flush=True)
  finally:page.close()
 browser.close();print(f'RESULT {passed}/{len(cases)} PASS',flush=True)
 if passed!=len(cases):raise SystemExit(1)
