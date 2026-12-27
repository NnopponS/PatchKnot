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
        assert page.evaluate('window.copied') == run('check', '--brief').stdout.strip()
        page.click('#openBrief')
        assert page.inner_text('#briefText') == page.evaluate('window.copied')
        page.click('#fullMode')
        assert 'ALLOWED' in page.inner_text('#briefText').upper()
        page.click('#copyPreview')
        assert 'ui.ts' in page.evaluate('window.copied')
        page.click('#stats .stop')
        assert page.locator('.entry').count() == 1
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
  allowed:files.filter(f=>f.allowed).map(f=>f.path),changed:files.map(f=>f.path),blocked:[unusual],pass:false}))
"""
        path.write_bytes(subprocess.check_output(['node','--input-type=module','-e',script]))
        page.goto(path.resolve().as_uri())
        assert page.locator('.entry').count() == 60
        page.click('#openBrief')
        assert len(page.inner_text('#briefText').encode()) <= 768
        assert page.locator('#briefText b').count() == 0
        assert '1201 changed' in page.inner_text('#briefText')
        page.keyboard.press('Escape')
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



def repository_demo(browser, width):
    page = browser.new_page(viewport={'width': width, 'height': 820},
                            color_scheme='dark' if width >= 1000 else 'light',
                            reduced_motion='reduce' if width == 320 else 'no-preference')
    page.set_default_timeout(5000)
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.goto(Path('examples/Repository.html').resolve().as_uri())
    expect(page.locator('#repoName')).to_have_text('Checkout')
    assert 'Blocked' in page.inner_text('#tags')
    assert page.locator('#lines .pulse').count() == (4 if width <= 600 else 6)
    assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
    page.click('#indirect')
    assert page.locator('#impactList button').count() == 2
    page.click('#direct')
    assert page.locator('#impactList button').count() == 3
    page.click('#impactAll')
    assert page.locator('#impactList button').count() == 5
    if width <= 600:
        page.get_by_role('button', name='Next imports', exact=True).click()
        assert 'store.ts' in page.inner_text('#outgoing')
        page.get_by_role('button', name='Previous imports', exact=True).click()
    page.locator('#outgoing .tile').first.click()
    assert 'currency.ts' in page.inner_text('#focusPath')
    assert 'checkout.ts:1' in page.inner_text('#scanNote')
    assert page.is_visible('#trailBar')
    page.click('#openBrief')
    assert 'Focus "src/lib/currency.ts"' in page.inner_text('#briefText')
    assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
    page.keyboard.press('Escape')
    page.click('#journey button')
    assert page.is_hidden('#trailBar')
    assert 'Impact · 5' in page.inner_text('#impactTitle')
    if width == 1300:
        page.click('#playTrace')
        expect(page.locator('#playTrace')).to_have_text('Trace', timeout=6500)
        assert 'orders.tsx' in page.inner_text('#focusPath')
        page.click('#prevFile')
        page.click('#prevFile')
    page.click('#include')
    assert 'Blocked' in page.inner_text('#tags')
    page.click('#scopeEdit')
    assert page.locator('#draftPaths button').count() == 3
    page.click('#resetScope')
    assert page.locator('#draftPaths button').count() == 2
    page.keyboard.press('Escape')
    page.click('#showReview')
    assert 'checkout.ts' in page.inner_text('#filename')
    assert page.inner_text('#pill') == 'Blocked'
    page.locator('.entry').last.click()
    page.click('#showMap')
    assert 'tax.ts' in page.inner_text('#focusPath')
    page.keyboard.press('/')
    page.fill('#find', 'buybutton')
    page.keyboard.press('Enter')
    assert 'BuyButton.tsx' in page.inner_text('#focusPath')
    page.click('#changeInfo')
    assert page.locator('#hits button').count() == 2
    page.keyboard.press('Escape')
    page.click('#scan')
    assert 'Local links' in page.inner_text('#coverage')
    page.keyboard.press('Escape')
    if width == 320:
        assert page.evaluate('document.getAnimations().length===0')
    assert not errors, errors
    page.close()
    print('Map',width,'PASS')


def feature_demo(browser, width):
    page=browser.new_page(viewport={'width':width,'height':850},offline=True,
        color_scheme='light' if width<800 else 'dark', reduced_motion='reduce' if width==320 else 'no-preference')
    page.set_default_timeout(6800)
    errors=[]
    requests=[]
    page.on('pageerror', lambda e:errors.append(str(e)))
    page.on('request',lambda r:requests.append(r.url.split(':')[0]))
    page.goto(Path('examples/Repository.html').resolve().as_uri()+'#features')
    page.evaluate("Object.defineProperty(navigator,'clipboard',{value:{writeText:async t=>window.copied=t}})")
    assert page.is_visible('#featurePane')
    assert page.locator('.callStep').count()==6
    assert 'Buy now' in page.inner_text('#stepName')
    assert 'checkout.test.ts' in page.inner_text('#testList')
    assert page.locator('#branchWires g').count()==5
    assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
    if width==1300:
        page.click('#playFlow')
        expect(page.locator('#stepName')).to_have_text('handleBuy')
        page.keyboard.press('Escape')
        assert page.inner_text('#playFlow')=='Follow'
    page.locator('.callStep').nth(2).click()
    assert 'Blocked' in page.inner_text('#stepBadges')
    assert 'handleBuy' in page.inner_text('#stepEvidence')
    page.click('#copyLocation')
    assert page.evaluate('window.copied')=='src/checkout/checkout.ts:5'
    page.click('#stepDraft')
    assert 'Blocked' in page.inner_text('#stepBadges')
    page.click('#scopeEdit')
    assert page.locator('#draftPaths button').count()==3
    page.click('#resetScope')
    page.keyboard.press('Escape')
    page.click('#stepMap')
    assert 'checkout.ts' in page.inner_text('#focusPath')
    page.click('#showFeatures')
    page.click('#openBrief')
    body=page.inner_text('#briefText')
    assert 'Buy now' in body and 'handleBuy' in body and 'checkout.test.ts' in body
    assert len(body.encode()) < 768
    page.keyboard.press('Escape')
    if width<=720:
        page.click('#featurePicker')
    page.click('#issueFilter')
    assert page.locator('.featureResult').count()==2
    page.locator('.featureResult').filter(has_text='runStep').click()
    assert 'Same name after stub' in page.inner_text('#stepEvidence')
    assert 'Save cart' in page.inner_text('#nameReview')
    assert 'Stub at the task base' in page.inner_text('#nameReview')
    if width<=720:
        page.click('#featurePicker')
    page.locator('.featureResult').filter(has_text='applyCouponV2').click()
    assert 'applyCouponV2' in page.inner_text('#stepName')
    assert 'Similar function names' in page.inner_text('#stepEvidence')
    assert page.locator('#nameReview .definition').count()==2
    assert 'Apply coupon' in page.inner_text('#nameReview')
    assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
    page.click('#reviewName')
    review=page.evaluate('window.copied')
    assert len(review.encode()) < 768 and 'Compare "applyCoupon"' in review and 'Caller "Apply coupon"' in review
    page.locator('#nameReview .callerLine').first.click()
    assert page.inner_text('#stepName')=='Apply coupon'
    assert page.locator('.callStep').count()==2
    page.keyboard.press('/')
    page.fill('#featureQuery','does not match')
    assert page.locator('.featureResult').count()==0
    page.fill('#featureQuery','calculate tax')
    page.keyboard.press('ArrowDown')
    page.keyboard.press('Enter')
    assert page.inner_text('#stepName')=='calculateTax'
    page.click('#testList .relation')
    assert 'checkout.test.ts' in page.inner_text('#focusPath')
    if width==320:
        assert page.evaluate('document.getAnimations().length===0')
    assert not errors,errors
    assert set(requests)=={'file'}
    page.close()
    print('Features',width,'PASS')


def working_map(browser):
    import tempfile
    from urllib.parse import urlparse, unquote
    with tempfile.TemporaryDirectory() as temp:
        cwd = Path(temp) / 'real repo'
        cwd.mkdir()
        def git(*args):
            return subprocess.check_output(['git', *args], cwd=cwd, text=True).strip()
        def run(status, *args):
            r = subprocess.run(['node', Path('cli.mjs').resolve(), *args], cwd=cwd,
                               capture_output=True, text=True)
            assert r.returncode == status, (r.stderr, r.stdout)
            return r.stdout
        git('init', '-q')
        (cwd / 'root.ts').write_text("import './ui';import './bad'")
        (cwd / 'ui.tsx').write_text("import './root'; const token='private-marker'")
        (cwd / 'bad.js').write_text("const =")
        git('add', '.')
        git('-c', 'user.name=Demo', '-c', 'user.email=demo@example.org', 'commit', '-qm', 'start')
        head = git('rev-parse','HEAD')
        page = browser.new_page(viewport={'width': 390, 'height': 844})
        page.set_default_timeout(6000)
        errors = []
        page.on('pageerror', lambda error: errors.append(str(error)))
        pages = []
        def open_map(status, *args):
            url = run(status, *args, '--no-open').strip().splitlines()[-1]
            pages.append(Path(unquote(urlparse(url).path)))
            page.goto(url)
            assert 'private-marker' not in page.content()
        open_map(0, 'map')
        assert 'No scope' in page.inner_text('#changeInfo')
        assert page.is_hidden('#showReview')
        page.click('#openBrief')
        assert page.inner_text('#briefText') == run(0,'map','--brief').strip()
        assert not page.is_visible('#fullMode')
        page.keyboard.press('Escape')
        assert '1 circular group' in page.inner_text('#cycles')
        page.click('#cycles')
        assert page.locator('#hits button').count() == 2
        page.fill('#find','ui.tsx')
        page.keyboard.press('Enter')
        assert not page.is_visible('#finder')
        assert 'ui.tsx' in page.inner_text('#focusPath')
        page.click('#include')
        page.click('#scopeEdit')
        draft = cwd.parent / 'saved.json'
        with page.expect_download() as dl:
            page.click('#downloadScope')
        dl.value.save_as(draft)
        assert json.loads(draft.read_text()) == dict(version=1,base=head,allowed=['ui.tsx'])
        assert git('status','--porcelain') == ''
        run(0, 'init','--from',draft)
        (cwd / 'ui.tsx').write_text('export default 5')
        (cwd / 'root.ts').write_text("import './ui'")
        open_map(1, 'review','--map')
        assert 'Blocked' in page.inner_text('#tags')
        assert 'root.ts' in page.inner_text('#focusPath')
        with page.expect_download() as dl:
            page.click('#save')
        assert json.loads(dl.value.path().read_text()) == json.loads(run(1,'map','--json'))
        page.click('#scan')
        page.click('#showSkipped')
        assert 'bad.js' in page.inner_text('#hits')
        page.locator('#hits button').first.click()
        assert 'parser' in page.inner_text('#scanNote')
        (cwd / 'ui.tsx').write_text('''import { submit } from './root'
const extra = 'private-marker'
const Child = () => <button onClick={submit} aria-label={"save <b>now</b>"} />''')
        (cwd / 'root.ts').write_text('export function submit() {return 42}')
        open_map(1,'map','--features')
        assert page.is_visible('#featurePane')
        assert page.inner_text('#stepName')=='save <b>now</b>'
        assert page.locator('#stepName b').count()==0
        assert page.locator('.callStep').count()==2
        page.click('#openBrief')
        assert page.inner_text('#briefText')==run(0,'find','save <b>now</b>').strip()
        page.keyboard.press('Escape')
        assert not errors, errors
        page.close()
        for path in pages:
            path.unlink()
            path.parent.rmdir()
        print('Real scope export, init and blocked review PASS')


with sync_playwright() as playwright:
    browser = playwright.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH'))
    for size in [(1920, 1080), (1366, 768), (1024, 768), (390, 844), (320, 680), (940, 790), (768, 1024)]:
        exercise(browser, *size)
    actual_report(browser)
    large_report(browser)
    for width in [1300, 768, 390, 320]:
        repository_demo(browser, width)
        feature_demo(browser, width)
    working_map(browser)
    browser.close()
