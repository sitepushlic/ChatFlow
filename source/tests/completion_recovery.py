"""F34. The actual content script in local Chromium with simulated DOM and clock."""
from pathlib import Path
import os

fixture = Path(__file__).with_name('extended_failure_audit.py')
exec(compile(fixture.read_text().split('cases=[stalled_ru')[0], str(fixture), 'exec'))


def checkpoint(page):
    current = state(page)
    run = current['state']
    assert len(current['sends']) == 1 and not current['navigation'], current
    assert run['armed'] and run['phase'] == 'waiting' and run.get('pending', {}).get('confirmed'), run
    return run['pending']


def unstable(page, panel):
    begin(page, panel)
    first = checkpoint(page)
    page.evaluate('window.__finish("Partial reply")')
    for index in range(8):
        page.evaluate('index => document.querySelector("#messages > div:last-child p").textContent = "Reply " + index', index)
        jump(page, 30)
    assert checkpoint(page)['text'] == first['text']


def next_command(page):
    tick(page, 25)
    current = state(page)
    assert [send['text'] for send in current['sends']] == [WORK, WORK], current
    assert current['state']['round'] == 3 and not current['navigation'], current


def unstable_then_stable(page, panel):
    unstable(page, panel)
    next_command(page)


def editor_late(page, panel):
    begin(page, panel)
    page.evaluate('window.__finish("Completed"); window.__savedEditor = document.querySelector("[data-type=unified-composer]"); window.__savedEditor.remove()')
    tick(page, 3)
    jump(page, 45)
    jump(page, 45)
    jump(page, 45)
    tick(page, 2)
    checkpoint(page)
    page.evaluate('document.body.append(window.__savedEditor)')
    next_command(page)


def no_automatic_send_after_stop(page, panel):
    unstable(page, panel)
    panel.locator('#stop').click()
    tick(page, 25)
    paused(page)
    assert not state(page)['state']['armed']


def no_automatic_send_after_quota(page, panel):
    unstable(page, panel)
    banner(page, 'Usage limit reached', True)
    tick(page, 25)
    paused(page, reason='Лимит')


def terminal_after_hold(page, panel):
    unstable(page, panel)
    page.evaluate('document.querySelector("#messages > div:last-child p").textContent = "NEED_USER"')
    tick(page, 25)
    paused(page)
    assert state(page)['state']['terminalStop']['status'] == 'NEED_USER'


cases = [unstable_then_stable, editor_late, no_automatic_send_after_stop, no_automatic_send_after_quota, terminal_after_hold]
with sync_playwright() as playwright:
    browser = playwright.chromium.launch(executable_path=os.environ.get('CHATFLOW_CHROMIUM', '/usr/bin/chromium'), args=['--no-sandbox'])
    failed = []
    for case in cases:
        page, panel = setup(browser, 2)
        try:
            case(page, panel)
            print(f'PASS {case.__name__}', flush=True)
        except Exception as error:
            failed.append(case.__name__)
            print(f'FAIL {case.__name__}: {error}', flush=True)
        finally:
            page.close()
    browser.close()
    print(f'RESULT {len(cases) - len(failed)}/{len(cases)} PASS', flush=True)
    if failed:
        raise SystemExit(1)
