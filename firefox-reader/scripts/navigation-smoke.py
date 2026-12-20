"""Real Firefox 3.1 continuation regressions; run preview.cjs first."""
import json,pathlib,time,zipfile
from selenium import webdriver
from selenium.webdriver.common.by import By
from selenium.webdriver.support.ui import WebDriverWait
from selenium.webdriver.firefox.service import Service
root=pathlib.Path(__file__).resolve().parent.parent
out=root/'output'/'playwright';out.mkdir(parents=True,exist_ok=True)
package=out/'navigation-test.xpi'
with zipfile.ZipFile(package,'w',zipfile.ZIP_DEFLATED) as z:
 for f in (root/'src').rglob('*'):
  if f.is_file(): z.write(f,f.relative_to(root/'src').as_posix())
o=webdriver.FirefoxOptions();o.add_argument('-headless');o.binary_location='C:/Program Files/Mozilla Firefox/firefox.exe'
d=webdriver.Firefox(options=o,service=Service(service_args=['--allow-system-access']));d.set_script_timeout(60)
w=WebDriverWait(d,30);checks=[]
def js(s,*args):return d.execute_script(s,*args)
def call(kind,**kwargs):
 r=js('return browser.runtime.sendMessage(arguments[0])',dict(type=kind,**kwargs))
 assert r['ok'],r
 return r['data']
def capture(url):
 before=set(d.window_handles);d.get(url);d.set_context('chrome')
 d.find_element(By.ID,'unified-extensions-button').click()
 w.until(lambda _:d.find_elements(By.CSS_SELECTOR,'[data-extensionid]'))
 next(e for e in d.find_elements(By.CSS_SELECTOR,'[data-extensionid]') if e.get_attribute('data-extensionid')==addon).find_element(By.CSS_SELECTOR,'.unified-extensions-item-action-button').click()
 d.set_context('content');w.until(lambda _:len(d.window_handles)>len(before));d.switch_to.window(next(h for h in d.window_handles if h not in before))
 w.until(lambda _:d.find_element(By.ID,'capture').is_displayed())
try:
 addon=d.install_addon(str(package),temporary=True);d.set_window_size(430,900)
 capture('http://127.0.0.1:8769/catalog-pages')
 base=d.current_url.split('/library.html')[0]
 assert d.find_element(By.ID,'capture-read').text=='从首章阅读'
 d.find_element(By.ID,'capture-add').click();time.sleep(.3)
 d.set_context('chrome')
 w.until(lambda _:any(e.is_displayed() for e in d.find_elements(By.CSS_SELECTOR,'.popup-notification-primary-button')))
 next(e for e in d.find_elements(By.CSS_SELECTOR,'.popup-notification-primary-button') if e.is_displayed()).click();d.set_context('content')
 w.until(lambda _:d.find_element(By.ID,'capture-add').text=='已入架')
 books=js('return ReaderStore.all()');assert len(books)==1 and len(books[0]['chapters'])==4,books
 assert len(books[0]['cachedUrls'])==1
 checks.append('catalog action captures 4 chapters across 2 pages; only first body cached on add')
 catalog=call('toc',url='http://127.0.0.1:8769/catalog-pages?page=2',refresh=True)
 assert len(catalog)==4 and catalog[0]["url"].endswith("/fixture.html")
 checks.append('opening the second catalog page still discovers the first page')
 article=call('load',url='http://127.0.0.1:8769/late-nav')
 assert not article.get('next')
 before=len(d.window_handles)
 result=call('resolveNext',article=article)
 assert result['next']['url'].endswith('/page2'),result
 assert len(d.window_handles)==before
 checks.append('server-rendered body with delayed aria-only next link is rediscovered; temporary tab cleaned')
 article=call('load',url='http://127.0.0.1:8769/short-first')
 token=js("const id=crypto.randomUUID();return browser.storage.session.set({['article:'+id]:arguments[0]}).then(()=>id)",article)
 js("return browser.storage.local.set({preferences:{mode:'scroll',autoNext:true}})")
 d.get(base+'/reader.html?id='+token)
 w.until(lambda _:len(d.find_elements(By.CSS_SELECTOR,'.chapter'))==2)
 checks.append('short first page loads its continuation without any scroll event')
 d.get(base+'/library.html');w.until(lambda _:d.find_elements(By.ID,'count'))
 unknown=call('load',url='http://127.0.0.1:8769/unknown')
 # Remove inferred same-page TOC so this tests genuinely absent navigation.
 unknown['tocUrl']=None;unknown['bookUrl']=None
 # Rendered fixture points to itself: the catalog fetch must fail rather than report end.
 failure=js('return browser.runtime.sendMessage(arguments[0])',dict(type='resolveNext',article=unknown))
 assert not failure['ok'] or failure['data']['navigationState']=='unknown',failure
 checks.append('unrecognized navigation is not silently reported as a finished book')
 unknown['chapters']=[{'title':'第1章','url':'http://127.0.0.1:8769/chapter-start'},{'title':'第2章','url':'http://127.0.0.1:8769/last'}]
 result=call('resolveNext',article=unknown,chapterUrl='http://127.0.0.1:8769/chapter-start')
 assert result['next']['url'].endswith('/last') and result['next']['kind']=='chapter'
 checks.append('continuation page absent from catalog returns to its owning chapter and advances correctly')
 last=call('load',url='http://127.0.0.1:8769/last')
 last['chapters']=[{'title':'last','url':last['url']}]
 result=call('resolveNext',article=last)
 assert result['navigationState']=='end'
 checks.append('explicit disabled terminal navigation stops cleanly')
 report={'browser':d.capabilities['browserVersion'],'checks':checks}
 (out/'navigation-validation-3.1.0.json').write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf8')
 print(json.dumps(report,ensure_ascii=False,indent=2),flush=True)
finally:d.quit()
