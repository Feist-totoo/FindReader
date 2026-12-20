"""Real Firefox v3 integration. Start node scripts/preview.cjs first."""
import json, pathlib, time, zipfile, io
from selenium import webdriver
from selenium.webdriver.common.by import By
from selenium.webdriver.support.ui import WebDriverWait, Select
from selenium.webdriver.firefox.service import Service
root=pathlib.Path(__file__).resolve().parent.parent
out=root/'output'/'playwright';out.mkdir(parents=True,exist_ok=True)
package=out/'test-extension.xpi'
with zipfile.ZipFile(package,'w',zipfile.ZIP_DEFLATED) as z:
    for f in (root/'src').rglob('*'):
        if f.is_file():z.write(f,f.relative_to(root/'src').as_posix())
options=webdriver.FirefoxOptions();options.add_argument('-headless');options.binary_location='C:/Program Files/Mozilla Firefox/firefox.exe'
driver=webdriver.Firefox(options=options,service=Service(service_args=['--allow-system-access']))
wait=WebDriverWait(driver,20);checks=[]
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
    addon=driver.install_addon(str(package),temporary=True);driver.set_window_size(430,826)
    driver.get('http://127.0.0.1:8769/fixture.html');original=driver.current_window_handle
    driver.set_context('chrome');driver.find_element(By.ID,'unified-extensions-button').click()
    wait.until(lambda d:d.find_elements(By.CSS_SELECTOR,'[data-extensionid]'))
    next(e for e in driver.find_elements(By.CSS_SELECTOR,'[data-extensionid]') if e.get_attribute('data-extensionid')==addon).find_element(By.CSS_SELECTOR,'.unified-extensions-item-action-button').click()
    driver.set_context('content');wait.until(lambda d:len(d.window_handles)>1);driver.switch_to.window(next(h for h in driver.window_handles if h!=original));viewport(390)
    wait.until(lambda d:el('capture').is_displayed());base=driver.current_url.split('/library.html')[0]
    titles=['山间来信','远行日记','春日札记','云边小屋','星河旅人','长夜未央','海边的信','第八本书']
    for i,title in enumerate(titles):
        driver.execute_script("""const i=arguments[0],title=arguments[1],id='reference-'+i,url='local:'+id+':0';return ReaderStore.importBook({id,title,author:'',kind:'local',added:i+1,updated:i+1,firstUrl:url,chapters:[{title:'第一章 山间',url}],cachedUrls:[url]},[{url,title:'第一章 山间',content:Array.from({length:25},(_,j)=>`<p>第1页第${j+1}段。山间的清晨总是很安静，窗外的薄雾渐渐散开，阳光沿着书页移动。他想起很久以前的一封来信，那些没有说完的话，终于有了新的答案。我们把这一页慢慢读完，再出发。</p>`).join('')}])""",i,title)
    driver.get(base+'/library.html');wait.until(lambda d:el('count').text=='8 本');time.sleep(.4)
    for style in ['cloud','antique','minimal','gallery','galaxy']:
        click('style-toggle');driver.find_element(By.CSS_SELECTOR,f'button[data-style="{style}"]').click();time.sleep(.6);shot('reference-'+style+'.png')
    from selenium.webdriver.common.action_chains import ActionChains
    click('style-toggle');driver.find_element(By.CSS_SELECTOR,'button[data-style="minimal"]').click();time.sleep(.35)
    driver.find_element(By.CSS_SELECTOR,'.arc-switch.following').click();assert el('books').get_attribute('data-index')=='1'
    ActionChains(driver).click_and_hold(driver.find_element(By.CSS_SELECTOR,'.arc-switch.following')).pause(.9).release().perform();assert int(el('books').get_attribute('data-index'))>=3
    click('style-toggle');driver.find_element(By.CSS_SELECTOR,'button[data-style="gallery"]').click();time.sleep(.35)
    ActionChains(driver).move_to_element_with_offset(el('books'),-120,0).click_and_hold().move_by_offset(100,0).pause(.1).perform();yaw=float(el('books').get_attribute('data-yaw'));assert -12<yaw<0,yaw
    ActionChains(driver).release().perform();time.sleep(.4);assert el('books').get_attribute('data-yaw')=='0.000'
    ActionChains(driver).move_to_element_with_offset(el('books'),120,0).click_and_hold().move_by_offset(-235,0).pause(.1).release().perform();time.sleep(.4);assert el('books').get_attribute('data-yaw')=='90.000'
    checks.append('real pointer drag: gallery overscroll snaps to zero, right turn to 90; minimal hold repeats')
    click('style-toggle');driver.find_element(By.CSS_SELECTOR,'button[data-style="galaxy"]').click();time.sleep(.4)
    # The star map focuses a constellation and opens a separate book card.
    script("document.querySelector('.star-accessibility button').click()");time.sleep(.6);assert el('books').get_attribute('data-focused')=='0'
    script("document.querySelector('.star-slots button').click()");wait.until(lambda d:d.find_elements(By.CSS_SELECTOR,'.star-card'));shot('reference-galaxy-card.png');assert len(driver.find_elements(By.CSS_SELECTOR,'.star-card'))==1
    checks.append('star map → focused constellation → book card; no cover grid')
    driver.get(base+'/reader.html?book=reference-0');loaded();time.sleep(.4);assert script('return document.body.dataset.menu')=='false';shot('reference-reader.png')
    reader_menu();click('settings-button');shot('reference-reader-settings.png')
    assert script('return document.querySelector(".masthead").getBoundingClientRect().height')==46
    assert script('return document.querySelector("#bottom-info").getBoundingClientRect().height')==34
    assert script('return Array.from(document.querySelectorAll(".settings-row")).every(r=>r.getBoundingClientRect().height===46)')
    assert el('font-value').text=='62'
    script('scrollTo(0,650)');time.sleep(.8)
    before_anchor=script("return ReaderStore.get('reference-0').then(b=>b.progress)")
    click('larger');time.sleep(.4);script("dispatchEvent(new Event('scroll'))");time.sleep(.8)
    after_anchor=script("return ReaderStore.get('reference-0').then(b=>b.progress)")
    assert before_anchor['index']==after_anchor['index'];assert abs(before_anchor['charOffset']-after_anchor['charOffset'])<30,(before_anchor,after_anchor)
    checks.append('font change retains the visible paragraph and character line')
    click('spacing-panel');driver.find_element(By.XPATH,"//button[text()='宽松']").click();driver.find_element(By.CSS_SELECTOR,'#sub-sheet [data-close]').click();assert script('return getComputedStyle(document.documentElement).getPropertyValue("--paragraph")').strip()=='1.4em'
    click('background-panel');driver.find_element(By.XPATH,"//button[contains(.,'沙丘')]").click();driver.find_element(By.CSS_SELECTOR,'#sub-sheet [data-close]').click();assert script('return document.body.dataset.theme')=='dune'
    click('theme-button');assert script('return document.body.dataset.theme')=='night';click('theme-button');assert script('return document.body.dataset.theme')=='dune'
    click('toc-button');assert script('return document.querySelector("#toc").getBoundingClientRect().width')==300;shot('reference-reader-directory.png');script('document.querySelector("#toc").close()')
    reader_menu();click('text-search');el('find-input').send_keys('薄雾');click('find-next');assert driver.find_element(By.CSS_SELECTOR,'#article mark').text=='薄雾';click('find-next');assert len(driver.find_elements(By.CSS_SELECTOR,'#article mark'))==1;click('find-close')
    reader_menu();click('auto-start');assert el('auto-hud').is_displayed();click('auto-up');assert el('auto-speed').text=='1.5x';click('auto-close');assert not el('auto-hud').is_displayed()
    checks.append('native reader dimensions, 62 font label, spacing, theme restore, 300px drawer, find-next and auto HUD')
    viewport(320);reader_menu();shot('reference-reader-320.png');assert script('return document.documentElement.scrollWidth<=innerWidth')
    driver.refresh();loaded();assert script('return document.body.dataset.theme')=='dune';assert script('return document.body.dataset.menu')=='false'
    checks.append('settings persist after reload and menu starts hidden; 320px layout fits')
    (out/'native-ui-checks.json').write_text(json.dumps({'browser':driver.capabilities['browserVersion'],'viewport':[390,713],'checks':checks},ensure_ascii=False,indent=2),encoding='utf8');print(json.dumps(checks,ensure_ascii=False))
except Exception:
    shot('native-ui-failure.png');print(driver.current_url);print(ascii(driver.find_element(By.TAG_NAME,'body').text[:1600]));raise
finally:driver.quit()
