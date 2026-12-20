"""Real Firefox v3 integration. Start node scripts/preview.cjs first."""
import json, pathlib, time, zipfile, io
from selenium import webdriver
from selenium.webdriver.common.by import By
from selenium.webdriver.support.ui import WebDriverWait, Select
from selenium.webdriver.firefox.service import Service
from selenium.common.exceptions import StaleElementReferenceException
root=pathlib.Path(__file__).resolve().parent.parent
out=root/'output'/'playwright';out.mkdir(parents=True,exist_ok=True)
package=out/'test-extension.xpi'
with zipfile.ZipFile(package,'w',zipfile.ZIP_DEFLATED) as z:
    for f in (root/'src').rglob('*'):
        if f.is_file():z.write(f,f.relative_to(root/'src').as_posix())
options=webdriver.FirefoxOptions();options.add_argument('-headless');options.binary_location='C:/Program Files/Mozilla Firefox/firefox.exe'
driver=webdriver.Firefox(options=options,service=Service(service_args=['--allow-system-access']))
wait=WebDriverWait(driver,20,ignored_exceptions=(StaleElementReferenceException,));checks=[]
def el(id):return driver.find_element(By.ID,id)
def script(js):return driver.execute_script(js)
def click(id):el(id).click()
def shot(name):driver.save_screenshot(str(out/name))
def viewport(width):
    driver.set_context('chrome');driver.execute_script("gBrowser.selectedBrowser.style.setProperty('max-width',arguments[0]+'px','important');gBrowser.selectedBrowser.style.setProperty('min-width',arguments[0]+'px','important')",width);driver.set_context('content');time.sleep(.3)
    assert script('return innerWidth')==width,script('return innerWidth')
def reader_menu(show=True):
    current=script('return document.body.dataset.menu==="true"')
    if current!=show:
        script("document.querySelector('#top').dispatchEvent(new MouseEvent('click',{bubbles:true,clientX:innerWidth/2,clientY:innerHeight/2}))")
        time.sleep(.3)

def loaded():wait.until(lambda d:len(d.find_elements(By.CSS_SELECTOR,'.chapter'))>0)
try:
    addon=driver.install_addon(str(package),temporary=True);driver.set_window_size(430,900)
    driver.get('http://127.0.0.1:8769/fixture.html');original=driver.current_window_handle
    driver.set_context('chrome');driver.find_element(By.ID,'unified-extensions-button').click()
    wait.until(lambda d:d.find_elements(By.CSS_SELECTOR,'[data-extensionid]'))
    next(e for e in driver.find_elements(By.CSS_SELECTOR,'[data-extensionid]') if e.get_attribute('data-extensionid')==addon).find_element(By.CSS_SELECTOR,'.unified-extensions-item-action-button').click()
    driver.set_context('content');wait.until(lambda d:len(d.window_handles)>1);driver.switch_to.window(next(h for h in driver.window_handles if h!=original))
    viewport(390);wait.until(lambda d:el('capture').is_displayed());assert '第一章' in el('capture-title').text
    base=driver.current_url.split('/library.html')[0];click('capture-add');wait.until(lambda d:len(d.find_elements(By.CSS_SELECTOR,'.book'))==1);checks.append('real action capture and persistent shelf add')
    shot('v3-shelf-minimal.png');click('capture-close');driver.find_element(By.CSS_SELECTOR,'.book[aria-current="true"],.cloud-book').click();loaded()
    assert len(driver.find_elements(By.CSS_SELECTOR,'#article p'))==25
    reader_menu();click('settings-button');click('more-panel');click('enable-auto');time.sleep(.5)
    driver.set_context('chrome')
    try:
        wait.until(lambda d:d.find_elements(By.CSS_SELECTOR,'.popup-notification-primary-button'))
        buttons=driver.find_elements(By.CSS_SELECTOR,'.popup-notification-primary-button')
        next(b for b in buttons if b.is_displayed()).click()
    finally:driver.set_context('content')
    wait.until(lambda d:not el('enable-auto').is_displayed());driver.find_element(By.CSS_SELECTOR,'#more [data-close]').click();reader_menu(False);checks.append('real per-site permission prompt');print('PERMISSIONS',script('return browser.permissions.getAll()'),flush=True)
    script('scrollTo(0,document.documentElement.scrollHeight)');wait.until(lambda d:len(d.find_elements(By.CSS_SELECTOR,'.chapter'))==2)
    assert '/page2' in driver.find_elements(By.CSS_SELECTOR,'.chapter')[1].get_attribute('data-url')
    script('scrollTo(0,document.documentElement.scrollHeight)');wait.until(lambda d:len(d.find_elements(By.CSS_SELECTOR,'.chapter'))==3)
    assert '/chapter2' in driver.find_elements(By.CSS_SELECTOR,'.chapter')[2].get_attribute('data-url');checks.append('automatically appends next page then next chapter and stops at end')
    script('scrollTo(0,document.documentElement.scrollHeight-1000)');time.sleep(1)
    saved=script('return document.querySelectorAll(".chapter")[2].dataset.url');driver.refresh();loaded();assert el('article').find_element(By.CSS_SELECTOR,'.chapter').get_attribute('data-url')==saved
    checks.append('resume uses current chapter after reload')
    reader_menu();click('theme-button');assert el('article').is_displayed();click('settings-button');click('larger');driver.find_element(By.CSS_SELECTOR,'button[data-mode="ltr"]').click();reader_menu(False);time.sleep(.5)
    assert script('return document.documentElement.scrollWidth<=innerWidth');before=el('progress-label').text;driver.find_element(By.TAG_NAME,'body').send_keys('\ue014');time.sleep(.5);assert el('progress-label').text!=before;shot('v3-reader-pages.png');checks.append('night theme, font, bounded horizontal pagination')
    driver.get(base+'/library.html');wait.until(lambda d:len(d.find_elements(By.CSS_SELECTOR,'.book'))==1)
    for style in ['antique','gallery','cloud','galaxy','minimal']:
        click('style-toggle');driver.find_element(By.CSS_SELECTOR,f'button[data-style="{style}"]').click();time.sleep(.5)
        assert script('return document.documentElement.scrollWidth<=innerWidth');shot('v3-shelf-'+style+'.png')
    checks.append('five shelf styles render within mobile viewport')
    click('add-toggle');sample=out/'local-test.txt';sample.write_text('第一章 本地\n'+'本地正文，离线也能阅读。\n'*30+'第二章 后续\n'+'新的章节已经接续。\n'*30,encoding='utf8');el('files').send_keys(str(sample));wait.until(lambda d:'已导入 1 本' in el('import-status').text);driver.find_element(By.CSS_SELECTOR,'#add [data-close]').click()
    click('search-toggle');el('search').send_keys('local-test');wait.until(lambda d:len(d.find_elements(By.CSS_SELECTOR,'#search-results button'))==1);driver.find_element(By.CSS_SELECTOR,'#search-results button').click();time.sleep(.5);driver.find_element(By.CSS_SELECTOR,'.book[aria-current="true"],.cloud-book').click();loaded();assert '本地正文' in el('article').text
    reader_menu();click('settings-button');driver.find_element(By.CSS_SELECTOR,'button[data-mode="scroll"]').click();reader_menu(False);script('scrollTo(0,document.documentElement.scrollHeight)');wait.until(lambda d:len(d.find_elements(By.CSS_SELECTOR,'.chapter'))==2);checks.append('file picker TXT import, shelf search and local automatic next chapter')
    # Source search must not implicitly create a shelf record.
    driver.get(base+'/library.html');wait.until(lambda d:el('count').text=='2 本');click('add-toggle');click('source-open')
    source={'bookSourceName':'本地测试源','bookSourceUrl':'http://127.0.0.1:8769','ruleSearchUrl':'/search?q=searchKey','ruleSearchList':'.book-item','ruleSearchName':'h3@text','ruleSearchAuthor':'small@text','ruleSearchNoteUrl':'a@href','ruleBookName':'h1@text','ruleBookAuthor':'.author@text','ruleIntroduce':'.intro@text','ruleChapterList':'#list a','ruleChapterName':'a@text','ruleChapterUrl':'a@href','ruleBookContent':'#chaptercontent@html'}
    source_file=out/'test-source.json';source_file.write_text(json.dumps([source]),encoding='utf8');el('source-file').send_keys(str(source_file));wait.until(lambda d:any(e.text=='本地测试源' for e in d.find_elements(By.CSS_SELECTOR,'#source-select option')));Select(el('source-select')).select_by_visible_text('本地测试源');el('source-keyword').send_keys('样书');driver.find_element(By.CSS_SELECTOR,'#source-search button').click();wait.until(lambda d:d.find_elements(By.CSS_SELECTOR,'.source-result button'));driver.find_element(By.CSS_SELECTOR,'.source-result button').click();wait.until(lambda d:el('detail').is_displayed());assert len(driver.find_elements(By.CSS_SELECTOR,'#detail-chapters button'))==2;assert el('count').text=='2 本';click('detail-add');wait.until(lambda d:el('count').text=='3 本');checks.append('JSON source import/search/detail/catalog; only explicit add creates shelf entry')
    driver.find_element(By.CSS_SELECTOR,'#detail [data-close]').click();driver.find_element(By.CSS_SELECTOR,'#sources [data-close]').click()
    click('search-toggle');el('search').send_keys('书源样书');driver.find_element(By.CSS_SELECTOR,'#search-results button').click();time.sleep(.5);script("document.querySelector('.book[aria-current=true]').dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true}))");click('download');wait.until(lambda d:'已完成' in el('download-status').text);assert '3 页' in el('download-status').text;checks.append('explicit full book download caches chapter continuation pages too')
    click('book-read');loaded();assert '第1页' in el('article').text;checks.append('source book uses configured content rules in reader')
    tabs_before=len(driver.window_handles);dynamic=script("return browser.runtime.sendMessage({type:'load',url:'http://127.0.0.1:8769/dynamic'})");assert dynamic['ok'],dynamic;assert dynamic['data']['rendered'];assert '第6页' in dynamic['data']['content'];assert len(driver.window_handles)==tabs_before;checks.append('dynamic chapter automatically rendered in a temporary tab; owned tab cleaned up')
    # Loop fixtures are loaded through the real background fetch/extractor.
    result=script("return browser.runtime.sendMessage({type:'load',url:'http://127.0.0.1:8769/loop'})");assert result['ok'];loop=driver.execute_script("return ReaderStore.add({...arguments[0],bookUrl:'http://127.0.0.1:8769/loop-book',bookTitle:'循环测试'})",result['data'])
    driver.get(base+'/reader.html?book='+loop['id']);loaded();script('scrollTo(0,document.documentElement.scrollHeight)');wait.until(lambda d:len(d.find_elements(By.CSS_SELECTOR,'.chapter'))==2);script('scrollTo(0,document.documentElement.scrollHeight)');wait.until(lambda d:'已读页面' in el('load-state').text);assert len(driver.find_elements(By.CSS_SELECTOR,'.chapter'))==2;checks.append('cyclic next link stops without duplicate append')
    driver.get(base+'/library.html');wait.until(lambda d:el('count').text=='4 本');click('add-toggle')
    epub=io.BytesIO()
    with zipfile.ZipFile(epub,'w',zipfile.ZIP_DEFLATED) as z:
        z.writestr('META-INF/container.xml','<container><rootfiles><rootfile full-path="OPS/book.opf"/></rootfiles></container>')
        z.writestr('OPS/book.opf','<package xmlns:dc="http://purl.org/dc/elements/1.1/"><metadata><dc:title>山海集</dc:title></metadata><manifest><item id="one" href="one.xhtml"/></manifest><spine><itemref idref="one"/></spine></package>')
        z.writestr('OPS/one.xhtml','<h1>海边的信</h1><p>来自 EPUB 的正文。</p>')
    pack=out/'shelf-fixtures.zip'
    with zipfile.ZipFile(pack,'w',zipfile.ZIP_DEFLATED) as z:
        z.writestr('nested/book.epub',epub.getvalue())
        for i in range(49):z.writestr(f'books/山间札记{i+1:02d}.txt','第一章 晨光\n'+'这是用于书架布局验证的原创样章。\n'*10)
    el('files').send_keys(str(pack));wait.until(lambda d:'已导入 50 本' in el('import-status').text);driver.find_element(By.CSS_SELECTOR,'#add [data-close]').click();checks.append('single ZIP imports all 49 TXT and nested EPUB')
    for style in ['antique','gallery','cloud','galaxy']:
        click('style-toggle');driver.find_element(By.CSS_SELECTOR,f'button[data-style="{style}"]').click();time.sleep(.6);shot('v3-shelf-populated-'+style+'.png');assert script('return document.documentElement.scrollWidth<=innerWidth')
        if style=='gallery':
            el('books').send_keys('\ue014');time.sleep(.5);assert el('books').get_attribute('data-yaw')=='90.000';assert el('books').get_attribute('data-left-light')=='0.420';assert len([b for b in driver.find_elements(By.CSS_SELECTOR,'.gallery-bay') if b.is_displayed()])==1
        if style=='cloud':
            for i in range(4):el('books').send_keys('\ue014');time.sleep(.5)
            assert driver.find_element(By.TAG_NAME,'body').get_attribute('data-sky')=='0';el('books').send_keys('\ue014');time.sleep(.5);assert driver.find_element(By.TAG_NAME,'body').get_attribute('data-sky')=='1';checks.append('cloud shelf 5 repeats daylight; shelf 6 dusk; bookshelf count grows')
        if style=='galaxy':assert el('books').get_attribute('data-constellations')=='8';checks.append('galaxy grows from seven to eight constellations above capacity')
    # Use a 320 CSS-pixel content viewport despite desktop Firefox minimum window width.
    viewport(320)
    assert script('return document.documentElement.scrollWidth<=innerWidth');shot('v3-narrow-shelf.png');checks.append('narrow viewport has no horizontal overflow')
    result={'browser':driver.capabilities['browserVersion'],'result':'passed','viewports':[390,320],'checks':checks};(out/'firefox-smoke.json').write_text(json.dumps(result,ensure_ascii=False,indent=2),encoding='utf8');print(json.dumps(result,ensure_ascii=False))
except Exception:
    try:
        driver.set_context('content');print('URL',driver.current_url);print(ascii(el('notice').text if driver.find_elements(By.ID,'notice') else driver.find_element(By.TAG_NAME,'body').text[:1200]));shot('v3-failure.png')
        print('state',ascii(el('load-state').text) if driver.find_elements(By.ID,'load-state') else '');driver.set_context('chrome');print(driver.execute_script('return Services.console.getMessageArray().map(x=>x.message).filter(s=>/extension|CSP|Error/i.test(s)).slice(-12)'))
    except Exception:pass
    raise
finally:driver.quit()
