"""Offline browser tests of the real quiz editor and learner script."""
from pathlib import Path
from playwright.sync_api import sync_playwright
import re, os, shutil
ROOT=Path(__file__).resolve().parents[1]
html=re.sub(r'<script src="[^"]+"></script>','',(ROOT/'article-studio.html').read_text())
for css in ('styles.css','article-studio-editorial.css'):
    html=html.replace('<link rel="stylesheet" href="assets/'+css+'">','<style>'+(ROOT/'assets'/css).read_text()+'</style>')
fixture="""
const NativeURL=window.URL;window.URL=class extends NativeURL{constructor(input,base){super(input,base==='null'?'https://local.example/':base)}};
window.calls=[];window.draft=null;
window.row={id:'99999999-9999-4999-8999-999999999991',author_id:'writer-1',author_name:'QA Writer',slug:'qa-quiz',title:'Deutscher Beispielartikel',excerpt:'Zusammenfassung',body_html:'<p>Ich lese einen neuen Text.</p>',category:'Grammatik',locale:'de',levels:['A1'],skills:[],related_resource_ids:[],tags:[],status:'published',revision:4,updated_at:'2026-12-01T10:00:00Z',published_at:'2026-12-01T10:00:00Z',meta_description:'Beschreibung'};
window.GL={boot:f=>Promise.resolve().then(f)};
window.GLBackend={refreshAuth:async()=>({user:{id:window.testRole==='author'?'writer-1':'editor-1',email:'qa@demo.example',user_metadata:{}},role:window.testRole}),requireStaff:async()=>({allowed:true}),getClient:()=>({
 from:table=>({select(){return this},eq(){return this},order(){return this},limit(){return this},insert(v){if(table!=='lex_article_quiz_drafts')throw Error('wrong table');window.draft={questions:v.questions,revision:1};return this},async maybeSingle(){return {data:window.draft,error:null}},then(resolve){return Promise.resolve({data:table==='articles'?[{...window.row}]:[],error:null}).then(resolve)}}),
 rpc:async(name,params)=>{window.calls.push({name,params});return {data:{ok:true},error:null}}
})};
"""
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.environ.get('LEXIPFAD_TEST_CHROMIUM') or shutil.which('chromium'),args=['--no-sandbox','--disable-dev-shm-usage'])
    for role in ('author','editor'):
        page=browser.new_page(viewport={'width':390,'height':844})
        page.set_default_timeout(6000)
        page.route('https://**/*',lambda route:route.abort())
        errors=[]
        page.on('pageerror',lambda error:errors.append(str(error)))
        page.set_content(html)
        page.evaluate('(role)=>window.testRole=role',role)
        page.add_script_tag(content=fixture)
        page.add_script_tag(content=(ROOT/'assets/article-quiz-editor.js').read_text())
        page.add_script_tag(content=(ROOT/'assets/article-studio.js').read_text())
        page.locator('[data-edit-id]').click()
        page.locator('#quizDraftLoad').click()
        page.locator('#quizDraftAdd').click()
        page.locator('[data-quiz-prompt]').fill('Was bedeutet Haus?')
        page.locator('[data-quiz-option="0"]').fill('Baum')
        page.locator('[data-quiz-option="1"]').fill('Gebäude')
        page.locator('[data-quiz-answer]').select_option('1')
        page.locator('#quizDraftSave').click()
        page.wait_for_function('draft?.revision===1 && !LexQuizEditor.busy()')
        assert page.evaluate('draft.questions')==[{'prompt':'Was bedeutet Haus?','options':['Baum','Gebäude'],'answer':1}]
        assert 'Gebäude' not in page.locator('#articleBody').inner_html()
        if role=='author':
            assert page.locator('#quizDraftApprove').is_hidden()
            assert page.evaluate('calls.length')==0
        else:
            page.once('dialog',lambda dialog:dialog.accept())
            page.locator('#quizDraftApprove').click()
            page.wait_for_function('calls.length===1 && !LexQuizEditor.busy()')
            assert page.evaluate('calls[0]')=={'name':'lex_approve_article_quiz','params':{'p_article':'99999999-9999-4999-8999-999999999991','p_article_revision':4,'p_draft_revision':1}}
        assert not errors,errors
        page.close()
    page=browser.new_page()
    page.set_content('<html lang="de"><section id="lexArticleQuiz" data-article-id="article-1" data-version="version-1"><button id="lexQuizLoad">Laden</button><form id="lexQuizForm" hidden><div id="lexQuizQuestions"></div><button type="submit">Senden</button></form><p id="lexQuizStatus"></p></section></html>')
    page.add_script_tag(content="""
window.calls=[];window.token='fixture-a';window.LexWordAuth={getAccessToken:async()=>window.token};
window.fetch=async(url,opts)=>{const body=JSON.parse(opts.body);calls.push({body,auth:opts.headers.Authorization});return {ok:true,json:async()=>({data:body.action==='article-quiz-get'?{available:true,quizId:'quiz-1',questions:[{prompt:'Was bedeutet Haus?',options:['Baum','Gebäude']}]}:{completed:true,correct:1,total:1}})}};
""")
    page.add_script_tag(content=(ROOT/'assets/article-quiz.js').read_text())
    assert page.evaluate('calls.length')==0
    page.locator('#lexQuizLoad').click()
    page.locator('input[value="1"]').check()
    page.once('dialog',lambda dialog:dialog.accept())
    page.locator('#lexQuizForm button').click()
    page.wait_for_function('document.querySelector("#lexQuizStatus").textContent==="Ergebnis: 1 / 1"')
    assert page.evaluate('calls[1].body')=={'action':'article-quiz-submit','quizId':'quiz-1','answers':[1]}
    assert page.evaluate('calls[1].auth')=='Bearer fixture-a'
    page.evaluate("window.token='fixture-b';document.dispatchEvent(new Event('gl:auth-changed'))")
    assert page.locator('#lexQuizForm').is_hidden()
    assert page.locator('#lexQuizStatus').inner_text()==''
    browser.close()
print('Graded article quiz browser QA PASS: draft editor, role gate, exact revisions, explicit load and submit, score and account reset')
