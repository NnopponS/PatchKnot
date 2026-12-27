"""Optional smoke test. Run from the root with Python Playwright and Chromium."""
import json
import os
import subprocess
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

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
    page.keyboard.press('/')
    assert page.evaluate("document.activeElement.id==='query'")
    page.fill('#query', 'Lobby')
    assert page.locator('.entry').count() == 2
    page.fill('#query', 'missing')
    assert page.locator('.entry').count() == 0
    page.click('.empty button')
    assert page.locator('.entry').count() == 3
    page.locator('.entry').first.focus()
    page.keyboard.press('ArrowDown')
    assert page.inner_text('#filename') == 'src/Lobby.tsx'
    page.keyboard.press('ArrowUp')
    assert page.inner_text('#filename') == 'src/roomStore.ts'
    page.click('#theme')
    assert page.evaluate("document.documentElement.dataset.theme==='dark'")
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
        page.evaluate("Object.defineProperty(navigator,'clipboard',{value:{writeText:async t=>window.copied=t}})")
        page.click('#handoff')
        assert 'Blocked "unexpected.ts"' in page.evaluate('window.copied')
        page.click('#copyPath')
        assert page.evaluate('window.copied') == 'unexpected.ts'
        with page.expect_download() as dl:
            page.click('#save')
        assert json.loads(dl.value.path().read_text()) == json.loads(run('check', '--json').stdout)
        page.close()
        path = Path(unquote(urlparse(url).path))
        path.unlink()
        path.parent.rmdir()


def large_report(browser):
    from tempfile import TemporaryDirectory
    with TemporaryDirectory() as temp:
        page = browser.new_page(viewport={'width': 320, 'height': 680})
        path = Path(temp) / 'many.html'
        script = """
import {reportPage} from './src/report.mjs'
const files=Array.from({length:1200},(_,i)=>({
  path:'nested/subfolder/'+i+'.ts',layers:['staged','unstaged'],allowed:true
}))
const unusual='dir/'+'long'.repeat(50)+'</script><b>example</b>.ts'
files.push({path:unusual,allowed:false,layers:['untracked']})
console.log(await reportPage({base:'a'.repeat(40),head:'b'.repeat(40),files,
  allowed:files.filter(f=>f.allowed).map(f=>f.path),pass:false}))
"""
        path.write_bytes(subprocess.check_output(['node','--input-type=module','-e',script]))
        page.goto(path.resolve().as_uri())
        assert page.locator('.entry').count() == 60
        assert page.locator('#filename b').count() == 0
        assert '</script>' in page.inner_text('#filename')
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
        page.click('#more')
        assert page.locator('.entry').count() == 120
        page.fill('#query','1199.ts')
        assert page.locator('.entry').count() == 1
        assert page.inner_text('#filename') == 'nested/subfolder/1199.ts'
        page.click('#allowTitle')
        page.wait_for_selector('#allowed li')
        assert page.locator('#allowed li').count() == 1200
        page.close()


def exercise(browser, width, height):
    page = browser.new_page(viewport={'width': width, 'height': height}, color_scheme='light',
                            reduced_motion='reduce' if width == 320 else 'no-preference')
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.set_default_timeout(7000)
    tour(page)
    page.goto(Path('examples/Export.html').resolve().as_uri())
    page.wait_for_selector('#menu', timeout=3000)
    assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
    assert '0/6' in page.inner_text('#status')
    assert 'Make it easy' not in page.inner_text('#preview')
    page.click('#expand')
    assert page.is_visible('#focus')
    page.click('#in')
    assert page.inner_text('#fit')=='125%'
    page.click('#fit')
    assert page.inner_text('#fit')=='100%'
    page.click('#trace')
    assert page.inner_text('#trace')=='Stop'
    page.click('#trace')
    page.keyboard.press('Escape')
    page.wait_for_selector('.maincol #map')
    page.click('#samples button:first-child')
    assert page.inner_text('#reading') == '23.8 °C'
    page.click('#theme')
    if width == 1366:
        page.click('#trace')
        expect(page.locator('#trace')).to_have_text('Trace', timeout=12000)
        assert page.inner_text('#node') == 'Download'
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
    assert 'Make it easy' not in page.inner_text('#preview')
    assert page.inner_text('#reading') == '24.1 °C'
    page.click('#theme')
    upload(page, proposal)
    expect(page.locator('#source')).to_have_text('Local JSON')
    assert '6/6' in page.inner_text('#status')
    page.click('#bad')
    assert '0/6' in page.inner_text('#status')
    page.click('#custom')
    assert '6/6' in page.inner_text('#status')
    page.click('#reset')
    assert page.is_hidden('#custom')
    invalid = json.loads(proposal)
    invalid['proposal'].update(label='<b>private</b>',style='text')
    upload(page, json.dumps(invalid).encode())
    expect(page.locator('#diff')).to_contain_text('<b>private</b>')
    assert 'private' not in page.inner_text('#preview')
    assert page.get_attribute('#download','aria-label') == 'Export CSV'
    assert page.locator('#diff b').count() == 0
    assert page.is_disabled('#download') and page.locator('#download b').count() == 0
    upload(page, b'{}')
    page.wait_for_selector('#message', state='visible')
    if width==320:
        assert page.evaluate('document.getAnimations().length===0')
    assert not errors, errors
    print(width, 'PASS')
    page.close()


with sync_playwright() as playwright:
    browser = playwright.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH'))
    for size in [(1920, 1080), (1366, 768), (1024, 768), (390, 844), (320, 680), (940, 790), (768, 1024)]:
        exercise(browser, *size)
    actual_report(browser)
    large_report(browser)
    browser.close()
