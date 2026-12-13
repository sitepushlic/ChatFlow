"""Reconstructed DOM in Chromium. No authenticated ChatGPT surface."""
from pathlib import Path
import sys
fixture=Path(__file__).with_name('context_card_0633.py')
exec(compile(fixture.read_text().split('cases=[(k,True)')[0],str(fixture),'exec'))

DOM = """([kind,ru])=>{
 const messages=document.querySelector('#messages');
 const box=document.createElement('section');
 const text=document.createElement('p');
 const action=document.createElement('button');
 text.textContent=ru;
 action.textContent='Начать новый чат';
 box.append(text,action);
 if (kind==='old-plain' || kind==='old-alert') messages.prepend(box);
 else messages.append(box);
 if (kind==='old-alert') box.setAttribute('role','alert');
 if (kind==='opacity-parent') box.style.opacity='0';
 if (kind==='opacity-text') text.style.opacity='0';
 if (kind==='duplicate-action') box.append(action.cloneNode(true));
 if (kind==='quoted-card' || kind==='quoted-network') {
   const quote=document.createElement('blockquote'); box.replaceWith(quote); quote.append(box);
 }
 if (kind==='help-fragment') text.textContent='Вы достигли максимальной длины этого обсуждения. Пример ошибки в справке.';
 if (kind==='alert-aria-hidden' || kind==='alert-inert') {
   box.replaceChildren(text); box.setAttribute('role','alert'); text.textContent='Usage limit reached';
   box.setAttribute(kind==='alert-inert'?'inert':'aria-hidden','true');
 }
 if (kind==='quoted-network' || kind==='sidebar-network') {
   box.replaceChildren(text); text.textContent='Connection interrupted';
   if(kind==='sidebar-network'){
     const side=document.createElement('aside');box.replaceWith(side);side.append(box);
   }
 }
 if (kind==='english') {
   text.textContent="You've reached the maximum length for this conversation, but you can keep talking by starting a new chat.";
   action.textContent='Start a new chat';
 }
 if(kind==='ambiguous-with-quota' || kind==='ambiguous-with-safety'){
   box.setAttribute('role','alert');box.append(action.cloneNode(true));
   const other=document.createElement('p');
   other.textContent=kind==='ambiguous-with-quota'?'Usage limit reached':'This content cannot be shown for safety reasons';
   box.append(other);
 }
 if(kind==='native-short-alert'){
   box.replaceChildren(text);box.setAttribute('role','alert');text.textContent='Chat is too long.';
 }
}"""
CASES = (
 ('english', True), ('native-short-alert', True), ('old-plain', False),
 ('old-alert', False), ('opacity-parent', False), ('opacity-text', False),
 ('quoted-card', False), ('duplicate-action', False), ('help-fragment', False),
 ('alert-aria-hidden', False), ('alert-inert', False), ('quoted-network', False),
 ('sidebar-network', False), ('ambiguous-with-quota', False),
 ('ambiguous-with-safety', False),
)
with sync_playwright() as pw:
 browser=pw.chromium.launch(executable_path=os.environ.get('CHATFLOW_CHROMIUM','/usr/bin/chromium'),headless=True,args=['--no-sandbox'])
 passed=0
 for kind,transfer in CASES:
  page=None
  try:
   page,_=waiting(browser)
   page.evaluate(DOM,[kind,TEXT])
   tick(page,8)
   result=state(page)
   assert (result['navigation']==ROOT)==transfer,(result['navigation'],result['state']['reason'])
   assert len(result['sends'])==1,result['sends']
   if kind.startswith('ambiguous-with-'):
    assert result['state']['phase']=='paused',result['state']['reason']
   elif not transfer:
    assert result['state']['phase']=='waiting',result['state']['reason']
    assert not result['state'].get('network'),result['state']['reason']
   passed+=1
   print('PASS '+kind,flush=True)
  except Exception as error:
   print('FAIL '+kind+' '+repr(error),flush=True)
  finally:
   if page: page.close()
 browser.close()
 print(f'RESULT {passed}/{len(CASES)}')
 sys.exit(0 if passed==len(CASES) else 1)
