"""Real Firefox 3.2 source UI/background/storage test. Run preview.cjs first."""
import json, pathlib, time, zipfile
from selenium import webdriver
from selenium.webdriver.common.by import By
from selenium.webdriver.support.ui import WebDriverWait, Select
from selenium.webdriver.firefox.service import Service

root = pathlib.Path(__file__).resolve().parent.parent
version = json.loads((root / 'src' / 'manifest.json').read_text(encoding='utf8'))['version']
out = root / 'output' / 'playwright'
out.mkdir(parents=True, exist_ok=True)
package = out / 'source-api-test.xpi'
with zipfile.ZipFile(package, 'w', zipfile.ZIP_DEFLATED) as z:
    for f in (root / 'src').rglob('*'):
        if f.is_file(): z.write(f, f.relative_to(root / 'src').as_posix())
options = webdriver.FirefoxOptions()
options.add_argument('-headless')
options.binary_location = 'C:/Program Files/Mozilla Firefox/firefox.exe'
d = webdriver.Firefox(options=options, service=Service(service_args=['--allow-system-access']))
d.set_script_timeout(60)
wait = WebDriverWait(d, 25)
checks = []
def el(id): return d.find_element(By.ID, id)
def js(script, *args): return d.execute_script(script, *args)
def call(kind, **kwargs):
    result = js('return browser.runtime.sendMessage(arguments[0])', dict(type=kind, **kwargs))
    assert result['ok'], result
    return result['data']
try:
    addon = d.install_addon(str(package), temporary=True)
    d.set_window_size(430, 900)
    d.get('http://127.0.0.1:8769/fixture.html')
    original = d.current_window_handle
    d.set_context('chrome')
    d.find_element(By.ID, 'unified-extensions-button').click()
    wait.until(lambda _: d.find_elements(By.CSS_SELECTOR, '[data-extensionid]'))
    next(e for e in d.find_elements(By.CSS_SELECTOR, '[data-extensionid]') if e.get_attribute('data-extensionid') == addon).find_element(By.CSS_SELECTOR, '.unified-extensions-item-action-button').click()
    d.set_context('content')
    wait.until(lambda _: len(d.window_handles) > 1)
    d.switch_to.window(next(h for h in d.window_handles if h != original))
    wait.until(lambda _: el('capture').is_displayed())
    base = d.current_url.split('/library.html')[0]
    el('capture-close').click()
    el('add-toggle').click()
    el('source-open').click()
    old_count = len(d.find_elements(By.CSS_SELECTOR, '#source-select option'))
    el('source-file').send_keys(str(root / 'tests' / 'fixtures' / 'legado-source.json'))
    wait.until(lambda _: len(d.find_elements(By.CSS_SELECTOR, '#source-select option')) == old_count + 1)
    Select(el('source-select')).select_by_visible_text('Legado 接口测试')
    el('source-keyword').send_keys('来信 &中文')
    d.find_element(By.CSS_SELECTOR, '#source-search button').click()
    d.set_context('chrome')
    wait.until(lambda _: any(e.is_displayed() for e in d.find_elements(By.CSS_SELECTOR, '.popup-notification-primary-button')))
    next(e for e in d.find_elements(By.CSS_SELECTOR, '.popup-notification-primary-button') if e.is_displayed()).click()
    d.set_context('content')
    wait.until(lambda _: len(d.find_elements(By.CSS_SELECTOR, '.source-result')) == 1)
    assert '山间来信' in el('source-results').text
    assert len(js('return ReaderStore.all()')) == 0
    checks.append('JSON import merges existing sources; real permission, POST encoding and custom header work')
    el('source-more').click()
    wait.until(lambda _: len(d.find_elements(By.CSS_SELECTOR, '.source-result')) == 2)
    el('source-more').click()
    wait.until(lambda _: not el('source-more').is_displayed())
    assert len(d.find_elements(By.CSS_SELECTOR, '.source-result')) == 2
    checks.append('search pages append deduplicated results and stop at an empty page')
    d.find_elements(By.CSS_SELECTOR, '.source-result button')[0].click()
    wait.until(lambda _: el('detail').is_displayed())
    assert len(d.find_elements(By.CSS_SELECTOR, '#detail-chapters button')) == 2
    assert len(js('return ReaderStore.all()')) == 0
    d.save_screenshot(str(out / f'source-api-{version}-detail.png'))
    checks.append('XPath catalog combines two pages; detail preview does not create a shelf book')
    el('detail-add').click()
    wait.until(lambda _: el('detail-add').text == '已加入书架')
    books = js('return ReaderStore.all()')
    assert len(books) == 1 and not books[0]['cachedUrls']
    assert books[0]['tocUrl'].endswith('/legado/toc?page=1')
    book = books[0]
    checks.append('explicit add stores source and catalog request metadata without downloading chapters')
    article = call('load', url=book['firstUrl'], bookId=book['id'])
    assert article['pagesVisited'] == 2
    assert '同章分页合并成功' in article['content'] and '测试净化标记' not in article['content']
    assert article['next']['url'].endswith('/legado/ch2')
    assert len(js('return ReaderStore.get(arguments[0])', book['id'])['cachedUrls']) == 1
    checks.append('real background requests merge same-chapter pages and cache only the opened chapter')
    source = json.loads((root / 'tests' / 'fixtures' / 'legado-source.json').read_text(encoding='utf8'))
    gbk = dict(source, charset='gbk', ruleContent={'content': '#content@text'})
    decoded = call('sourceChapter', source=gbk, url='http://127.0.0.1:8769/legado/gbk', book={})
    assert decoded['content'] == '<p>中文</p>'
    checks.append('declared GBK response decoding works in the installed extension')
    refreshed = call('sourceToc', source=source, book=book)
    assert len(refreshed) == 2
    checks.append('source-aware catalog refresh replays rules and headers')
    js("return browser.storage.local.set({preferences:{mode:'scroll',autoNext:true}})")
    d.get(base + '/reader.html?book=' + book['id'])
    wait.until(lambda _: len(d.find_elements(By.CSS_SELECTOR, '.chapter')) == 1)
    assert '同章分页合并成功' in el('article').text
    js('scrollTo(0,document.documentElement.scrollHeight)')
    wait.until(lambda _: len(d.find_elements(By.CSS_SELECTOR, '.chapter')) == 2)
    assert '第二章自动接续成功' in el('article').text
    assert len(js('return ReaderStore.get(arguments[0])', book['id'])['cachedUrls']) == 2
    d.save_screenshot(str(out / f'source-api-{version}-reader.png'))
    checks.append('original reader auto-loads the next chapter and stores both chapter caches')
    report = {'version': version, 'browser': d.capabilities['browserVersion'], 'result': 'passed', 'checks': checks}
    (out / f'source-api-validation-{version}.json').write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding='utf8')
    print(json.dumps(report, ensure_ascii=True))
except Exception:
    d.set_context('content')
    print('URL', d.current_url)
    print(ascii(d.find_element(By.TAG_NAME, 'body').text[:3000]))
    d.save_screenshot(str(out / f'source-api-{version}-failure.png'))
    raise
finally:
    d.quit()
