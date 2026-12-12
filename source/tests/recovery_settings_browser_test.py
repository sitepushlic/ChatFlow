"""Local Chromium: editable recovery UI and configurable same-project transfer."""
from pathlib import Path
fixture=Path(__file__).with_name('mixed_layout_test.py')
exec(compile(fixture.read_text().split('with sync_playwright() as p:')[0],str(fixture),'exec'))

def advance(page,n):
    page.evaluate('''async n=>{for(let i=0;i<n;i++){window.__test.now+=60000;await window.__test.tick();await Promise.resolve()}}''',n)
def settings(panel):
    panel.locator('#settings > summary').click();panel.locator('summary').filter(has_text='Команды и восстановление').click()
def setmin(panel,field,value):
    panel.locator(field).fill(str(value));panel.locator(field).press('Tab');panel.locator('#recoveryStatus').filter(has_text='Настройки сохранены').wait_for()
def toggle(panel,field):
    panel.locator(field).click();panel.locator('#recoveryStatus').filter(has_text='Настройки сохранены').wait_for()
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox']);passed=0
    page,panel=setup(browser,1);settings(panel)
    assert panel.locator('#busyRecovery').is_checked() and panel.locator('#stallTransfer').is_checked()
    assert panel.locator('#refreshMinutes').input_value()=='10' and panel.locator('#transferMinutes').input_value()=='30'
    page.emulate_media(color_scheme='light');panel.locator('#recoverySettings').screenshot(path=str(EXT.parent/'previews'/'recovery_0.6.2.png'))
    setmin(panel,'#refreshMinutes',4);setmin(panel,'#transferMinutes',5);toggle(panel,'#busyRecovery');tick(page,2)
    assert state(page)['state']['recoveryPolicy']=={'refresh':False,'refreshMinutes':4,'transfer':True,'transferMinutes':5},state(page)
    assert panel.locator('#refreshMinutes').is_disabled() and panel.locator('#transferMinutes').is_enabled()
    print('PASS: independent switches and numeric fields save actual policy',flush=True);passed+=1
    start(panel);tick(page,25);assert panel.locator('#transferMinutes').is_disabled();advance(page,4);assert not state(page)['navigation'];advance(page,2);assert state(page)['navigation'];print('PASS: selected five-minute timer transfers, not fixed 30',flush=True);passed+=1;page.close()
    page,panel=setup(browser,1);settings(panel);toggle(panel,'#stallTransfer');toggle(panel,'#busyRecovery');start(panel);tick(page,25);advance(page,40);assert not state(page)['navigation'];print('PASS: disabled transfer never opens new chat at 30 minutes',flush=True);passed+=1;page.close()
    page,panel=setup(browser,1);settings(panel);setmin(panel,'#transferMinutes',8);start(panel);tick(page,25);advance(page,6);page.evaluate('window.__native("changed", "pair")');advance(page,6);assert not state(page)['navigation'];advance(page,3);assert state(page)['navigation'];print('PASS: progress resets custom timer',flush=True);passed+=1;page.close()
    page,panel=setup(browser,1);settings(panel);setmin(panel,'#transferMinutes',3);panel.locator('summary').filter(has_text='Диагностика и сброс').click();panel.locator('#reset').click();tick(page,2);assert state(page)['state']['recoveryPolicy']['transferMinutes']==3;print('PASS: reset preserves chosen settings',flush=True);passed+=1;page.close()
    browser.close();print(f'RESULT {passed}/5 PASS')
