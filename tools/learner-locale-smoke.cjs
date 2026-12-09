const assert=require('node:assert/strict'),http=require('node:http'),path=require('node:path'),fs=require('node:fs/promises');
const {chromium}=require(process.env.PLAYWRIGHT_DIR||"playwright");
const root=path.resolve(__dirname,'..','dist');
const routeSet=['index','books','levels','level','course','resources','resource','roadmap','special','media','reader','practice','placement','profile','login','signup','reset-password','author-request','admin','article-studio'];
(async()=>{
 const server=http.createServer(async(req,res)=>{
  try{const u=new URL(req.url,'http://127.0.0.1'),p=path.resolve(root,'.'+u.pathname);if(!p.startsWith(root+path.sep))throw Error();
   const mime={'.html':'text/html;charset=utf-8','.css':'text/css','.js':'application/javascript','.png':'image/png','.woff2':'font/woff2','.webp':'image/webp'};
   res.setHeader('content-type',mime[path.extname(p)]||'application/octet-stream');res.end(await fs.readFile(p));
  }catch{res.statusCode=404;res.end();}
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const origin='http://127.0.0.1:'+server.address().port;
 const browser=await chromium.launch({executablePath:process.env.LEXIPFAD_TEST_CHROMIUM,args:['--no-sandbox']});
 try{
 for(const lang of ['de','fa'])for(const width of [320,390,1440]){
  const context=await browser.newContext({viewport:{width,height:844},reducedMotion:'reduce'}),p=await context.newPage();
  const errors=[];p.on('pageerror',e=>errors.push(e.message));
  if(lang==='fa')await context.addCookies([{name:'lexipfad_language',value:'fa',url:origin}]);
  await context.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
  for(const name of routeSet){
   const response=await p.goto(origin+'/'+name+'.html',{waitUntil:'domcontentloaded'});
   assert.equal(response.status(),200);
   const main=p.locator('main');
   const staff=['admin','article-studio'].includes(name);
   const expected=staff?'fa':lang;
   assert.equal(await p.locator('html').getAttribute('lang'),expected,name+' lang');
   assert.equal(await p.locator('html').getAttribute('dir'),expected==='fa'?'rtl':'ltr',name+' dir');
   assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),name+' overflows at '+lang+'/'+width);
   if(!staff&&lang==='de'){
    const extra=await main.evaluate(el=>{
     const h=Array.from(el.querySelectorAll('h1,h2,h3,button,label')).filter(x=>x.offsetWidth&&x.offsetHeight&&!x.closest('[lang="fa"]'));
     return h.map(x=>x.textContent.trim()).filter(x=>/[\u0600-\u06FF]/.test(x)).slice(0,8);
    });
    if(extra.length)console.log('DE strings review:',width,name,JSON.stringify(extra));
   }
  }
  await p.goto(origin+'/index.html');
  if(width<900){
   await p.locator('details.mobile-menu summary').click();
   const rect=await p.locator('.mobile-menu-panel').boundingBox();
   assert.ok(rect.x>=-1&&rect.x+rect.width<=width+1,JSON.stringify(rect));
   await p.keyboard.press('Escape');
   const labels=await p.locator('.mobile-bottom-nav a').allTextContents();
   assert.deepEqual(labels,lang==='de'?['Start','Bibliothek','Lernen','Assistent','Profil']:['خانه','کتابخانه','یادگیری','دستیار','پروفایل']);
  }
  await Promise.all([p.waitForNavigation({waitUntil:'domcontentloaded'}),p.locator('[data-lex-toggle]').click()]);
  assert.equal(await p.locator('html').getAttribute('lang'),lang==='de'?'fa':'de');
  await p.goto(origin+'/books.html');
  assert.equal(await p.locator('html').getAttribute('lang'),lang==='de'?'fa':'de');
  await p.goto(origin+'/login.html?next=admin.html');
  assert.equal(await p.locator('html').getAttribute('lang'),'fa');
  assert.equal(await p.locator('[data-lex-toggle]').count(),0);
  assert.deepEqual(errors,[]);
  await context.close();console.log('PASS locales '+lang+' '+width+' on '+routeSet.length+' pages');
 }
 }finally{await browser.close();server.close();}
})().catch(err=>{console.error(err);process.exit(1);});
