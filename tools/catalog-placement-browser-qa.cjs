/* Local Chromium acceptance for independent book, package handout, and standalone PDF. */
const assert=require('node:assert/strict'),http=require('node:http'),path=require('node:path'),fs=require('node:fs/promises');
const {chromium}=require(process.env.PLAYWRIGHT_DIR||'playwright');
const root=path.resolve(__dirname,'../dist');
const rows=[
 {id:'qa-linked-handout',title:'QA Arbeitsblatt',courseId:'startenwir-a1',type:'Link',storagePath:'fixture/handout.pdf'},
 {id:'qa-standalone-pdf',title:'QA Standalone PDF',type:'Website',url:'https://example.test/download.pdf?token=fixture'},
 {id:'qa-not-pdf',title:'QA Web Page',type:'Website',url:'https://example.test/site?name=plan.pdf'},
 {id:'qa-draft-pdf',title:'QA Draft PDF',type:'Website',url:'https://example.test/draft.pdf',status:'draft'}
].map((r,i)=>({collection:'level',level:'A1',skill:'Lesen',priority:'recommended',status:'published',order:9900+i,...r}));
(async()=>{
 const server=http.createServer(async(req,res)=>{
  try{
   const u=new URL(req.url,'http://127.0.0.1'),pathname=decodeURIComponent(u.pathname),p=path.resolve(root,'.'+pathname);
   assert.ok(p.startsWith(root+path.sep));
   res.setHeader('content-type',({'.html':'text/html;charset=utf-8','.css':'text/css','.js':'application/javascript','.png':'image/png','.webp':'image/webp','.woff2':'font/woff2'})[path.extname(p)]||'application/octet-stream');
   if(pathname==='/assets/backend.js')return res.end('window.GLBackend={hydrate:async()=>{},getStatus:()=>({status:"ready"}),isCloudMode:()=>false,currentUser:()=>null,resolveResourceUrl:async()=>null,requireStaff:async()=>({allowed:false})};');
   const data=await fs.readFile(p);
   if(pathname==='/data/content.js')return res.end(data.toString()+'\nwindow.GERMAN_LIBRARY_CONTENT.resources.push(...'+JSON.stringify(rows)+');');
   res.end(data);
  }catch{res.statusCode=404;res.end();}
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const origin='http://127.0.0.1:'+server.address().port;
 const browser=await chromium.launch({executablePath:process.env.LEXIPFAD_TEST_CHROMIUM||undefined,args:['--no-sandbox']});
 try{
 for(const lang of ['de','fa']){
  const c=await browser.newContext({viewport:{width:320,height:844},reducedMotion:'reduce'}),p=await c.newPage(),error=[],outbound=[];
  if(lang==='fa')await c.addCookies([{name:'lexipfad_language',value:'fa',url:origin}]);
  p.on('pageerror',err=>error.push(err.message));
  await c.route('**/*',r=>{if(new URL(r.request().url()).origin===origin)return r.continue();outbound.push(r.request().url());return r.abort();});
  const go=async url=>{
   assert.equal((await p.goto(origin+url)).status(),200);
   assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),'overflow '+url);
  };
  await go('/books.html?kind=package&level=A1');
  await p.locator('#bookResults .gl-book-card').first().waitFor();
  assert.equal(await p.locator('#catalogKind').inputValue(),'package');
  assert.equal(await p.locator('#bookResults [data-kind=package]').count(),1);
  assert.equal(await p.locator('#bookResults [data-kind=book]').count(),0);
  await p.locator('#bookResults a[href="course.html?id=startenwir-a1"]').click();
  await p.locator('#crumbs [aria-current=page]').waitFor();
  assert.equal(await p.locator('#crumbs [aria-current=page]').textContent(),'Starten wir! A1');
  assert.equal(await p.locator('#crumbs a[href="books.html?kind=package"]').count(),1);
  assert.equal(await p.locator('#course-files-books .course-file').count(),1);
  assert.equal(await p.locator('#course-files-media .course-file').count(),2);
  assert.equal(await p.locator('#course-files-handouts .course-file').count(),2);
  const handout=p.locator('#course-files-handouts .course-file').filter({hasText:'QA Arbeitsblatt'});
  assert.equal(await handout.getByText('PDF',{exact:true}).count(),1);
  await handout.locator('a[href="resource.html?id=qa-linked-handout"]').click();
  assert.equal(await p.locator('h1').textContent(),'QA Arbeitsblatt');
  await go('/books.html?kind=book&q=Grammatik');
  assert.ok(await p.locator('#bookResults [data-kind=book]').count());
  await p.reload();assert.equal(await p.locator('#bookSearch').inputValue(),'Grammatik');
  await p.locator('#bookResults a[href="course.html?id=grammatik-aktiv-a1-b1"]').click();
  await p.locator('#crumbs a[href="books.html?kind=book"]').waitFor();
  assert.equal(await p.locator('#crumbs a[href="books.html?kind=book"]').count(),1);
  await go('/resources.html?format=pdf&level=A1');
  await p.getByRole('heading',{name:'QA Standalone PDF'}).waitFor();
  assert.equal(await p.locator('#resultGrid .resource-card').count(),1,'no attached, draft or query-spoofed PDF');
  assert.equal(await p.locator('#resourceFormat').inputValue(),'pdf');
  await p.locator('#resultGrid a[href="resource.html?id=qa-standalone-pdf"]').click();
  assert.equal(await p.locator('h1').textContent(),'QA Standalone PDF');
  await go('/resources.html?format=pdf');
  await p.locator('#clearFilters').click();
  assert.equal(await p.locator('#resourceFormat').inputValue(),'');
  assert.equal(new URL(p.url()).search,'');
  assert.deepEqual(error,[]);
  assert.deepEqual(outbound,[]);
  await c.close();
  console.log('Catalog placement PASS '+lang+'; real A1 package, dedicated book and handout, PDF filter/reload/reset, published-only and no external requests.');
 }
 }finally{await browser.close();server.close();}
})().catch(err=>{console.error(err);process.exit(1);});
