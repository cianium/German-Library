/* Local only. Browser UI uses a fake Supabase response; no real user, mail, or account creation. */
const assert=require('node:assert/strict');
const path=require('node:path');
const fs=require('node:fs/promises');
const http=require('node:http');
const {execFileSync}=require('node:child_process');
const {chromium}=require(process.env.PLAYWRIGHT_DIR||'playwright');
const root=path.resolve(__dirname,'../dist');
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.png':'image/png','.woff2':'font/woff2'};
const mock=`
(()=>{
 const u={id:'fixture-learner',email:'qa@example.test',user_metadata:{full_name:'نام اولیه'}};
 const nameKey='qa-name',loginKey='qa-auth';
 const current=()=>window.roadmapTestUser|| (sessionStorage.getItem(loginKey)?u:null);
 const role=()=>sessionStorage.getItem(loginKey)||'guest';
 const changed=()=>document.dispatchEvent(new CustomEvent('gl:auth-changed'));
 const profile={
  select(){return this},eq(k,id){if(k!=='id'||id!==u.id)throw Error('wrong account scope');return this},
  update(v){if(Object.keys(v).join()!=='display_name')throw Error('unexpected update');sessionStorage.setItem(nameKey,v.display_name);return this},
  async maybeSingle(){return {data:{id:u.id,display_name:sessionStorage.getItem(nameKey)||null},error:null}}
 };
 window.GLBackend={
  hydrate:async()=>{},getStatus:()=>({status:'ready'}),isCloudMode:()=>false,configured:()=>true,demoAllowed:()=>false,
  currentUser:current,currentRole:role,isStaff:()=>['admin','editor','author'].includes(role()),
  refreshAuth:async()=>({user:current(),role:role()}),
  getClient:()=>({from:t=>{if(t!=='profiles')throw Error('unexpected table');return profile}}),
  signIn:async email=>{if(email==='invalid@example.test')throw Error('invalid credentials');sessionStorage.setItem(loginKey,email==='staff@example.test'?'author':email==='admin@example.test'?'admin':'learner');return {user:u,role:role()}},
  signUp:async()=>{sessionStorage.setItem(loginKey,'learner');return {session:{},user:u}},
  signOut:async()=>{sessionStorage.removeItem(loginKey);changed()},
  requireStaff:async()=>({allowed:false,reason:current()?'role':'login',role:role()})
 };
})();
`;
const epub=execFileSync('python3',['-c',`import sys,zipfile,io
f=io.BytesIO()
with zipfile.ZipFile(f,'w',compression=zipfile.ZIP_DEFLATED) as z:
 z.writestr('mimetype','application/epub+zip',compress_type=zipfile.ZIP_STORED)
 z.writestr('META-INF/container.xml','<container xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="Book/chapters.opf"/></rootfiles></container>')
 z.writestr('Book/chapters.opf','<package xmlns="http://www.idpf.org/2007/opf"><metadata><title>EPUB Prüfung</title></metadata><manifest><item id="a" href="c1.xhtml" media-type="application/xhtml+xml"/><item id="b" href="c2.xhtml" media-type="application/xhtml+xml"/></manifest><spine><itemref idref="a"/><itemref idref="b"/></spine></package>')
 z.writestr('Book/c1.xhtml','<html xmlns="http://www.w3.org/1999/xhtml"><body><p>Ich lese in der Bibliothek.</p><script>EXCLUDED_MARKUP_MARKER</script><img src="https://do-not-load.example/image.png"/></body></html>')
 z.writestr('Book/c2.xhtml','<html xmlns="http://www.w3.org/1999/xhtml"><body><p>Kapitel zwei ist hier.</p></body></html>')
sys.stdout.buffer.write(f.getvalue())
`]);
(async()=>{
 const server=http.createServer(async(req,res)=>{
  try{
   const url=new URL(req.url,'http://127.0.0.1'), rel=url.pathname==='/'?'/index.html':decodeURIComponent(url.pathname);
   const full=path.resolve(root,'.'+rel);
   if(!full.startsWith(root+path.sep))throw Error('outside test root');
   res.setHeader('content-type',types[path.extname(full)]||'application/octet-stream');
   res.end(await fs.readFile(full));
  }catch{res.statusCode=404;res.end('Not found');}
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const origin='http://127.0.0.1:'+server.address().port;
 const browser=await chromium.launch({executablePath:process.env.LEXIPFAD_TEST_CHROMIUM||undefined,args:['--no-sandbox']});
 try{
  const c=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce'});
  await c.addCookies([{name:'lexipfad_language',value:'fa',url:origin}]);
  const browserErrors=[],external=[];
  await c.route('**/*',route=>{
   const url=new URL(route.request().url());
   if(url.origin!==origin){external.push(url.href);return route.abort();}
   if(url.pathname==='/assets/backend.js')return route.fulfill({contentType:'text/javascript',body:mock});
   return route.continue();
  });
  const fixtures=[['Film','Fixture Film'],['Series','Fixture Series'],['Cartoon','Fixture Cartoon'],['Podcast','Fixture Podcast'],['Music','Fixture Music']];
  await c.route('**/data/content.js',async route=>{
   const r=await route.fetch();
   const rows=fixtures.map(([type,title],i)=>({id:'fixture-'+i,title,type,description:'QA',collection:'media',level:'',courseId:'',skill:'Hören',priority:'recommended',provider:'QA',url:'https://example.test/entry',status:'published',order:i+1}));
   await route.fulfill({response:r,body:await r.text()+'\nwindow.GERMAN_LIBRARY_CONTENT.resources.push(...'+JSON.stringify(rows)+');'});
  });
  const p=await c.newPage();p.setDefaultTimeout(7500);p.on('pageerror',e=>browserErrors.push(e.message));
  const content=()=>p.locator('#mediaShelves .resource-card h3').allTextContents();
  for(const width of [320,390,768,1440]){
   await p.setViewportSize({width,height:844});
   for(const route of ['/','/levels.html','/level.html?level=B1','/books.html','/media.html?mode=watch','/media.html?mode=listen','/roadmap.html','/resources.html','/special.html','/course.html','/resource.html','/login.html','/signup.html','/reset-password.html','/profile.html','/reader.html','/admin.html','/article-studio.html','/author-request.html']){
    assert.equal((await p.goto(origin+route,{waitUntil:'domcontentloaded'})).status(),200,route);
    await p.locator('main').waitFor();
    assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),`${route} overflows at ${width}`);
   }
  }
  await p.setViewportSize({width:390,height:844});
  await p.goto(origin+'/levels.html');
  await p.locator('#levelsPageGrid a').first().waitFor();
  assert.equal(await p.locator('#levelsPageGrid a[href*=C2]').count(),1);
  await p.goto(origin+'/level.html?level=C2');
  await p.locator('#skillGrid .skill-card').first().waitFor();
  assert.equal(await p.locator('#levelEmpty').isVisible(),false);
  assert.equal(await p.locator('#levelArticleLink').getAttribute('href'),'articles?level=C2');
  await p.goto(origin+'/roadmap.html?level=C2');
  await p.waitForFunction(()=>document.querySelector('#pathLevel').textContent==='C2');
  assert.equal(await p.locator('#levelSwitcher a[href*=C2]').count(),1);
  await p.locator('#rmPath input[type=checkbox]').first().waitFor();
  assert.equal(await p.locator('#rmEmpty').isVisible(),false);
  const emptyC2=async route=>{const response=await route.fetch();await route.fulfill({response,body:await response.text()+'\nwindow.GERMAN_LIBRARY_CONTENT.resources=window.GERMAN_LIBRARY_CONTENT.resources.filter(x=>x.level!=="C2");window.GERMAN_LIBRARY_CONTENT.courses=window.GERMAN_LIBRARY_CONTENT.courses.filter(x=>x.level!=="C2");'});};
  await c.route('**/data/content.js',emptyC2);
  await p.goto(origin+'/level.html?level=C2');await p.locator('#levelEmpty').waitFor();
  await p.goto(origin+'/roadmap.html?level=C2');await p.locator('#rmEmpty').waitFor();
  assert.equal(await p.locator('#pathLevel').textContent(),'C2');
  await c.unroute('**/data/content.js',emptyC2);
  await p.locator('#levelSwitcher a[data-level=A1]').click();
  const firstStep=p.locator('#rmPath input[type=checkbox]').first();
  await firstStep.check();
  const swapTo=async(id)=>p.evaluate(id=>{window.roadmapTestUser=id?{id}:null;document.dispatchEvent(new CustomEvent('gl:auth-changed'));},id);
  await swapTo('11111111-1111-4111-8111-111111111111');assert.equal(await firstStep.isChecked(),false);
  await firstStep.check();
  await swapTo('22222222-2222-4222-8222-222222222222');assert.equal(await firstStep.isChecked(),false);
  await swapTo('11111111-1111-4111-8111-111111111111');assert.equal(await firstStep.isChecked(),true);
  await swapTo(null);assert.equal(await firstStep.isChecked(),true);
  await p.goto(origin+'/');
  const nav=p.locator('.mobile-bottom-nav');
  assert.deepEqual(await nav.locator('a').allTextContents(),['یادگیری','تماشا','شنیدن','کتابخانه','دستیار']);
  await nav.getByRole('link',{name:'کتابخانه'}).click();
  await p.locator('.library-media-shortcuts a[href="media.html?mode=watch"]').click();
  await p.getByRole('heading',{name:'تماشا به آلمانی'}).waitFor();
  assert.deepEqual(await content(),['Fixture Film','Fixture Series','Fixture Cartoon']);
  assert.equal(await nav.getByRole('link',{name:'تماشا'}).getAttribute('aria-current'),'page');
  await p.getByRole('button',{name:'کارتون'}).click(); assert.deepEqual(await content(),['Fixture Cartoon']);
  await nav.getByRole('link',{name:'کتابخانه'}).click();
  await p.locator('.library-media-shortcuts a[href="media.html?mode=listen"]').click();
  await p.getByRole('heading',{name:'شنیدن به آلمانی'}).waitFor();
  assert.deepEqual(await content(),['Fixture Podcast','Fixture Music']);
  await p.getByRole('button',{name:'آهنگ'}).click();assert.deepEqual(await content(),['Fixture Music']);
  await nav.getByRole('link',{name:'کتابخانه'}).click();await p.locator('#booksShelves .neo-card').first().waitFor();
  await p.locator('details.mobile-menu summary').click();await p.locator('nav.mobile-menu-panel').getByRole('link',{name:'پروفایل'}).click();await p.getByRole('link',{name:'ورود به حساب',exact:true}).click();
  await p.locator('#email').fill('qa@example.test');await p.locator('#password').fill('fixture-password');
  await p.getByRole('button',{name:'ورود',exact:true}).click();await p.waitForURL('**/profile.html');
  await p.waitForFunction(()=>document.getElementById('profileEmail').textContent==='qa@example.test');
  assert.equal(await p.locator('#profileDisplayName').inputValue(),'نام اولیه');
  await p.locator('#profileDisplayName').fill('زبان‌آموز QA');await p.getByRole('button',{name:'ذخیرهٔ نام'}).click();
  await p.getByText('نام نمایشی ذخیره شد.').waitFor();
  assert.equal(await p.locator('#profileWorkspace').isVisible(),false);
  // A signed-in learner is still denied when navigating straight to the admin panel.
  await p.goto(origin+'/admin.html');await p.getByText('این حساب دسترسی مدیریتی ندارد.').waitFor();
  assert.equal(await p.locator('#adminApp').isVisible(),false);
  await p.goto(origin+'/profile.html');
  await p.getByRole('button',{name:'خروج از حساب'}).click();await p.getByText('وارد حساب نشده‌ای.').waitFor();
  // Staff sign-in must not take an ineligible account to an unrelated page.
  for(const email of ['qa@example.test','staff@example.test']){
    await p.goto(origin+'/login.html?next=admin.html');
    await p.getByRole('heading',{name:'ورود به فضای کاری',exact:true}).waitFor();
    assert.equal(await p.locator('[data-login-signup]').isVisible(),false);
    await p.locator('#email').fill(email);await p.locator('#password').fill('fixture-password');
    await p.getByRole('button',{name:'ورود',exact:true}).click();
    await p.getByText('این حساب به مقصد انتخابی دسترسی ندارد. با حساب کاری مناسب وارد شو.',{exact:true}).waitFor();
    assert.equal(p.url(),origin+'/login.html?next=admin.html');
    assert.equal(await p.evaluate(()=>window.GLBackend.currentUser()),null);
  }
  await p.goto(origin+'/admin.html');
  await p.getByText('برای ورود به مدیریت، با حساب مدیر یا ویراستار وارد شو. نویسندگان پنل جدا دارند.').waitFor();
  assert.equal(await p.locator('#adminApp').isVisible(),false);
  for(const [route,email] of [['article-studio.html','staff@example.test'],['admin.html','admin@example.test']]){
    await p.goto(origin+'/login.html?next='+route);
    await p.locator('#email').fill(email);await p.locator('#password').fill('fixture-password');
    await p.getByRole('button',{name:'ورود',exact:true}).click();
    await p.waitForURL(origin+'/'+route);
    assert.equal(await p.evaluate(()=>window.GLBackend.currentRole()),route==='admin.html'?'admin':'author');
    await p.evaluate(()=>window.GLBackend.signOut());
  }
  await p.goto(origin+'/signup.html');
  await p.locator('input[name=email]').fill('new@example.test');await p.locator('input[name=displayName]').fill('ثبت‌نام آزمایشی');
  await p.locator('input[name=password]').fill('fixture-password');await p.locator('#signupForm button[type=submit]').click();
  await p.waitForURL('**/profile.html');
  await p.goto(origin+'/reader.html');
  await p.waitForFunction(()=>document.getElementById('readerBook').textContent.includes('Ein kurzer Besuch'));
  await p.locator('#readerFile').setInputFiles({name:'fixture.epub',mimeType:'application/epub+zip',buffer:epub});
  await p.waitForFunction(()=>document.getElementById('readerBook').textContent==='EPUB Prüfung');
  assert.equal(await p.getByText('EXCLUDED_MARKUP_MARKER').count(),0);
  const token=p.locator('#readerText [data-word="Bibliothek"]');
  await token.scrollIntoViewIfNeeded();
  const box=await token.boundingBox();
  await p.mouse.move(box.x+box.width/2,box.y+box.height/2);
  await p.mouse.down();
  await p.waitForFunction(()=>document.getElementById('wordResult').textContent.includes('کتابخانه'));
  await p.mouse.up();
  const lookup=p.locator('#wordDialog');
  await lookup.waitFor();
  await lookup.getByRole('button',{name:'ذخیره برای مرور'}).click();
  await p.keyboard.press('Escape');
  await lookup.waitFor({state:'hidden'});
  assert.equal(await p.locator('#wordList').getByRole('button',{name:'Bibliothek'}).count(),1);
  await p.getByRole('button',{name:'مرور واژه‌های موعددار'}).click();
  await p.getByRole('button',{name:'نمایش جواب'}).click();
  await p.waitForFunction(()=>document.getElementById('reviewAnswer').textContent.includes('کتابخانه'));
  await p.getByRole('button',{name:'یادم بود'}).click();
  assert.equal(await p.getByRole('button',{name:'مرور واژه‌های موعددار'}).isDisabled(),true);
  await p.getByRole('button',{name:'فصل بعد'}).click();
  await p.locator('#readerText').getByText('Kapitel zwei ist hier.').waitFor();
  await p.locator('#readerFile').setInputFiles({name:'bad.epub',mimeType:'application/epub+zip',buffer:Buffer.from('not an epub')});
  await p.waitForFunction(()=>document.getElementById('readerStatus').textContent.includes('EPUB باز نشد'));
  await p.reload();await p.locator('#wordList').getByRole('button',{name:'Bibliothek'}).waitFor();
  await p.locator('#readerFile').setInputFiles({name:'fixture.epub',mimeType:'application/epub+zip',buffer:epub});
  await p.locator('#readerText').getByText('Kapitel zwei ist hier.').waitFor();
  assert.equal(await p.getByRole('button',{name:'مرور واژه‌های موعددار'}).isDisabled(),true);
  assert.deepEqual(external,[]);assert.deepEqual(browserErrors,[]);
  console.log('PASS: 19 routes at 4 widths; grouped independent media; profile, learner/staff gates and signup with mocked backend; local EPUB, safe text, lookup, due review and persisted position.');
 }finally{await browser.close();await new Promise(r=>server.close(r));}
})().catch(err=>{console.error(err);process.exitCode=1;});
