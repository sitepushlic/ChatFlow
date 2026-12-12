"""Check real rendered headers in Chromium; local fixtures, not a live account."""
from pathlib import Path
fixture=Path(__file__).with_name('mixed_layout_test.py')
exec(compile(fixture.read_text().split('with sync_playwright() as p:')[0],str(fixture),'exec'))
# Measure effective foreground/background contrast for each visible label.
contrast='''el=>{const rgb=v=>v.match(/[\\d.]+/g).slice(0,3).map(Number);const lum=v=>rgb(v).map(x=>{x/=255;return x<=.04045?x/12.92:((x+.055)/1.055)**2.4}).reduce((a,v,i)=>a+v*[.2126,.7152,.0722][i],0);const c=getComputedStyle(el);let node=el,bg;while(node){const v=getComputedStyle(node).backgroundColor;if(v!=="rgba(0, 0, 0, 0)"&&v!=="transparent"){bg=v;break}node=node.parentElement||node.getRootNode()?.host}const a=lum(c.color),b=lum(bg||"rgb(255,255,255)");return {ratio:(Math.max(a,b)+.05)/(Math.min(a,b)+.05),font:parseFloat(c.fontSize)}}'''
def check(page, selectors, title):
 for selector in selectors:
  el=page.locator(selector).first
  assert el.is_visible(),(title,selector)
  r=el.evaluate(contrast);assert r['ratio']>=4.5 and r['font']>=12,(title,selector,r)
  box=el.bounding_box();assert box['x']>=-1 and box['x']+box['width']<=page.viewport_size['width']+1,(title,selector,box)
 print('PASS',title,flush=True)
with sync_playwright() as p:
 browser=p.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox'])
 for theme in ['light','dark']:
  page=browser.new_page(viewport={'width':1000,'height':800},color_scheme=theme);page.set_content(HTML);page.evaluate(CORE);page.evaluate(INJECT,{'source':CONTENT,'prior':3,'mode':'normal'});page.locator('#chatflow-host #start').wait_for()
  check(page,['#chatflow-host .brand','#chatflow-host .version','#dashboardOpen','#min','#state'],'panel '+theme)
  page.locator('#chatflow-host section').screenshot(path=str(EXT.parent/'previews'/f'panel_0.6.10_{theme}.png'))
  page.set_viewport_size({'width':320,'height':500});check(page,['#chatflow-host .brand','#chatflow-host .version','#dashboardOpen','#min'],'panel narrow '+theme);page.close()
  page=browser.new_page(viewport={'width':360,'height':700},color_scheme=theme);page.set_content((EXT/'popup.html').read_text().replace('<script src="popup.js"></script>',''));check(page,['h1','header small','.version','#activationStatus','#toggleExtension','#showPanel'],'popup '+theme);page.screenshot(path=str(EXT.parent/'previews'/f'popup_0.6.10_{theme}.png'));page.close()
  page=browser.new_page(viewport={'width':320,'height':700},color_scheme=theme);page.set_content((EXT/'studio.html').read_text().replace('<link rel="stylesheet" href="studio.css">','<style>'+(EXT/'studio.css').read_text()+'</style>').replace('<script src="studio-core.js"></script><script src="studio.js"></script>',''));check(page,['header .brand','header small','#sync-state','#refresh','#export','header .button'],'studio narrow '+theme);assert page.evaluate('document.documentElement.scrollWidth <= innerWidth');page.close()
 browser.close()
