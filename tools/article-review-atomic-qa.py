"""Offline author submission checks with a mocked persistence boundary; no live writes."""
import os
import re
from pathlib import Path
from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]
HTML = re.sub(r'<script src="[^"]+"></script>', '', (ROOT / 'article-studio.html').read_text())
HTML = HTML.replace('<link rel="stylesheet" href="assets/styles.css">',
                    '<style>' + (ROOT / 'assets/styles.css').read_text() + '</style>')
STUDIO = (ROOT / 'assets' / 'article-studio.js').read_text()
MOCK = """
const NativeURL = window.URL;
window.URL = class extends NativeURL {
  constructor(input, base) { super(input, base === 'null' ? 'https://local.example/' : base); }
};
window.attempts = [];
window.saved = null;
window.failReview = false;
window.GL = {boot: fn => Promise.resolve().then(fn)};
window.GLBackend = {
  refreshAuth: async () => ({user: {id:'fixture-author', email:'fixture@example.test'}, role:'author'}),
  requireStaff: async () => ({allowed:true}),
  getClient: () => ({from(table) {
    let write = null, filters = {};
    return {
      select(){return this}, eq(key,value){filters[key]=value;return this},
      order(){return this}, limit(){return this},
      insert(payload){write={method:'insert',payload};return this},
      update(payload){write={method:'update',payload};return this},
      async single(){return this.maybeSingle()},
      async maybeSingle(){
        if (!write) throw Error('Unexpected non-write');
        attempts.push({method:write.method, status:write.payload.status, filters});
        if (window.failReview) return {data:null,error:new Error('خطای ساختگی ذخیره')};
        if (write.method==='update' && filters.revision!==saved?.revision) return {data:null,error:null};
        saved={...write.payload,id:'fixture-article',revision:(saved?.revision||0)+1,
               updated_at:'2026-12-08T10:00:00Z'};
        return {data:saved,error:null};
      },
      then(resolve) {return Promise.resolve({data:table==='articles'&&saved?[saved]:[],error:null}).then(resolve)}
    };
  }})
};
"""
with sync_playwright() as pw:
    path = os.getenv('LEXIPFAD_TEST_CHROMIUM')
    browser = pw.chromium.launch(**({'executable_path': path} if path else {}))
    for existing in (False, True):
        page = browser.new_page(viewport={'width': 390, 'height': 844})
        page.set_content(HTML, wait_until='domcontentloaded')
        page.add_script_tag(content=MOCK)
        if existing:
            page.evaluate("""saved={id:'fixture-article',title:'Deutsche Grammatik B1', slug:'grammatik-b1',
                author_id:'fixture-author',author_name:'Fixture Author',locale:'de',status:'needs_changes',
                revision:4,updated_at:'2026-12-08T10:00:00Z',excerpt:'Zusammenfassung',body_html:'<p>Ein hilfreicher Einführungstext für Deutschlernende.</p>'}""")
        page.add_script_tag(content=STUDIO)
        if existing:
            page.locator('[data-edit-id]').click()
        else:
            page.locator('#newArticle').click()
            page.locator('#articleTitle').fill('Deutsche Grammatik B1')
            page.locator('#studioTabPublish').click()
            page.locator('#submitForReview').click()
            expect(page.locator('#studioNotice')).to_contain_text('خلاصه را پیش از ارسال')
            assert page.evaluate('attempts.length') == 0
            expect(page.locator('#articleExcerpt')).to_be_focused()
            page.locator('#articleExcerpt').fill('Zusammenfassung')
            page.locator('#articleBody').fill('Ein Einführungstext für Deutschlernende.')
        page.locator('#studioTabPublish').click()
        page.evaluate('failReview=true')
        page.locator('#submitForReview').click()
        expect(page.locator('#studioNotice')).to_contain_text('خطای ساختگی ذخیره')
        assert page.evaluate('attempts.map(row=>row.status)') == ['in_review']
        assert page.evaluate('saved?.status || null') == ('needs_changes' if existing else None)
        page.evaluate('failReview=false;attempts.length=0')
        page.locator('#submitForReview').click()
        expect(page.locator('#studioNotice')).to_contain_text('مقاله برای بررسی ارسال شد')
        # Check past the previous autosave debounce, not only immediately after the click.
        page.wait_for_timeout(1900)
        expected = [{'method': 'update', 'status': 'in_review', 'filters': {'id': 'fixture-article', 'revision': 4}}] if existing else [{'method': 'insert', 'status': 'in_review', 'filters': {}}]
        assert page.evaluate('attempts') == expected
        assert page.evaluate('saved.revision') == (5 if existing else 1)
        page.close()
    page = browser.new_page(viewport={'width': 390, 'height': 844})
    url = 'http://127.0.0.1:19099/article-studio.html'
    page.route('**/*', lambda route: route.fulfill(content_type='text/html', body=HTML)
               if route.request.url == url else route.abort())
    page.add_init_script(MOCK)
    page.on('dialog', lambda dialog: dialog.accept())
    def start_author(account='fixture-author', baseline=None):
        page.goto(url)
        if account != 'fixture-author':
            page.evaluate("id=>{GLBackend.refreshAuth=async()=>({user:{id,email:'second@example.test'},role:'author'})}", account)
        if baseline:
            page.evaluate('record=>{saved=record}', baseline)
        page.add_script_tag(content=STUDIO)
        if baseline:
            page.locator('[data-edit-id]').click()
        else:
            page.locator('#newArticle').click()
    start_author()
    page.locator('#articleTitle').fill('Eine wichtige ungespeicherte Notiz')
    page.locator('#articleBody').fill('Dieser Entwurf bleibt in diesem Tab erhalten.')
    page.locator('#backToList').click()
    page.wait_for_timeout(1900)
    assert page.evaluate('attempts.length') == 0
    start_author('different-author')
    expect(page.locator('#draftRecoveryPanel')).to_be_hidden()
    start_author()
    expect(page.locator('#draftRecoveryPanel')).to_be_visible()
    page.locator('#restoreDraftCopy').click()
    expect(page.locator('#articleTitle')).to_have_value('Eine wichtige ungespeicherte Notiz')
    expect(page.locator('#articleBody')).to_have_text('Dieser Entwurf bleibt in diesem Tab erhalten.')
    page.wait_for_timeout(1900)
    assert page.evaluate('attempts.length') == 0
    page.locator('#saveArticle').click()
    expect(page.locator('#saveState')).to_contain_text('ذخیره شد')
    assert page.evaluate("sessionStorage.getItem('lexipfad:studio-draft:fixture-author:new')") is None
    record={'id':'fixture-article','title':'Gespeicherte Fassung','slug':'gespeichert','author_id':'fixture-author',
            'author_name':'Fixture Author','body_html':'<p>Eine Fassung mit wirklichem Text.</p>','excerpt':'Zusammenfassung',
            'locale':'de','status':'draft','revision':7,'updated_at':'2026-12-08T10:00:00Z'}
    start_author(baseline=record)
    page.locator('#articleBody').fill('Ein weiterer noch nicht gespeicherter Text.')
    page.locator('#backToList').click()
    start_author(baseline={**record,'revision':8,'body_html':'<p>Neue Serverfassung.</p>'})
    expect(page.locator('#draftRecoveryMessage')).to_contain_text('نسخهٔ سرور تغییر کرده است')
    page.locator('#restoreDraftCopy').click()
    expect(page.locator('#articleBody')).to_have_text('Ein weiterer noch nicht gespeicherter Text.')
    page.wait_for_timeout(1900)
    assert page.evaluate('attempts.length') == 0
    page.locator('#saveArticle').click()
    expect(page.locator('#saveState')).to_contain_text('ذخیره شد')
    assert page.evaluate('attempts[0].filters.revision') == 8
    page.close()
    print('Article Studio draft recovery QA PASS: return, account isolation, stale-server warning, no implicit write')
    browser.close()
print('Article Studio review QA PASS: one write, guarded revision, failed attempt unchanged, no late autosave')
