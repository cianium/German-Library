"""Offline mocked UI browser checks. Does not validate Supabase RLS or live uploads."""
from pathlib import Path
from playwright.sync_api import sync_playwright
import base64
import re
import shutil
import os

ROOT=Path(__file__).resolve().parents[1]
OUT=ROOT/'docs'/'screenshots'
OUT.mkdir(parents=True,exist_ok=True)

def html(name):
    doc=(ROOT/name).read_text()
    doc=re.sub(r'<script src="[^"]+"></script>','',doc)
    doc=doc.replace('<link rel="stylesheet" href="assets/styles.css">','<style>'+ (ROOT/'assets/styles.css').read_text()+'</style>')
    doc=doc.replace('<link rel="stylesheet" href="assets/article-studio-editorial.css">','<style>'+(ROOT/'assets/article-studio-editorial.css').read_text()+'</style>')
    return doc

errors=[]
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.environ.get('LEXIPFAD_TEST_CHROMIUM') or shutil.which('chromium'),args=['--no-sandbox','--disable-dev-shm-usage'])
    page=browser.new_page(viewport={'width':390,'height':844});page.set_default_timeout(3500)
    page.on('pageerror',lambda error:errors.append(str(error)))
    page.route('https://**/*',lambda route:route.abort())
    image_calls=[]
    pixel=base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jR1sAAAAASUVORK5CYII=')
    def cover_image(route):
        image_calls.append(route.request.all_headers().get('referer'))
        route.fulfill(status=200,content_type='image/png',body=pixel)
    page.route('https://cover.example.invalid/preview.png',cover_image)
    page.set_content(html('article-studio.html'),wait_until='domcontentloaded')
    page.add_script_tag(content="const NativeURL=window.URL;window.URL=class extends NativeURL{constructor(input,base){super(input,base==='null'?'https://local.example/':base)}}")
    page.add_script_tag(content='''
window.GL={boot:fn=>Promise.resolve().then(fn)};window.articleScope=[];window.reviewWrites=[];
window.GLBackend={refreshAuth:async()=>({user:{id:'writer-1',email:'writer@demo.example',user_metadata:{full_name:'آزمایشگر'}},role:'author'}),requireStaff:async()=>({allowed:true}),getClient:()=>({from:(table)=>({insert(value){this.value=value;return this},single(){if(this.value?.status==='in_review'){window.reviewWrites.push(this.value.status);return Promise.resolve({data:{...this.value,id:'article-fixture',revision:1},error:null})}return Promise.resolve({error:{message:"Fixture save disabled"}})},select(){return this},eq(key,value){if(table==='articles')window.articleScope.push([key,value]);return this},order(){return this},limit(){return this},then(resolve){let data=table==='courses'?[{id:'b1-demo',title:'Netzwerk B1',level_code:'B1',status:'published'}]:table==='resources'?[{id:'grammar-demo',title:'Grammatik B1',level_code:'B1',status:'published'}]:table==='published_articles'?[{slug:'b1-guide',title:'Wortstellung B1'}]:[];return Promise.resolve({data,error:null}).then(resolve)}})})};
''')
    page.add_script_tag(content=(ROOT/'assets/article-studio.js').read_text())
    page.locator('#newArticle').wait_for()
    page.wait_for_function("articleScope.some(pair=>pair[0]==='author_id'&&pair[1]==='writer-1')")
    assert page.locator('#studioAdminLink').is_hidden()
    assert page.locator('#studioMobileNav > *').count()==5
    page.locator('#newArticle').click()
    assert page.locator('body').evaluate("el=>el.classList.contains('studio-editor-open')")
    assert page.locator('#studioMobileNav').is_hidden()
    assert page.locator('#articleBody').get_attribute('dir')=='ltr'
    assert page.locator('#articleBody').get_attribute('lang')=='de'
    toolbar=page.locator('.rich-toolbar')
    toolbar.locator('[data-block=p]').focus()
    page.keyboard.press('ArrowLeft')
    assert page.evaluate("document.activeElement.dataset.command==='bold'")
    page.keyboard.press('End')
    assert page.evaluate("document.activeElement.dataset.command==='redo'")
    assert toolbar.locator('button[tabindex="0"]').count()==1
    page.keyboard.press('Tab')
    assert page.evaluate("document.activeElement.id==='articleBody'")
    focus=page.locator('#studioFocusMode')
    focus.click()
    assert focus.get_attribute('aria-pressed')=='true'
    assert page.locator('body').evaluate("el=>el.classList.contains('studio-focus-mode')")
    page.keyboard.press('Escape')
    assert focus.get_attribute('aria-pressed')=='false'
    assert focus.evaluate('el=>el===document.activeElement')
    page.locator('#studioTabPublish').click()
    page.locator('#articleLocale').select_option('fa')
    assert page.locator('#articleBody').get_attribute('dir')=='rtl'
    page.locator('#articleLocale').select_option('de')
    page.locator('#studioTabWrite').click()
    page.locator('#articleTitle').fill('Deutsche Grammatik B1 für Lernende')
    page.locator('#studioTabPublish').click()
    assert page.locator('#articleSlug').input_value()=='deutsche-grammatik-b1-fur-lernende'
    page.locator('#articleSlug').fill('eigener-link')
    assert page.locator('#publishArticle').is_hidden()
    page.locator('#studioTabWrite').click()
    page.locator('#articleTitle').fill('Deutsche Grammatik B1 für Einsteiger')
    page.locator('#articleExcerpt').fill('Das ist eine kurze Zusammenfassung für den Browser-Test.')
    page.locator('#studioTabPublish').click()
    assert page.locator('#articleSlug').input_value()=='eigener-link'
    page.locator('#studioTabWrite').click()
    body=page.locator('#articleBody')
    body.fill('Ein Einführungstext zur deutschen Grammatik.')
    body.evaluate("(el)=>{const r=document.createRange();r.setStart(el.firstChild,0);r.setEnd(el.firstChild,3);const s=getSelection();s.removeAllRanges();s.addRange(r);}")
    page.wait_for_timeout(35)
    toolbar.locator('[data-command=bold]').focus()
    page.keyboard.press('Enter')
    assert body.locator('strong,b').inner_text()=='Ein'
    assert body.evaluate('el=>el===document.activeElement')
    page.locator('#addArticleTable').click()
    assert page.locator('#editorTableDialog').is_visible()
    page.locator('#tableColumns').select_option('3')
    page.locator('#tableRows').select_option('2')
    page.locator('#editorTableForm button[type=submit]').click()
    assert body.locator('table').count()==1
    assert body.locator('th').count()==3
    assert body.locator('td').count()==6
    page.locator('#addArticleImage').click()
    page.locator('#mediaUrl').fill('https://example.org/grammatik.webp')
    page.locator('#mediaText').fill('Deutsch Grammatik B1 Tabelle')
    page.locator('#imageCaption').fill('Abbildung 1 – Grammatik B1')
    page.locator('#mediaApply').click()
    assert body.locator('figure img').count()==1
    assert body.locator('figure figcaption').inner_text()=='Abbildung 1 – Grammatik B1'
    body.locator('img').click()
    assert page.locator('#editArticleImage').is_visible()
    page.locator('#editArticleImage').click()
    page.locator('#mediaText').fill('Infografik zur deutschen Grammatik B1')
    page.locator('#imageCaption').fill('Überarbeitet')
    page.locator('#mediaApply').click()
    assert body.locator('img').get_attribute('alt')=='Infografik zur deutschen Grammatik B1'
    assert body.locator('figcaption').inner_text()=='Überarbeitet'
    page.locator('#addArticleLink').click()
    page.locator('#linkInternal').click()
    page.locator('#internalSearch').fill('Netzwerk')
    assert page.locator('.link-search-option').count()==1
    page.locator('.link-search-option').click()
    assert 'course.html?id=b1-demo' in page.locator('#mediaUrl').input_value()
    page.locator('#mediaApply').click()
    assert body.locator('a[href*=course]').count()==1
    body.locator('a[href*=course]').click()
    page.locator('#addArticleLink').click()
    assert page.locator('#mediaRemoveLink').is_visible()
    page.locator('#mediaRemoveLink').click()
    assert body.locator('a[href*=course]').count()==0
    body.evaluate("(el)=>{el.innerHTML='<h2>Einführung</h2><p>Ein Satz im Dokument.</p><h3>Beispiele</h3><p>Ein weiteres Beispiel.</p>';el.dispatchEvent(new Event('input',{bubbles:true}));}")
    page.locator('#addStudyBlock').click()
    page.locator('#studyBlockQuestion').fill('Was bedeutet Buch?')
    page.locator('#studyBlockAnswer').fill('کتاب <script>test</script>')
    page.locator('#studyBlockForm button[type=submit]').click()
    assert body.locator('details summary').last.inner_text()=='Was bedeutet Buch?'
    assert body.locator('details p').last.text_content()=='کتاب <script>test</script>'
    body.locator('details summary').last.click()
    assert body.locator('details p').last.is_visible()
    assert body.locator('script').count()==0
    page.locator('#studioOutline summary').click()
    outline=page.locator('#studioOutlineItems')
    outline.get_by_role('button',name='Beispiele').wait_for()
    outline.get_by_role('button',name='Beispiele').click()
    assert page.evaluate("getSelection().anchorNode.textContent==='Beispiele'")
    page.locator('#studioTabSeo').click()
    page.locator('#useArticleTitle').click()
    assert page.locator('#seoTitle').input_value()=='Deutsche Grammatik B1 für Einsteiger'
    page.locator('#useArticleExcerpt').click()
    assert page.locator('#metaDescription').input_value()=='Das ist eine kurze Zusammenfassung für den Browser-Test.'
    page.locator('#metaDescription').fill('Manuell geschrieben.')
    page.wait_for_function("document.querySelector('#useArticleExcerpt').disabled")
    assert page.locator('#metaDescription').input_value()=='Manuell geschrieben.'
    page.locator('#seoChecks button[data-focus=articleSlug]').click()
    assert page.locator('#studioTabPublish').get_attribute('aria-selected')=='true'
    assert page.evaluate("document.activeElement.id==='articleSlug'")
    page.locator('#studioTabSeo').click()
    page.locator('#focusQuery').fill('Grammatik B1')
    page.wait_for_timeout(300)
    assert 'واژه' in page.locator('#writingInsights').inner_text()
    assert page.locator('#seoChecks').locator('section').count()>=2
    for width in (320,390,768,1024):
        page.set_viewport_size({'width':width,'height':844})
        page.wait_for_timeout(50)
        
        if page.evaluate('document.documentElement.scrollWidth > innerWidth + 1'):
            print('OVERFLOW',width, page.evaluate('document.documentElement.scrollWidth'), page.evaluate('''[...document.querySelectorAll('body *')].filter(x=>x.getBoundingClientRect().right>innerWidth+1).slice(0,8).map(x=>[x.tagName,x.className,x.getBoundingClientRect().right])'''),flush=True)
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1'),f'horizontal overflow in editor at {width}'
    page.set_viewport_size({'width':1024,'height':844})
    focus.click()
    assert page.locator('#studioPublish').is_hidden()
    assert page.locator('#studioWrite').is_visible()
    page.keyboard.press('Escape')
    assert page.locator('#studioPublish').is_visible()
    page.set_viewport_size({'width':390,'height':844})
    page.locator('#studioTabWrite').click()
    assert page.locator('.studio-top-actions').is_visible()
    page.screenshot(path=str(OUT/'GL-vnext-article-studio.png'),full_page=True)
    page.set_viewport_size({'width':320,'height':844})
    page.locator('#studioTabPublish').click()
    cover=page.locator('[data-cover-for=coverUrl]')
    cover_input=page.locator('#coverUrl')
    cover_input.fill('https://cover.example.invalid/preview.png')
    assert image_calls==[] and cover.locator('img').count()==0
    cover.get_by_role('button',name='پیش‌نمایش کاور اصلی').click()
    cover.locator('.studio-cover-photo').wait_for()
    assert image_calls==[None]
    assert cover.locator('img').evaluate('img=>img.naturalWidth===1')
    cover_input.fill('http://cover.example.invalid/preview.png')
    assert cover.locator('img').count()==0 and cover.locator('button').is_disabled()
    assert image_calls==[None]
    cover_input.fill('https://cover.example.invalid/missing.png')
    cover.locator('button').click()
    cover.get_by_role('status').get_by_text('تصویر باز نشد.',exact=False).wait_for()
    page.locator('#studioTabWrite').click()
    action=page.locator('#submitFromWriting')
    assert action.is_visible() and action.bounding_box()['height']>=44
    assert page.locator('#submitForReview').is_hidden()
    assert page.locator('#publishArticle').is_hidden()
    action.focus()
    page.keyboard.press('Enter')
    page.wait_for_function("reviewWrites.length===1 && document.getElementById('submitFromWriting').hidden")
    assert page.evaluate('reviewWrites')==['in_review']
    assert page.evaluate("document.activeElement.id==='saveState'")
    assert page.locator('#submitForReview').is_hidden()
    browser.close()
assert not errors,errors
print('Article Studio mobile QA PASS: 3-column table, image caption + edit, internal link + unlink, outline, RTL keyboard toolbar, LTR/RTL writing, focus mode, explicit no-referrer cover previews, keyboard submission, SEO counters and explicit copying, custom slug, 320/390/768/1024 viewport, no JavaScript errors')
