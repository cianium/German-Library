/* Integration of shared word help with actual article + catalog pages, all data and auth mocked. */
const assert=require('node:assert/strict'),http=require('node:http'),path=require('node:path'),fs=require('node:fs/promises');
const {chromium}=require(process.env.PLAYWRIGHT_DIR||'playwright');
const root=path.resolve(__dirname,'..');
const de='In der Bibliothek findest du viele Bücher für deinen Deutschkurs.';
const fa='در کتابخانه برای یادگیری زبان آلمانی منابع مناسب پیدا می‌کنی.';
const en='This guide helps you choose the best books for your German course.';
const source='https://files.example.invalid/handout.pdf';
const rows=[
 {id:'assist-paper',title:'QA PDF',courseId:'assist-course',collection:'level'},
 {id:'assist-en',title:'English PDF',description:en,courseId:'assist-course',collection:'level'},
 {id:'assist-episode',title:'QA Podcast',collection:'media',type:'Podcast',mediaDetails:{episodes:[{number:1,season:1,title:'QA German episode',url:source,description:de},{number:2,season:1,title:'QA Persian episode',url:source,description:fa}]}},
 {id:'assist-draft',title:'QA draft handout',status:'draft',collection:'level'}
].map((r,i)=>({description:de,url:source,collection:'level',level:'A1',skill:'Lesen',type:'PDF',priority:'recommended',status:'published',order:9900+i,...r}));
const course={id:'assist-course',title:'QA course',description:de,url:source,collection:'level',level:'A1',bookType:'Kursbuch',status:'published',order:9900};
const article={id:'1',slug:'assist-article',title:'QA German article',excerpt:de,body_html:'<p>'+de+' <a href="https://lexipfad.example/lookup">Nicht auswählen</a></p>',locale:'de',levels:['A1'],skills:[],related_resource_ids:[],author_name:'Tester',published_at:'2026-10-12T10:00:00Z'};

(async()=>{
 const {default: articleHandler}=await import('../api/article.js');
 process.env.SUPABASE_URL='https://assist-fixture.supabase.co';
 process.env.SUPABASE_PUBLISHABLE_KEY='sb_publishable_assist_fixture';
 process.env.SITE_URL='https://lexipfad.example';
 global.fetch=async url=>{
   const persian=String(url).includes('fa-article');
   return new Response(JSON.stringify([persian?{...article,slug:'fa-article',locale:'fa',title:'QA Persian article',excerpt:fa,body_html:'<p>'+fa+'</p>'}:article]));
 };
 const fixtureToken='isolated.browser.fixture.token';
 const mime={'.html':'text/html;charset=utf-8','.css':'text/css','.js':'application/javascript','.png':'image/png','.webp':'image/webp','.woff2':'font/woff2'};
 const requests=[];
 const server=http.createServer(async(req,res)=>{
  try{
   const u=new URL(req.url,'http://127.0.0.1'),pathname=decodeURIComponent(u.pathname);requests.push(pathname);
   if(pathname.startsWith('/articles/')){
    const slug=pathname.split('/').pop();return await articleHandler({headers:req.headers,method:req.method,url:'/api/article?slug='+slug},res);
   }
   const p=path.resolve(root,'.'+pathname);assert.ok(p.startsWith(root+path.sep));
   if(pathname==='/api/coach')return res.writeHead(500).end('fixture: unexpected AI request');
   res.setHeader('content-type',mime[path.extname(p)]||'application/octet-stream');
   if(pathname==='/assets/runtime-config.js')return res.end('window.GL_CONFIG={supabaseUrl:"https://assist-fixture.supabase.co",supabasePublishableKey:"sb_publishable_assist_fixture"};');
   if(pathname==='/assets/vendor/supabase-js-2.117.2.js')return res.end('window.supabase={createClient:(...args)=>{window.sdkCreateConfig=args[2];return {auth:{getSession:async()=>({data:{session:{access_token:'+JSON.stringify(fixtureToken)+'}}})}}}};');
   if(pathname==='/assets/backend.js')return res.end('window.GLBackend={hydrate:async()=>{},getStatus:()=>({status:"ready"}),isCloudMode:()=>false,currentUser:()=>null,resolveResourceUrl:async()=>null,requireStaff:async()=>({allowed:true})};');
   const data=await fs.readFile(p);
   if(pathname==='/data/content.js')return res.end(data.toString()+'\nwindow.GERMAN_LIBRARY_CONTENT.resources.push(...'+JSON.stringify(rows)+');window.GERMAN_LIBRARY_CONTENT.courses.push('+JSON.stringify(course)+');');
   res.end(data);
  }catch{res.statusCode=404;res.end();}
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const origin='http://127.0.0.1:'+server.address().port;
 const browser=await chromium.launch({executablePath:process.env.LEXIPFAD_TEST_CHROMIUM||undefined,args:['--no-sandbox']});
 try{
 for(const lang of ['de','fa']){
  const ctx=await browser.newContext({viewport:{width:320,height:820},reducedMotion:'reduce'}),p=await ctx.newPage(),error=[],outbound=[];
  if(lang==='fa')await ctx.addCookies([{name:'lexipfad_language',value:'fa',url:origin}]);
  p.on('pageerror',err=>error.push(err.message));
  p.setDefaultTimeout(5000);
  await ctx.route('**/*',r=>{if(new URL(r.request().url()).origin===origin)return r.continue();outbound.push(r.request().url());return r.abort();});
  const go=async url=>{
   assert.equal((await p.goto(origin+url)).status(),200);
   assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),'overflow '+url);
  };
  const select=async(locator,word='Bibliothek')=>{
   await locator.evaluate((el,word)=>{
    const text=el.firstChild,index=text.textContent.indexOf(word);
    if(index<0)throw Error('Missing fixture word');
    const range=document.createRange();range.setStart(text,index);range.setEnd(text,index+word.length);
    getSelection().removeAllRanges();getSelection().addRange(range);
   },word);
  };
  const explain=async locator=>{
   await select(locator);
   await p.locator('.lex-word-entry').click();
   await p.locator('#lexWordTitle').waitFor();
   assert.equal(await p.locator('#lexWordTitle').textContent(),'Bibliothek');
   assert.equal(await p.locator('.lex-word-context').textContent(),de);
   await p.keyboard.press('Escape');
   assert.equal(await p.locator('.lex-word-dialog').isVisible(),false);
  };

  requests.length=0;
  await go('/articles/assist-article');assert.equal(await p.locator('html').getAttribute('lang'),lang);
  const articleProse=p.locator('.article-content[data-lex-word-surface] p').first();
  assert.equal(await articleProse.locator('a').count(),1);
  assert.equal(await p.locator('[data-lex-word-surface][lang=de]').count(),2);
  await explain(articleProse);
  assert.equal(await articleProse.locator('span, button').count(),0,'no word wrapper nodes');
  await p.evaluate(()=>getSelection().removeAllRanges());
  await select(articleProse.locator('a'),'Nicht');
  assert.equal(await p.locator('.lex-word-entry').isVisible(),false,'links are not word surfaces');
  assert.ok(!requests.some(r=>/runtime-config|supabase-js|\/data\/content\.js|\/api\/coach/.test(r)),'no auth or catalog loads on article until asked');
  assert.equal(await p.evaluate(()=>window.LexWordAuth.getAccessToken()),fixtureToken);
  assert.equal(await p.evaluate(()=>window.sdkCreateConfig.auth.detectSessionInUrl),false);
  assert.equal(requests.filter(r=>r.includes('supabase-js')).length,1);
  await go('/articles/fa-article');assert.equal(await p.locator('[data-lex-word-surface]').count(),0);
  assert.equal(await p.locator('script[src="/assets/word-assist.js"]').count(),0);

  await go('/course.html?id=assist-course');
  await p.locator('#courseHeader [data-lex-word-surface]').waitFor();
  await explain(p.locator('#courseHeader [data-lex-word-surface]'));
  assert.equal(await p.locator('.course-file').filter({hasText:'English PDF'}).locator('[data-lex-word-surface]').count(),0);
  await go('/resource.html?id=assist-paper');
  await explain(p.locator('#resourceSlot [data-lex-word-surface]'));
  assert.equal(await p.locator('iframe, object, embed').count(),0);
  assert.equal(await p.locator('#openResourceLink').getAttribute('href'),source);
  await go('/resource.html?id=assist-episode');
  assert.equal(await p.locator('.resource-episode-description[data-lex-word-surface]').count(),1);
  await explain(p.locator('.resource-episode-description[data-lex-word-surface]'));
  await go('/resource.html?id=assist-draft&preview=1');
  await p.getByRole('heading',{name:'QA draft handout',exact:true}).waitFor();
  assert.equal(await p.locator('[data-lex-word-surface]').count(),0,'staff-only preview has no word helper surface');
  assert.equal(await p.locator('iframe,object,embed').count(),0);
  assert.deepEqual(outbound,[]);assert.deepEqual(error,[]);
  await ctx.close();
  console.log('Word help actual article + course + resource integration PASSED: '+lang);
 }
 }finally{await browser.close();server.close();}
})().catch(err=>{console.error(err);process.exit(1);});
