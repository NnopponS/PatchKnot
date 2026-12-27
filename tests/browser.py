"""Optional smoke test. Run from the root with Python Playwright and Chromium."""
import json
import os
import subprocess
from pathlib import Path
from playwright.sync_api import sync_playwright

expected = b'time,value\r\n10:01,23.8\r\n10:02,24.2\r\n10:03,24.1\r\n'
proposal = subprocess.check_output(['node', 'cli.mjs', 'fixed'])


def upload(page, body):
    page.set_input_files('#picker', {
        'name': 'review.json', 'mimeType': 'application/json', 'buffer': body
    })


def tour(page):
    page.goto(Path('PatchKnot.html').resolve().as_uri())
    assert 'Scope saved' == page.inner_text('#headline')
    page.click('#next')
    assert page.inner_text('#pill') == 'Blocked'
    page.get_by_role('button', name='Blocked', exact=True).click()
    assert page.locator('.entry').count() == 1
    assert 'roomStore' in page.inner_text('#filename')
    page.get_by_role('button', name='Allowed', exact=True).click()
    page.locator('.entry').last.click()
    assert 'lobby.test.ts' in page.inner_text('#filename')
    page.click('#next')
    assert 'Passed' == page.inner_text('#pill')
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
    page.click('#next')
    assert page.is_disabled('#prev')


def actual_report(browser):
    import tempfile
    from urllib.parse import urlparse, unquote
    with tempfile.TemporaryDirectory() as temp:
        cwd = Path(temp)
        def git(*args):
            subprocess.run(['git', *args], cwd=cwd, check=True)
        def run(*args):
            return subprocess.run(['node', Path('cli.mjs').resolve(), *args], cwd=cwd,
                                  capture_output=True, text=True)
        git('init', '-q')
        git('-c', 'user.name=Demo', '-c', 'user.email=demo@example.org',
            'commit', '-qm', 'start', '--allow-empty')
        assert run('init', 'ui.ts').returncode == 0
        (cwd / 'ui.ts').write_text('abc')
        (cwd / 'unexpected.ts').write_text('def')
        result = run('review', '--no-open')
        assert result.returncode == 1
        url = result.stdout.strip().splitlines()[-1]
        page = browser.new_page(viewport={'width': 390, 'height': 844})
        page.goto(url)
        assert page.inner_text('#filename') == 'unexpected.ts'
        assert not page.is_visible('#tour')
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
        with page.expect_download() as dl:
            page.click('#save')
        assert json.loads(dl.value.path().read_text()) == json.loads(run('check', '--json').stdout)
        page.close()
        path = Path(unquote(urlparse(url).path))
        path.unlink()
        path.parent.rmdir()


def exercise(browser, width, height):
    page = browser.new_page(viewport={'width': width, 'height': height})
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.set_default_timeout(3500)
    tour(page)
    page.goto(Path('examples/Export.html').resolve().as_uri())
    page.wait_for_selector('#menu', timeout=3000)
    assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
    assert '0/6' in page.inner_text('#status')
    page.click('#gate3')
    assert 'CSV encoder' == page.inner_text('#node')
    page.click('#good')
    assert '6/6' in page.inner_text('#status')
    page.click('#lock')
    assert page.is_disabled('#download') and '5/6' in page.inner_text('#status')
    page.click('#lock')
    with page.expect_download(timeout=3000) as dl:
        page.click('#download')
    assert dl.value.path().read_bytes() == expected
    page.click('#reset')
    assert '0/6' in page.inner_text('#status')
    upload(page, proposal)
    page.wait_for_function("document.querySelector('#source').innerText==='Local JSON'")
    assert '6/6' in page.inner_text('#status')
    invalid = json.loads(proposal)
    invalid['proposal'].update(label='<b>private</b>',style='text')
    upload(page, json.dumps(invalid).encode())
    page.wait_for_function("document.querySelector('#download').textContent==='<b>private</b>'")
    assert page.is_disabled('#download') and page.locator('#download b').count() == 0
    upload(page, b'{}')
    page.wait_for_selector('#message', state='visible')
    assert not errors, errors
    print(width, 'PASS')
    page.close()


with sync_playwright() as playwright:
    browser = playwright.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH'))
    for size in [(1366, 900), (390, 844), (320, 680), (940, 790), (768, 1024)]:
        exercise(browser, *size)
    actual_report(browser)
    browser.close()
