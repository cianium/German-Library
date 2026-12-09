"""Offline test of the actual Writer Studio UI, with synthetic RPC results."""
from pathlib import Path
from datetime import datetime, timedelta
from playwright.sync_api import sync_playwright
import re, os, shutil
ROOT=Path(__file__).resolve().parents[1]
html=re.sub(r'<script src="[^"]+"></script>','',(ROOT/'article-studio.html').read_text())
html=html.replace('<link rel="stylesheet" href="assets/styles.css">','<style>'+(ROOT/'assets/styles.css').read_text()+'</style>')
html=html.replace('<link rel="stylesheet" href="assets/article-studio-editorial.css">','<style>'+(ROOT/'assets/article-studio-editorial.css').read_text()+'</style>')
script=(ROOT/'assets/article-studio.js').read_text()
fixture="""
const NativeURL=window.URL;window.URL=class extends NativeURL{constructor(input,base){super(input,base==='null'?'https://local.example/':base)}};
window.calls=[];window.row={id:'99999999-9999-4999-8999-999999999991',author_id:'writer-1',author_name:'QA Writer',slug:'qa-schedule',title:'Deutscher Beispielartikel',excerpt:'Zusammenfassung',body_html:'<p>Ich lese einen neuen Text.</p>',category:'Grammatik',locale:'de',levels:['A1'],skills:[],related_resource_ids:[],tags:[],status:'in_review',revision:4,updated_at:'2026-12-01T10:00:00Z',published_at:null,scheduled_publish_at:null,meta_description:'Beschreibung'};
window.GL={boot:f=>Promise.resolve().then(f)};
window.GLBackend={refreshAuth:async()=>({user:{id:window.testRole==='author'?'writer-1':'editor-1',email:'qa@demo.example',user_metadata:{}},role:window.testRole}),requireStaff:async()=>({allowed:true}),getClient:()=>({
 from:table=>({select(){return this},eq(){return this},order(){return this},limit(){return this},then(resolve){return Promise.resolve({data:table==='articles'?[{...window.row}]:[],error:null}).then(resolve)}}),
 rpc:async(name,params)=>{
  window.calls.push({name,params});
  if(name==='lex_schedule_article'){window.row={...window.row,revision:5,status:'published',scheduled_publish_at:params.p_at,published_at:params.p_at};return {data:{ok:true,revision:5},error:null};}
  if(name==='lex_cancel_article_schedule'){window.row={...window.row,revision:6,status:'needs_changes',scheduled_publish_at:null,published_at:null};return {data:{ok:true,revision:6},error:null};}
  return {error:{message:'Unexpected RPC'}};
 }
})};
"""
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.environ.get('LEXIPFAD_TEST_CHROMIUM') or shutil.which('chromium'),args=['--no-sandbox','--disable-dev-shm-usage'])
    for role in ('author','editor'):
        page=browser.new_page(viewport={'width':390,'height':844})
        page.set_default_timeout(6000)
        errors=[]
        page.on('pageerror',lambda error:errors.append(str(error)))
        page.route('https://**/*',lambda route:route.abort())
        page.set_content(html)
        page.evaluate('(role)=>window.testRole=role',role)
        page.add_script_tag(content=fixture)
        page.add_script_tag(content=script)
        page.locator('[data-edit-id]').click()
        page.locator('#studioTabPublish').click()
        if role=='author':
            assert page.locator('#studioSchedule').is_hidden()
            assert page.locator('#publishArticle').is_hidden()
            assert page.evaluate('calls.length')==0
        else:
            assert page.locator('#studioSchedule').is_visible()
            at=(datetime.now()+timedelta(days=2)).strftime('%Y-%m-%dT%H:%M')
            page.locator('#scheduleAt').fill(at)
            page.locator('#scheduleConfirm').click()
            page.wait_for_function('calls.length===1 && row.status==="published"')
            page.locator('#backToList').wait_for()
            page.locator('#studioTabPublish').click()
            page.locator('#scheduleCancel').wait_for()
            assert page.locator('#publishArticle').is_hidden()
            assert page.evaluate('calls[0].name')=='lex_schedule_article'
            assert page.evaluate('calls[0].params.p_revision')==4
            assert page.evaluate('calls[0].params.p_at')==page.evaluate("(at)=>new Date(at).toISOString()",at)
            page.once('dialog',lambda dialog:dialog.accept())
            page.locator('#scheduleCancel').click()
            page.wait_for_function('calls.length===2 && row.status==="needs_changes"')
            page.locator('#studioTabPublish').click()
            page.wait_for_function('document.querySelector("#studioSchedule").hidden')
            assert page.evaluate('calls[1].name')=='lex_cancel_article_schedule'
            assert page.evaluate('calls[1].params.p_revision')==5
            assert page.locator('#publishArticle').is_visible()
        assert not errors,errors
        page.close()
    browser.close()
print('Article scheduling browser QA PASS: author access denied, local time conversion, revision-bound approval, pending UI, cancellation')
