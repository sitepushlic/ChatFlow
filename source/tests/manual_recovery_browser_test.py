from pathlib import Path
fixture=Path(__file__).with_name('resilience_v040_test.py')
exec(compile(fixture.read_text().split('\nwith sync_playwright() as p:')[0],str(fixture),'exec'))
base={'owner':1,'phase':'paused','armed':True,'project':'g-p-fixture','chat':'old','turns':30,'total':0,'round':3,'rolls':0,'log':[],'reason':'Предыдущая отправка не подтверждена','uncertain':{'route':OLD,'users':2,'assist':2,'text':'Request 2','answerId':'reply-2','userId':''}}
with sync_playwright() as p:
 browser=p.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox']);passed=0
 page,panel=setup_new(browser,initialState=base);tick(page,3)
 assert panel.locator('#confirmManual').is_visible();start(panel);tick(page,10);assert nsend(page)==0 and phase(page)=='paused'
 panel.locator('#confirmManual').click();tick(page,35);assert nsend(page)==1 and phase(page)=='waiting' and not state(page)['state'].get('uncertain'),state(page)
 assert panel.locator('#roll').input_value()=='30';page.close();print('PASS: uncertain send, manual confirmation resumes without resetting preferences',flush=True);passed+=1
 page,panel=setup_new(browser,initialState=base,mode='busy');tick(page,3);panel.locator('#confirmManual').click();tick(page,10);assert nsend(page)==0 and phase(page)=='waiting';finish(page,'CONTINUE');tick(page,35);assert nsend(page)==1 and phase(page)=='waiting';page.close();print('PASS: manual confirm during generation attaches, then sends once after completion',flush=True);passed+=1
 page,panel=setup_new(browser,initialState=base,initialDraft='Unrelated user draft');tick(page,3);panel.locator('#confirmManual').click();tick(page,10);assert nsend(page)==0 and phase(page)=='paused';assert page.locator('#prompt-textarea').inner_text()=='Unrelated user draft';page.close();print('PASS: manual confirmation protects unrelated draft',flush=True);passed+=1
 page,panel=setup_new(browser,initialState=base);tick(page,3);page.evaluate("document.querySelector('[data-dil-response]:last-of-type')");page.evaluate("[...document.querySelectorAll('[data-dil-response]')].at(-1).querySelector('p').textContent='Статус: BLOCKED. Нужна проверка.'");panel.locator('#confirmManual').click();tick(page,20);assert nsend(page)==0 and phase(page)=='paused';page.close();print('PASS: manual confirmation cannot override BLOCKED',flush=True);passed+=1
 page,panel=setup_new(browser);tick(page,3);panel.locator('#settings > summary').click();panel.locator('summary').filter(has_text='Команды и восстановление').click();panel.locator('#workPreset').press('g');tick(page,3);assert panel.locator('#workPrompt').input_value()=='Продолжи по актуальному NEXT. Максимум за проход, без микроэтапов.';panel.locator('#resumePreset').press('g');tick(page,3);assert 'HANDOFF' in panel.locator('#resumePrompt').input_value();assert not nsend(page);page.close();print('PASS: project command presets fill fields without sending',flush=True);passed+=1
 browser.close();print(f'{passed}/5 PASS')
