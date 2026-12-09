"""Browser fixtures for author request + in-app invitations. No network or provider writes."""
from os import environ
from pathlib import Path
from playwright.sync_api import sync_playwright
import re
import shutil

ROOT=Path(__file__).resolve().parents[1]
html=re.sub(r'<script src="[^"]+"></script>','',(ROOT/'author-request.html').read_text())
css=(ROOT/'assets/styles.css').read_text()
fixture="""
session={id:'fixture-user',user_metadata:{}};
window.GL={boot:f=>Promise.resolve().then(f)};
window.GLBackend={configured:()=>true,refreshAuth:async()=>({user:session,role:'learner'}),getClient:()=>({
  from:table=>({select(){return this},eq(){return this},order(){return this},limit(){return this},maybeSingle(){return this},then(done){
    const data=table==='profiles'?{display_name:'Testname'}:table==='author_invitations'&&window.invite?
      [{id:'invite-only-fixture',status:'pending',expires_at:new Date(Date.now()+3600000).toISOString()}]:[];
    return Promise.resolve({data,error:null}).then(done);
  }}),
  rpc:async(name,params)=>{
    window.calls.push({name,params});
    if (window.fail) return {error:{message:'not for rendering'}};
    return {data:{ok:true,status:name.startsWith('accept_')?'accepted':'pending'}};
  }
})};
"""
script=(ROOT/'assets/page-author-request.js').read_text()
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=environ.get('LEXIPFAD_TEST_CHROMIUM') or shutil.which('chromium'),args=['--no-sandbox'])
    for german,invite in [(True,False),(False,True)]:
        page=browser.new_page(viewport={'width':320,'height':750})
        page.route('**/*',lambda route:route.abort())
        errors=[]
        page.on('pageerror',lambda error:errors.append(str(error)))
        page.set_content(html)
        page.add_style_tag(content=css)
        page.evaluate('''([de,invite])=>{
            window.invite=invite;window.calls=[];window.LexLocale={t:(fa,german)=>de?german:fa,isGerman:de};
            document.documentElement.lang=de?'de':'fa';document.documentElement.dir=de?'ltr':'rtl';
            for(const el of document.querySelectorAll(de?'[data-de]':'[data-fa]'))el.textContent=el.getAttribute(de?'data-de':'data-fa')
        }''',[german,invite])
        page.add_script_tag(content=fixture)
        page.add_script_tag(content=script)
        page.locator('#requestForm').wait_for()
        assert page.locator('#displayName').input_value()=='Testname'
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+1')
        if invite:
            page.locator('#authorInviteActions button').click()
            page.get_by_text('دعوت پذیرفته شد.',exact=False).wait_for()
            assert page.evaluate('calls[0]')=={'name':'accept_author_invitation','params':{'invitation_id':'invite-only-fixture'}}
            assert page.locator('#requestNotice a').get_attribute('href')=='article-studio.html'
            assert page.locator('#requestForm').is_hidden()
        else:
            body=page.locator('#applicationMessage')
            body.fill('Ich möchte einen praktischen Artikel über deutschsprachige Podcasts schreiben.')
            page.evaluate('window.fail=true')
            page.locator('#requestForm button').click()
            page.get_by_text('Das Senden ist fehlgeschlagen.',exact=False).wait_for()
            assert body.input_value().startswith('Ich möchte')
            assert page.locator('#requestNotice').evaluate('(el)=>document.activeElement===el')
            page.evaluate('window.fail=false')
            page.locator('#requestForm button').click()
            page.get_by_text('Deine Bewerbung wurde gesendet',exact=False).wait_for()
            assert page.evaluate('calls[1].name')=='submit_author_application'
            assert set(page.evaluate('Object.keys(calls[1].params)'))=={'display_name','application_message'}
        assert not errors,errors
        page.close()
    browser.close()
print('Author request browser PASS: German apply/error/retry, Persian invite/accept, mobile, no provider calls')
