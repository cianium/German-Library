/* Local browser checks: never creates an actual invitation/account/email. */
const assert=require('node:assert/strict'),http=require('node:http'),path=require('node:path'),fs=require('node:fs/promises');
const {chromium}=require(process.env.PLAYWRIGHT_DIR||'playwright');
const root=path.join(__dirname,'..',process.env.LEX_ADMIN_AUTHORS_ROOT||'.');
const self='11111111-1111-4111-8111-111111111111',user='22222222-2222-4222-8222-222222222222',
 req='33333333-3333-4333-8333-333333333333',inv='44444444-4444-4444-8444-444444444444';
const fixture=role=>`
window.authorRole=${JSON.stringify(role)};window.authorOps=[];window.authorReads=0;window.scenario='normal';
let requested=true,invited=false;
const from=table=>{
 if(window.authorRole!=='admin')throw Error('unauthorized read');
 window.authorReads++;
 return {select(){return this},eq(){return this},order(){return this},limit(){return this},abortSignal:async()=>{
 if(window.scenario==='missing'&&table==='author_invitations')return {error:{code:'PGRST205'}};
 if(window.scenario==='delay')await new Promise(r=>setTimeout(r,200));
 if(table==='profiles')return {data:[{id:'${user}',role:'learner',display_name:'حساب آزمایشی'}]};
 if(table==='author_requests')return {data:(requested||window.scenario==='fresh-request')?[{id:'${req}',user_id:'${user}',message:'<script>نمونه آزمایشی</script>',created_at:new Date().toISOString()}]:[]};
 if(table==='author_invitations')return {data:invited?[{id:'${inv}',user_id:'${user}',status:'pending',expires_at:new Date(Date.now()+3600000).toISOString()}]:[]};
 throw Error(table);
 }};
};
window.GLBackend={hydrate:async()=>{},getStatus:()=>({status:'ready'}),isCloudMode:()=>true,isStaff:()=>['admin','editor','author'].includes(window.authorRole),
 requireStaff:async()=>({allowed:['admin','editor','author','demo'].includes(window.authorRole),demo:window.authorRole==='demo',role:window.authorRole,reason:'role'}),
 currentUser:()=>window.authorRole==='guest'?null:{id:'${self}'},currentRole:()=>window.authorRole,
 getClient:()=>({from,rpc:async(name,params)=>{
   if(window.authorRole!=='admin')throw Error('unauthorized write');
   window.authorOps.push([name,params]);
   if(window.scenario==='failure')return {error:{message:'do not expose'}};
   await new Promise(r=>setTimeout(r,80));
   if(name==='admin_create_author_invitation')invited=true;
   else if(name==='admin_revoke_author_invitation')invited=false;
   else if(name==='admin_review_author_request'){requested=false;if(window.scenario==='fresh-request')window.scenario='normal';}
   else if(name!=='admin_set_author')throw Error(name);
   return {data:{ok:true}};
 }})
};`;
(async()=>{
 const server=http.createServer(async(req,res)=>{
  try{const u=new URL(req.url,'http://127.0.0.1'),p=path.resolve(root,'.'+u.pathname);if(!p.startsWith(path.resolve(root)+path.sep))throw Error();
   const mime={'.html':'text/html;charset=utf-8','.css':'text/css','.js':'application/javascript','.png':'image/png','.woff2':'font/woff2'};
   res.setHeader('content-type',mime[path.extname(p)]||'application/octet-stream');res.end(await fs.readFile(p));
  }catch{res.statusCode=404;res.end();}
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const origin='http://127.0.0.1:'+server.address().port;
 const browser=await chromium.launch({executablePath:process.env.LEXIPFAD_TEST_CHROMIUM||undefined,args:['--no-sandbox']});
 try{
 for(const role of ['guest','learner','editor','author','demo','admin']){
  for(const width of role==='admin'?[320,390,1440]:[390]){
   const context=await browser.newContext({viewport:{width,height:844},reducedMotion:'reduce'}),p=await context.newPage(),errors=[];
   p.on('pageerror',e=>errors.push(e.message));
   await context.route('**/*',async r=>{
    const url=new URL(r.request().url());if(url.origin!==origin)return r.abort();
    if(url.pathname==='/assets/backend.js')return r.fulfill({contentType:'text/javascript',body:fixture(role)});
    return r.continue();
   });
   await p.goto(origin+'/admin.html');
   if(['guest','learner','author'].includes(role))await p.locator('#accessSlot h3').waitFor();
   else await p.locator('#adminApp').waitFor();
   if(width===1440){
     const tab=p.getByRole('tab',{name:'نمای کلی'});
     await tab.focus();await p.keyboard.press('End');
     const toolsTab=p.getByRole('tab',{name:'ابزارها'});
     assert.equal(await toolsTab.getAttribute('aria-selected'),'true');
     assert.equal(await toolsTab.evaluate(node=>node===document.activeElement),true);
     assert.equal(await p.getByRole('tabpanel',{name:'ابزارها'}).isVisible(),true);
     await p.getByText('هر نقش چه دسترسی‌ای دارد؟').click();
     await p.getByText(/نقش مستقل «مدیر ارشد»/).waitFor();
     await toolsTab.focus();await p.keyboard.press('ArrowRight');
     assert.equal(await p.getByRole('tab',{name:'سطوح'}).getAttribute('aria-selected'),'true');
     await p.keyboard.press('Home');
     assert.equal(await tab.getAttribute('aria-selected'),'true');
     await p.reload();await p.locator('#adminApp').waitFor();
   }
   const quick=p.locator('[data-quick=authors]');
   assert.equal(await quick.isVisible(),role==='admin');
   if(role!=='admin'){
     await quick.evaluate(e=>e.click());
     assert.equal(await p.locator('#roleManagement').isVisible(),false);
     assert.equal(await p.evaluate(()=>authorReads),0);
     assert.equal(await p.evaluate(()=>authorOps.length),0);
     if(role==='author'){
       await p.locator('#accessSlot a[href="article-studio.html"]').waitFor();
       assert.equal(await p.locator('#adminApp').isVisible(),false);
     }
   } else{
    assert.equal(await p.evaluate(()=>authorReads),0);
    await quick.click();
    await p.locator('#authorRequestsList article').waitFor();
    assert.equal(await p.locator('#authorRequestsList script').count(),0);
    assert.match(await p.locator('#authorRequestsList').textContent(),/نمونه آزمایشی/);
    await p.locator('#inviteAuthor').click();
    assert.match(await p.locator('#roleActionStatus').textContent(),/شناسه/);
    await p.locator('#roleManagement details summary').click();
    await p.getByRole('button',{name:'انتخاب حساب'}).click();
    assert.equal(await p.locator('#roleUserId').inputValue(),user);
    await p.locator('#inviteAuthor').click();await p.locator('#authorConfirmDialog[open]').waitFor();
    await p.keyboard.press('Escape');await p.locator('#authorConfirmDialog').waitFor({state:'hidden'});
    assert.equal(await p.evaluate(()=>authorOps.length),0);
    await p.locator('#inviteAuthor').click();
    await p.locator('#authorConfirmSubmit').evaluate(e=>{e.click();e.click();});
    await p.locator('#authorInvitationsList article').waitFor();
    assert.deepEqual(await p.evaluate(()=>authorOps),[['admin_create_author_invitation',{target_user_id:user}]]);
    assert.match(await p.locator('#roleActionStatus').textContent(),/ثبت شد/);
    assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),true);
    await p.locator('#authorInvitationsList button').click();await p.locator('#authorConfirmSubmit').click();
    await p.getByText('دعوتی ثبت نشده است.',{exact:true}).waitFor();
    assert.deepEqual(await p.evaluate(()=>authorOps.at(-1)),['admin_revoke_author_invitation',{invitation_id:inv}]);
    await p.locator('#authorRequestsList button').filter({hasText:'رد'}).click();
    await p.locator('#authorReviewNote').fill('یادداشت آزمایشی');
    await p.evaluate(()=>window.scenario='failure');await p.locator('#authorConfirmSubmit').click();
    await p.getByText(/ثبت انجام نشد/).waitFor();
    assert.doesNotMatch(await p.locator('#authorConfirmStatus').textContent(),/do not expose/);
    assert.equal(await p.locator('#authorReviewNote').inputValue(),'یادداشت آزمایشی');
    await p.evaluate(()=>window.scenario='normal');await p.locator('#authorConfirmSubmit').click();
    await p.getByText('درخواست در انتظار وجود ندارد.',{exact:true}).waitFor();
    assert.deepEqual(await p.evaluate(()=>authorOps.at(-1)),['admin_review_author_request',{request_id:req,approve:false,response:'یادداشت آزمایشی'}]);
    await p.evaluate(()=>window.scenario='fresh-request');await p.locator('#refreshAuthors').click();
    await p.locator('#authorRequestsList button').filter({hasText:'تأیید'}).click();
    await p.locator('#authorConfirmSubmit').click();
    await p.getByText('درخواست در انتظار وجود ندارد.',{exact:true}).waitFor();
    assert.deepEqual(await p.evaluate(()=>authorOps.at(-1)),['admin_review_author_request',{request_id:req,approve:true,response:''}]);
    await p.evaluate(()=>window.scenario='missing');
    await p.locator('#refreshAuthors').click();
    await p.getByText('زیرساخت دعوت روی این محیط نصب نیست.',{exact:true}).waitFor();
    await p.evaluate(()=>window.scenario='delay');
    await p.locator('#refreshAuthors').click();
    await p.evaluate(()=>{window.authorRole='editor';document.dispatchEvent(new CustomEvent('gl:auth-changed'));});
    assert.equal(await p.locator('#roleManagement').isVisible(),false);
    assert.equal(await p.locator('#roleUsersList article').count(),0);
    assert.equal(await quick.isVisible(),false);
   }
   assert.deepEqual(errors,[]);await context.close();console.log('PASS '+role+' at '+width+'px');
  }
 }
 }finally{await browser.close();server.close();}
})().catch(err=>{console.error(err);process.exit(1);});
