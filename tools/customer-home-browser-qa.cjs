/* Local customer navigation and file-access UX QA. No live accounts or network writes. */
const assert=require('node:assert/strict');
const path=require('node:path');
const fs=require('node:fs/promises');
const http=require('node:http');
const {chromium}=require(process.env.PLAYWRIGHT_DIR||'playwright');
const root=path.resolve(__dirname,'../dist');
(async()=>{
 const server=http.createServer(async(req,res)=>{
  try{
   const u=new URL(req.url,'http://127.0.0.1'),full=path.resolve(root,'.'+(u.pathname==='/'?'/index.html':decodeURIComponent(u.pathname)));
   assert.ok(full.startsWith(root+path.sep));
   res.setHeader('content-type',({'.html':'text/html;charset=utf-8','.css':'text/css','.js':'application/javascript','.png':'image/png','.webp':'image/webp','.woff2':'font/woff2'})[path.extname(full)]||'application/octet-stream');
   res.end(await fs.readFile(full));
  }catch{res.statusCode=404;res.end();}
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const origin='http://127.0.0.1:'+server.address().port;
 const browser=await chromium.launch({executablePath:process.env.LEXIPFAD_TEST_CHROMIUM||undefined,args:['--no-sandbox']});
 try{
  const c=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce'}),p=await c.newPage(),errors=[];
  await c.addCookies([{name:'lexipfad_language',value:'fa',url:origin}]);
  p.on('pageerror',err=>errors.push(err.message));
  await c.route('**/*',route=>{
   const u=new URL(route.request().url());if(u.origin!==origin)return route.abort();
   if(u.pathname==='/api/articles'){
    const popular=u.searchParams.get('format')==='popular';
    return route.fulfill({contentType:'application/json',body:JSON.stringify({articles:[{slug:popular?'qa-popular':'qa-latest',title:popular?'Beliebter Artikel':'Neuer Artikel',excerpt:'<img src=x onerror=alert(1)>',locale:'de',levels:['B1+'],helpful_count:3},{slug:'javascript:bad',title:'Invalid slug',helpful_count:99}]})});
   }
   if(u.pathname==='/assets/backend.js')return route.fulfill({contentType:'text/javascript',body:`(()=>{let n=0;window.GLBackend={hydrate:async()=>{},getStatus:()=>({status:'ready'}),isCloudMode:()=>false,currentUser:()=>window.lexQAUser||null,resolveResourceUrl:async()=>{n++;await new Promise(r=>setTimeout(r,500));return n>1?'https://files.example.test/verified.pdf':''}}})()`});
   return route.continue();
  });
  const fixtures=[
   {id:'qa-resource-filter',title:'Köln کتاب آزمایشی',description:'UI fixture',type:'Website',skill:'Lesen',level:'A2',url:'https://example.test/entry',collection:'level'},
   {id:'qa-saved-media',title:'Saved media fixture',description:'UI fixture',type:'Podcast',skill:'Hören',level:'A2',url:'https://example.test/entry',collection:'media'},
   {id:'qa-book-file',title:'QA file preparation',description:'UI fixture',type:'Website',skill:'Lesen',level:'A2',storagePath:'qa/book.pdf',collection:'level'}
  ].map((item,i)=>({...item,priority:'recommended',provider:'QA',courseId:'',status:'published',order:i+9000}));
  await c.route('**/data/content.js',async route=>{
   const r=await route.fetch();
   await route.fulfill({response:r,body:await r.text()+'\nwindow.GERMAN_LIBRARY_CONTENT.resources.push(...'+JSON.stringify(fixtures)+');'});
  });
  const go=async route=>assert.equal((await p.goto(origin+route,{waitUntil:'domcontentloaded'})).status(),200);
  for(const w of [320,390,768,1440]){
   await p.setViewportSize({width:w,height:844});await go('/');
   await p.getByRole('heading',{name:'آلمانی را از چیزی که دوست داری یاد بگیر.'}).waitFor();
   assert.equal(await p.locator('#learnerHome').isVisible(),false);
   await p.locator('#homeArticleFeed a[href="/articles/qa-latest"]').waitFor();
   await p.locator('#homePopularFeed a[href="/articles/qa-popular"]').waitFor();
   assert.equal(await p.locator('#homeArticleFeed a').count(),1);
   assert.equal(await p.locator('#homePopularFeed a').count(),1);
   assert.equal(await p.locator('#homeArticleFeed img').count(),0);
   assert.equal(await p.locator('#levelGrid a').count(),6);
   assert.equal(await p.locator('#levelGrid a[href*=C2]').count(),1);
   assert.match(await p.locator('#levelGrid a[href*=C2]').textContent(),/۳ مهارت/);
   assert.equal(await p.locator('.lex-hero-reader img').evaluate(img=>img.complete&&img.naturalWidth===620),true);
   assert.deepEqual(await p.locator('.mobile-bottom-nav a').allTextContents(),['یادگیری','تماشا','شنیدن','کتابخانه','دستیار']);
   assert.deepEqual(await p.locator('.mobile-bottom-nav a').evaluateAll(nodes=>nodes.map(a=>a.getAttribute('href'))),['learn.html','media.html?mode=watch','media.html?mode=listen','books.html','practice.html#coach']);
   if(w<900){
    const dock=await p.locator('.mobile-bottom-nav').boundingBox();
    assert.ok(844-dock.y-dock.height>=5&&844-dock.y-dock.height<=14,'Dock floats just above viewport edge');
    assert.ok(await p.locator('.mobile-bottom-nav a').evaluateAll(nodes=>nodes.every(a=>a.getBoundingClientRect().height>=44&&a.getBoundingClientRect().width>=44)),'Accessible dock targets');
   }
   assert.equal(await p.locator('.mobile-bottom-nav').evaluate(nav=>getComputedStyle(nav).direction),'rtl');
   assert.equal(await p.locator('.footer-social-link').count(),0);
   await p.evaluate(()=>{window.lexQAUser={id:'11111111-1111-4111-8111-111111111111'};document.dispatchEvent(new CustomEvent('gl:auth-changed'));});
   await p.getByRole('heading',{name:'فضای یادگیری من'}).waitFor();
   assert.equal(await p.locator('#publicLanding').isVisible(),false);
   await p.evaluate(()=>{LexPractice.clear();if(!LexPractice.configure(true,'A2',3)||!LexPractice.toggle('saved','qa-saved-media'))throw Error('fixture setup failed');});
   assert.equal(await p.locator('#learnerNextText').textContent(),'Saved media fixture');
   assert.equal(await p.locator('#learnerNextLink').getAttribute('href'),'resource.html?id=qa-saved-media');
   await p.evaluate(()=>{window.lexQAUser={id:'22222222-2222-4222-8222-222222222222'};document.dispatchEvent(new CustomEvent('gl:auth-changed'));});
   assert.equal(await p.locator('#learnerNextLink').getAttribute('href'),'books.html','first user’s next resource must not leak');
   await p.evaluate(()=>{window.lexQAUser=null;document.dispatchEvent(new CustomEvent('gl:auth-changed'));});
   assert.equal(await p.locator('#learnerHome').isVisible(),false);
   assert.equal(await p.locator('#publicLanding').isVisible(),true);
   assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),'Home overflow '+w);
   if(w<768){
    const summary=p.locator('details.mobile-menu summary');
    await summary.click();
    await p.waitForFunction(()=>document.querySelector('details.mobile-menu summary')?.getAttribute('aria-label')==='بستن منو');
    assert.equal(await summary.getAttribute('aria-label'),'بستن منو');
    const theme=p.locator('.mobile-menu-panel [data-theme-toggle]');
    await theme.click();assert.equal(await p.locator('html').getAttribute('data-theme'),'dark');
    assert.ok(await summary.evaluate(el=>document.activeElement===el));
    await summary.click();await theme.click();assert.equal(await p.locator('html').getAttribute('data-theme'),'light');
    await summary.click();
    await p.locator('.mobile-menu-panel').getByRole('link',{name:'مقالات'}).focus();
    await p.keyboard.press('Escape');
    assert.equal(await p.locator('details.mobile-menu').getAttribute('open'),null);
    assert.ok(await summary.evaluate(el=>document.activeElement===el));
    await summary.click();
    await p.mouse.click(w-10,620);
    assert.equal(await p.locator('details.mobile-menu').getAttribute('open'),null);
   }
  }
  await p.setViewportSize({width:390,height:844});
  await go('/resources.html');
  await p.getByRole('link',{name:'جست‌وجوی منابع'}).waitFor();
  const search=p.getByRole('searchbox',{name:'جست‌وجوی تمرین'});
  await search.fill('koln كتاب');
  await p.waitForFunction(()=>document.querySelectorAll('#resultGrid .resource-card').length===1);
  await p.getByRole('heading',{name:'Köln کتاب آزمایشی'}).waitFor();
  assert.equal(await p.locator('#resultGrid .resource-card').count(),1);
  await p.reload();
  assert.equal(await search.inputValue(),'koln كتاب');
  await p.getByRole('button',{name:'پاک کردن فیلترها'}).click();
  assert.equal(await search.inputValue(),'');
  assert.ok(await search.evaluate(el=>document.activeElement===el));
  assert.equal(await p.getByRole('button',{name:'پاک کردن فیلترها'}).isDisabled(),true);
  assert.equal(await p.locator('#advancedResourceFilters').getAttribute('open'),null);
  await p.locator('#advancedResourceFilters summary').click();
  await p.getByLabel('سطح',{exact:true}).selectOption('A2');
  await p.waitForURL(/level=A2/);
  await go('/resource.html?id=qa-book-file');
  await p.getByRole('heading',{name:'QA file preparation'}).waitFor();
  await p.getByText('در حال آماده‌کردن لینک فایل…').waitFor();
  await p.getByRole('button',{name:'تلاش دوباره'}).click();
  const signed=p.getByRole('link',{name:'باز کردن منبع (زبانهٔ جدید)'});
  await signed.waitFor();
  assert.equal(await signed.getAttribute('href'),'https://files.example.test/verified.pdf');
  assert.ok(await signed.evaluate(el=>document.activeElement===el));
  await go('/resource.html?id=not-found');
  await p.getByRole('heading',{name:'منبع در دسترس نیست'}).waitFor();
  assert.deepEqual(errors,[]);
  console.log('Customer home QA passed: 4 widths, A1–C2 navigation, account-scoped home, nav theme/focus/Escape/outside, valid filter persistence/reset, Persian–German search, missing resource, signed-file error/retry.');
 }finally{await browser.close();server.close();}
})().catch(err=>{console.error(err);process.exit(1);});
