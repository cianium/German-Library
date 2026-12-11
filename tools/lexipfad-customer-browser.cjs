
/* Browser fixture only; run from repo root with Playwright and a local Chromium. */
const assert=require('node:assert/strict'),http=require('node:http'),path=require('node:path'),fs=require('node:fs/promises');
const {chromium}=require(process.env.PLAYWRIGHT_DIR||'playwright');
const root=process.cwd();
const A='11111111-1111-4111-8111-111111111111',B='22222222-2222-4222-8222-222222222222';
const backend=`
window.mockAccount={id:'${A}',email:'qa-a@example.invalid'};
window.mockRole='learner';window.mockError=false;
window.GLBackend={configured:()=>true,demoAllowed:()=>false,hydrate:async()=>{},getStatus:()=>({status:'ready'}),isCloudMode:()=>false,
 currentUser:()=>window.mockAccount,currentRole:()=>window.mockRole,refreshAuth:async()=>({user:window.mockAccount,role:window.mockRole}),
 signOut:async()=>{window.mockAccount=null;document.dispatchEvent(new CustomEvent('gl:auth-changed'));},
 getClient:()=>({from:t=>{if(t!=='profiles')throw Error('wrong scope');return {sel:null,select(){return this;},eq(k,id){if(k!=='id'||id!==window.mockAccount?.id)throw Error('bad scope');return this;},update(v){this.sel=v;return this;},async maybeSingle(){return window.mockError?{error:'fixture'}:{data:{id:window.mockAccount.id,display_name:'QA display name'}};}}}})
};
`;
(async()=>{
 const server=http.createServer(async(req,res)=>{
  try{const u=new URL(req.url,'http://127.0.0.1'),p=path.resolve(root,'.'+u.pathname);if(!p.startsWith(root+path.sep))throw Error();
   const mime={'.html':'text/html;charset=utf-8','.css':'text/css','.js':'application/javascript','.png':'image/png','.woff2':'font/woff2'};
   res.setHeader('content-type',mime[path.extname(p)]||'application/octet-stream');res.end(await fs.readFile(p));
  }catch{res.statusCode=404;res.end();}
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const origin='http://127.0.0.1:'+server.address().port;
 const browser=await chromium.launch({executablePath:process.env.LEXIPFAD_TEST_CHROMIUM||undefined,args:['--no-sandbox']});
 try{
 for(const width of [320,390,1360]){
  const context=await browser.newContext({viewport:{width,height:844},reducedMotion:'reduce'}),p=await context.newPage();
  await context.addInitScript(()=>localStorage.setItem('lexipfad_language','fa'));
  const errors=[];p.on('pageerror',e=>errors.push(e.message));p.on('dialog',d=>void d.dismiss());
  const layout=async()=>assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),'no horizontal overflow at '+width);
  const qs=['reading','reading','listening','listening'].map((skill,i)=>({id:'fq'+i,question:'Diagnostic fixture '+(i+1),skill,options:['Option A','Option B','Option C','Option D'],...(skill==='reading'?{passage:'Synthetic QA only.'}:{audio:'/assets/placement/example.mp3'})}));
  let first=true,scoreFail=true;
  await context.route('**/*',async r=>{
    const url=new URL(r.request().url());if(url.origin!==origin)return r.abort();
    if(url.pathname==='/assets/backend.js')return r.fulfill({contentType:'text/javascript',body:backend});
    if(url.pathname==='/api/placement'){
     const payload=r.request().postDataJSON();
     if(!payload&&first){first=false;return r.fulfill({status:503,json:{error:'fixture'}});}
     if(!payload)return r.fulfill({json:{enabled:true,levels:['A1']}});
     if(payload.action==='start')return r.fulfill({json:{attempt:'fixture-attempt',level:'A1',questions:qs}});
     assert.equal(payload.action,'score');assert.equal(Object.keys(payload.answers).length,4);
     if(scoreFail){scoreFail=false;return r.fulfill({status:503,json:{error:'fixture'}});}
     return r.fulfill({json:{testedLevel:'A1',results:{reading:{correct:2,total:2},listening:{correct:1,total:2}}}});
    }
    return r.continue();
  });
  const switchTo=async (id,err=false)=>p.evaluate(({id,err})=>{window.mockError=err;window.mockAccount={id,email:'qa-b@example.invalid'};document.dispatchEvent(new CustomEvent('gl:auth-changed'));},{id,err});
  await p.goto(origin+'/profile.html');await p.locator('#profileDisplayName').waitFor();
  assert.equal(await p.locator('#profileWeeklyGoal').isVisible(),false);
  assert.equal(await p.evaluate(()=>LexPractice.configure(true,'C1',3)),true);
  assert.equal(await p.evaluate(()=>LexPractice.toggle('completed','qa-goal')),true);
  assert.equal(await p.locator('#profileWeeklyMeter').getAttribute('value'),'1');
  assert.match(await p.locator('#profileWeeklyLabel').textContent(),/۱ از ۳/);
  await p.locator('#profileDisplayName').fill('نام ذخیره‌نشده');
  await p.evaluate(()=>document.dispatchEvent(new CustomEvent('gl:auth-changed')));
  assert.equal(await p.locator('#profileDisplayName').inputValue(),'نام ذخیره‌نشده');await layout();
  await switchTo(B,true);await p.locator('#profileRetry').waitFor();assert.equal(await p.locator('#profileWeeklyGoal').isVisible(),false);assert.equal(await p.locator('#profileName').isVisible(),false);assert.equal(await p.locator('#profileLogout').isVisible(),true);assert.equal(await p.locator('#profileEmail').textContent(),'qa-b@example.invalid');
  await p.locator('#profileLogout').click();await p.locator('#profileGuest a').first().waitFor();
  await p.goto(origin+'/practice.html');await p.locator('#practiceFields').waitFor();
  await p.locator('input[name=enabled]').check();await p.locator('#practiceSettings select[name=level]').selectOption('B1');
  await p.evaluate(()=>document.dispatchEvent(new CustomEvent('gl:auth-changed')));
  assert.equal(await p.locator('#practiceSettings select[name=level]').inputValue(),'B1');await p.locator('#practiceSettings button[type=submit]').click();await p.locator('#practiceSummary').waitFor();
  await switchTo(B);assert.equal(await p.locator('#practiceSummary').isVisible(),false);await layout();
  await p.goto(origin+'/placement.html');await p.locator('#placementRetry').click();await p.locator('#placementStart button').click();
  assert.equal(await p.getByRole('group',{name:/Diagnostic fixture/}).count(),4);await layout();
  await p.locator('input[name=fq0]').first().check();assert.match(await p.locator('#placementAnswered').textContent(),/۱/);
  await p.locator('#placementCancel').click();assert.equal(await p.locator('#placementAttempt').isVisible(),true);
  for(let i=1;i<4;i++)await p.locator('input[name=fq'+i+']').first().check();
  await p.locator('#placementAttempt button[type=submit]').click();await p.getByText('پاسخ‌ها هنوز اینجا هستند',{exact:false}).waitFor();assert.equal(await p.locator('input:checked').count(),4);
  await p.locator('#placementAttempt button[type=submit]').click();await p.locator('#placementResult').waitFor();
  assert.equal(await p.evaluate(()=>document.activeElement?.id),'placementResult');
  await p.locator('#placementRestart').click();assert.equal(await p.evaluate(()=>document.activeElement?.id),'placementLevel');
  assert.deepEqual(errors,[]);await context.close();console.log('PASS profile/practice/placement at '+width+'px');
 }
 }finally{await browser.close();server.close();}
})().catch(err=>{console.error(err);process.exit(1);});
