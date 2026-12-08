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
   res.setHeader('content-type',({'.html':'text/html;charset=utf-8','.css':'text/css','.js':'application/javascript','.png':'image/png','.woff2':'font/woff2'})[path.extname(full)]||'application/octet-stream');
   res.end(await fs.readFile(full));
  }catch{res.statusCode=404;res.end();}
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const origin='http://127.0.0.1:'+server.address().port;
 const browser=await chromium.launch({executablePath:process.env.LEXIPFAD_TEST_CHROMIUM||undefined,args:['--no-sandbox']});
 try{
  const c=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce'}),p=await c.newPage(),errors=[];
  p.on('pageerror',err=>errors.push(err.message));
  await c.route('**/*',route=>{
   const u=new URL(route.request().url());if(u.origin!==origin)return route.abort();
   if(u.pathname==='/assets/backend.js')return route.fulfill({contentType:'text/javascript',body:`(()=>{let n=0;window.GLBackend={hydrate:async()=>{},getStatus:()=>({status:'ready'}),isCloudMode:()=>false,currentUser:()=>null,resolveResourceUrl:async()=>{n++;await new Promise(r=>setTimeout(r,500));return n>1?'https://files.example.test/verified.pdf':''}}})()`});
   return route.continue();
  });
  const fixtures=[
   {id:'qa-resource-filter',title:'Köln کتاب آزمایشی',description:'UI fixture',type:'Website',skill:'Lesen',level:'A2',url:'https://example.test/entry',collection:'level'},
   {id:'qa-book-file',title:'QA file preparation',description:'UI fixture',type:'Website',skill:'Lesen',level:'A2',storagePath:'qa/book.pdf',collection:'level'}
  ].map((item,i)=>({...item,priority:'recommended',provider:'QA',courseId:'',status:'published',order:i+9000}));
  await c.route('**/data/content.js',async route=>{
   const r=await route.fetch();
   await route.fulfill({response:r,body:await r.text()+'\nwindow.GERMAN_LIBRARY_CONTENT.resources.push(...'+JSON.stringify(fixtures)+');'});
  });
  const go=async route=>assert.equal((await p.goto(origin+route,{waitUntil:'domcontentloaded'})).status(),200);
  for(const w of [320,390,768,1440]){
   await p.setViewportSize({width:w,height:844});await go('/');
   await p.getByRole('heading',{name:'فضای یادگیری من'}).waitFor();
   assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),'Home overflow '+w);
   if(w<768){
    const summary=p.locator('details.mobile-menu summary');
    await summary.click();
    assert.equal(await summary.getAttribute('aria-label'),'بستن منو');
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
  console.log('Customer home QA passed: 4 widths, nav focus/Escape/outside, valid filter persistence/reset, Persian–German search, missing resource, signed-file error/retry.');
 }finally{await browser.close();server.close();}
})().catch(err=>{console.error(err);process.exit(1);});
