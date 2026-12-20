"""Real Firefox reader regression: per-book styles, bookmarks, large catalogue.
Start node scripts/preview.cjs first. Uses an isolated temporary Firefox profile.
"""
import json, pathlib, time, zipfile
from urllib.parse import quote
from selenium import webdriver
from selenium.webdriver.common.by import By
from selenium.webdriver.support.ui import WebDriverWait
from selenium.webdriver.firefox.service import Service
from selenium.common.exceptions import StaleElementReferenceException

root = pathlib.Path(__file__).resolve().parent.parent
out = root / 'output' / 'playwright'
out.mkdir(parents=True, exist_ok=True)
package = out / 'reading-upgrade-test.xpi'
with zipfile.ZipFile(package, 'w', zipfile.ZIP_DEFLATED) as z:
    for f in (root / 'src').rglob('*'):
        if f.is_file(): z.write(f, f.relative_to(root / 'src').as_posix())
options = webdriver.FirefoxOptions()
options.add_argument('-headless')
options.binary_location = 'C:/Program Files/Mozilla Firefox/firefox.exe'
d = webdriver.Firefox(options=options, service=Service(service_args=['--allow-system-access']))
d.set_script_timeout(30)
wait = WebDriverWait(d, 20, ignored_exceptions=(StaleElementReferenceException,))
checks = []

def el(id): return d.find_element(By.ID, id)
def js(script, *args): return d.execute_script(script, *args)
def click(id): el(id).click()
def menu(show=True):
    if js('return document.body.dataset.menu === "true"') != show:
        js("document.querySelector('#top').dispatchEvent(new MouseEvent('click',{bubbles:true,clientX:innerWidth/2,clientY:innerHeight/2}))")
        time.sleep(.25)
def close(id): d.find_element(By.CSS_SELECTOR, f'#{id} [data-close]').click()
def load(book, chapter=None):
    d.get(base + '/reader.html?book=' + book['id'] + ('&chapter=' + quote(chapter, safe='') if chapter else ''))
    wait.until(lambda _: d.find_elements(By.CSS_SELECTOR, '#article p'))
    time.sleep(.25)
def book_state(book): return js('return ReaderStore.get(arguments[0])', book['id'])
def toc():
    menu(); click('toc-button')
    wait.until(lambda _: el('toc').is_displayed() and d.find_elements(By.CSS_SELECTOR, '#toc-list button'))
def shot(name): d.save_screenshot(str(out / name))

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
    d.set_context('chrome')
    d.execute_script("gBrowser.selectedBrowser.style.setProperty('max-width','390px','important');gBrowser.selectedBrowser.style.setProperty('min-width','390px','important')")
    d.set_context('content')
    click('capture-close'); click('add-toggle')
    # Actual file picker and import pipeline, rather than seeded mock storage.
    first, second = out / 'reading-long.txt', out / 'reading-other.txt'
    first.write_text('\n'.join('第%d章 山间来信\n'%i + '\n'.join('第%d封信第%d段，山风穿过松林，将远方的消息送到窗前。我们沿着石径走向清晨。'%(i,j) for j in range(30)) for i in range(1,1001)), encoding='utf8')
    second.write_text('第一章 湖边\n' + '湖面倒映清晨的天空，旅行者在树荫下翻开一本书。\n'*50, encoding='utf8')
    el('files').send_keys(str(first) + '\n' + str(second))
    wait.until(lambda _: '已导入 2 本' in el('import-status').text)
    books = js('return ReaderStore.all()')
    first_book = next(b for b in books if b['title'] == 'reading-long')
    other_book = next(b for b in books if b['title'] == 'reading-other')
    assert len(first_book['chapters']) == 1000
    checks.append('real file picker imports 1000-chapter TXT and a second independent book')

    load(first_book)
    initial_font = js('return getComputedStyle(document.documentElement).getPropertyValue("--font")')
    menu(); click('settings-button'); click('more-panel'); click('book-style'); close('more'); click('larger')
    styled_font = js('return getComputedStyle(document.documentElement).getPropertyValue("--font")')
    assert styled_font != initial_font
    wait.until(lambda _: book_state(first_book).get('readerStyle', {}).get('layout', {}).get('fontIndex') == 6)
    shared = js('return browser.storage.local.get("preferences")')['preferences']
    assert shared['fontIndex'] == 5
    load(other_book)
    assert js('return getComputedStyle(document.documentElement).getPropertyValue("--font")') == initial_font
    load(first_book)
    assert js('return getComputedStyle(document.documentElement).getPropertyValue("--font")') == styled_font
    checks.append('per-book font survives navigation/reload without changing another book or global preferences')
    menu(); click('settings-button'); click('more-panel'); click('book-style')
    assert js('return getComputedStyle(document.documentElement).getPropertyValue("--font")') == initial_font
    click('book-style')
    assert js('return getComputedStyle(document.documentElement).getPropertyValue("--font")') == styled_font
    # Shared interaction preference stays shared even while using a per-book layout.
    click('auto-next'); close('more'); menu(False)
    wait.until(lambda _: js('return browser.storage.local.get("preferences")')['preferences']['autoNext'] is False)
    checks.append('disable/re-enable preserves saved layout; automatic continuation remains a shared preference')

    toc()
    assert el('toc-count').text == '1000 / 1000'
    assert 0 < len(d.find_elements(By.CSS_SELECTOR, '#toc-list button')) <= 80
    assert '已缓存' in el('toc-list').text
    el('toc-search').send_keys('998')
    wait.until(lambda _: el('toc-count').text == '1 / 1000')
    assert '第998章' in el('toc-list').text
    d.find_element(By.CSS_SELECTOR, '#toc-list button').click()
    wait.until(lambda _: d.find_elements(By.CSS_SELECTOR, '.chapter') and d.find_element(By.CSS_SELECTOR, '.chapter').get_attribute('data-url') == first_book['chapters'][997]['url'])
    toc(); click('toc-current')
    current = d.find_element(By.CSS_SELECTOR, '#toc-list button[aria-current="true"]')
    assert '第998章' in current.text
    assert js('const a=arguments[0].getBoundingClientRect(), b=document.querySelector("#toc-list").getBoundingClientRect();return a.top>=b.top && a.bottom<=b.bottom', current)
    click('toc-sort')
    el('toc-search').send_keys('1000')
    wait.until(lambda _: el('toc-count').text == '1 / 1000')
    assert '第1000章' in el('toc-list').text
    # A filtered one-row DOM must regain the full scroll extent before locating.
    click('toc-sort'); click('toc-current')
    current = d.find_element(By.CSS_SELECTOR, '#toc-list button[aria-current="true"]')
    assert '第998章' in current.text
    assert js('const a=arguments[0].getBoundingClientRect(), b=document.querySelector("#toc-list").getBoundingClientRect();return a.top>=b.top && a.bottom<=b.bottom', current)
    el('toc-search').send_keys('1000')
    wait.until(lambda _: el('toc-count').text == '1 / 1000')
    shot('reading-3.3.0-catalogue.png')
    checks.append('large catalogue stays bounded, exact ordinal search survives reverse order, current chapter is centred')
    d.find_element(By.CSS_SELECTOR, '#toc-list button').click()
    wait.until(lambda _: d.find_elements(By.CSS_SELECTOR, '#article p') and d.find_element(By.CSS_SELECTOR, '.chapter').get_attribute('data-url') == first_book['chapters'][999]['url'])

    # Actual DOM Range selection plus normal bookmark button/form events.
    menu()
    selected = js('const p=document.querySelectorAll("#article p")[3], r=document.createRange();r.setStart(p.firstChild,5);r.setEnd(p.firstChild,25);getSelection().removeAllRanges();getSelection().addRange(r);return r.toString()')
    click('bookmark-quick')
    wait.until(lambda _: el('bookmark-editor').is_displayed())
    assert el('bookmark-quote').text == selected
    el('bookmark-note').send_keys('想起那条安静的石径。')
    d.find_element(By.CSS_SELECTOR, '#bookmark-form button[type="submit"]').click()
    wait.until(lambda _: len(book_state(first_book).get('bookmarks', [])) == 1)
    mark = book_state(first_book)['bookmarks'][0]
    assert mark['quote'] == selected and mark['anchor']['charOffset'] == 5
    d.refresh(); wait.until(lambda _: d.find_elements(By.CSS_SELECTOR, '#article p'))
    toc(); click('toc-bookmarks-tab')
    wait.until(lambda _: '想起那条安静的石径。' in el('bookmark-list').text)
    shot('reading-3.3.0-bookmarks.png')
    checks.append('selected text and thought persist as a bookmark after reload')
    d.find_elements(By.CSS_SELECTOR, '.bookmark-actions button')[0].click()
    el('bookmark-note').clear(); el('bookmark-note').send_keys('重读时补充的想法。')
    d.find_element(By.CSS_SELECTOR, '#bookmark-form button[type="submit"]').click()
    wait.until(lambda _: '重读时补充的想法。' in el('bookmark-list').text)
    checks.append('editing a bookmark updates its note without creating duplicates')

    load(first_book, first_book['firstUrl'])
    toc(); click('toc-bookmarks-tab')
    wait.until(lambda _: d.find_elements(By.CSS_SELECTOR, '.bookmark-jump'))
    d.find_element(By.CSS_SELECTOR, '.bookmark-jump').click()
    wait.until(lambda _: d.find_elements(By.CSS_SELECTOR, '.bookmark-focus'))
    assert d.find_element(By.CSS_SELECTOR, '.chapter').get_attribute('data-url') == mark['anchor']['url']
    focused = d.find_element(By.CSS_SELECTOR, '.bookmark-focus')
    assert selected in focused.text
    assert js('const r=arguments[0].getBoundingClientRect();return r.bottom>0 && r.top<innerHeight', focused)
    assert js('return CSS.highlights.has("bookmark")')
    checks.append('bookmark opens its uncached-in-view chapter, restores the passage and highlights the original text')
    # Paginated location uses the same character anchor.
    menu(); click('settings-button'); d.find_element(By.CSS_SELECTOR, 'button[data-mode="ltr"]').click(); menu(False)
    toc(); click('toc-bookmarks-tab'); d.find_element(By.CSS_SELECTOR, '.bookmark-jump').click()
    wait.until(lambda _: js('const el=document.querySelector(".bookmark-focus");if(!el)return false;const r=el.getBoundingClientRect();return r.right>0 && r.left<innerWidth'))
    assert js('return document.documentElement.scrollWidth<=innerWidth')
    shot('reading-3.3.0-bookmark-pages.png')
    checks.append('bookmark navigation also lands in the visible horizontal page without layout overflow')
    toc(); click('toc-bookmarks-tab'); d.find_elements(By.CSS_SELECTOR, '.bookmark-actions button')[1].click()
    wait.until(lambda _: len(book_state(first_book)['bookmarks']) == 0)
    assert '暂无书签' in el('bookmark-list').text
    checks.append('deleting a bookmark updates the list and persistent record')
    report = {'browser': d.capabilities['browserVersion'], 'result': 'passed', 'viewport': 390, 'checks': checks}
    (out / 'reading-upgrade-smoke.json').write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding='utf8')
    print(json.dumps(report, ensure_ascii=False))
except Exception:
    try:
        d.set_context('content'); print('URL', d.current_url)
        print('NOTICE', ascii(el('notice').text) if d.find_elements(By.ID,'notice') else '')
        shot('reading-3.3.0-failure.png')
        d.set_context('chrome'); print(d.execute_script('return Services.console.getMessageArray().map(x=>x.message).filter(s=>/extension|Error/i.test(s)).slice(-8)'))
    except Exception: pass
    raise
finally:
    d.quit()
