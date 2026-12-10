/* Broad shell/viewport checks + actual interaction tests, using only local fixtures. */
const assert=require('node:assert/strict');
const path=require('node:path');
const http=require('node:http');
const fs=require('node:fs/promises');
const {execFileSync}=require('node:child_process');
const {chromium}=require(process.env.PLAYWRIGHT_DIR||'playwright');
const root=path.resolve(__dirname,'../dist');
const articles=JSON.parse(execFileSync(process.execPath,[path.join(__dirname,'p0-ssr-fixtures.mjs')],{encoding:'utf8'}));
const variants={'level.html':'?level=A1','course.html':'?id=startenwir-a1','resource.html':'?id=sw-a1-kursbuch','practice.html':'#coach'};
const routesExtra=['/','/media.html?mode=watch','/media.html?mode=listen','/practice.html#voice','/practice.html#vocabulary','/articles','/articles/grammatik-a1'];
const staff=new Set(['admin.html','article-studio.html','article-preview.html']);
async function main(){
 const files=(await fs.readdir(root)).filter(file=>file.endsWith('.html')).sort();
 const routes=[...files.map(file=>'/'+file+(variants[file]||'')),...routesExtra];
 assert.ok(files.length>=23);
 const server=http.createServer(async(req,res)=>{
  try{
   const u=new URL(req.url,'http://127.0.0.1');
   if(u.pathname==='/articles'||u.pathname==='/articles/grammatik-a1'){
    const key=(u.pathname==='/articles'?'index':'article')+((req.headers.cookie||'').includes('lexipfad_language=fa')?'Fa':'');
    res.setHeader('content-type','text/html;charset=utf-8');res.end(articles[key]);return;
   }
   if(u.pathname.startsWith('/api/')){
    res.setHeader('content-type','application/json');res.end(JSON.stringify({enabled:false,articles:[]}));return;
   }
   const full=path.resolve(root,'.'+(u.pathname==='/'?'/index.html':decodeURIComponent(u.pathname)));
   assert.ok(full.startsWith(root+path.sep));
   res.setHeader('content-type',({'.html':'text/html;charset=utf-8','.css':'text/css','.js':'application/javascript','.png':'image/png','.webp':'image/webp','.woff2':'font/woff2','.svg':'image/svg+xml'})[path.extname(full)]||'application/octet-stream');
   res.end(await fs.readFile(full));
  }catch{res.statusCode=404;res.end();}
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const origin='http://127.0.0.1:'+server.address().port;
 let browser;
 try{
  browser=await chromium.launch({executablePath:process.env.LEXIPFAD_TEST_CHROMIUM||undefined,args:['--no-sandbox']});
  let checks=0;const findings=[];
  for(const lang of ['fa','de']){
   const context=await browser.newContext({reducedMotion:lang==='fa'?'reduce':'no-preference'});
   await context.addCookies([{name:'lexipfad_language',value:lang,url:origin}]);
   await context.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
   const page=await context.newPage();let errors=[];
   page.on('pageerror',error=>errors.push(error.message));
   for(const route of routes){
    for(const width of [320,1440]){
     errors=[];const label=lang+' '+width+' '+route;
     await page.setViewportSize({width,height:844});
     await page.goto('about:blank');
     assert.equal((await page.goto(origin+route,{waitUntil:'load'})).status(),200,label);
     assert.ok((await page.title()).trim(),label+' title');
     const expected=staff.has(route.slice(1))?'fa':lang;
     const metrics=await page.evaluate(async()=>{
      await document.fonts.ready;
      return {lang:document.documentElement.lang,overflow:document.documentElement.scrollWidth-innerWidth,
       hit:[...document.querySelectorAll('nav a[href]')].map(a=>a.getAttribute('href')).filter(h=>h&&!h.startsWith('#')).map(h=>new URL(h,location.href)).filter(u=>u.origin===location.origin).map(u=>u.pathname)};
     });
     if(metrics.lang!==expected)findings.push(label+' lang='+metrics.lang+' (expected '+expected+')');
     if(metrics.overflow>2)findings.push(label+' overflow='+metrics.overflow);
     for(const nav of new Set(metrics.hit))if(nav!=='/'&&nav!=='/articles'&&!files.includes(nav.slice(1)))findings.push(label+' missing nav target '+nav);
     if(errors.length)findings.push(label+' pageerror: '+errors.join('; '));
     checks++;
    }
   }
   await page.setViewportSize({width:320,height:844});
   await page.goto(origin+'/learn.html',{waitUntil:'load'});
   const feedback=page.locator('#learnFeedback');
   await page.getByRole('button',{name:'wohnst',exact:true}).click();
   await feedback.locator('svg[aria-hidden=true]').waitFor();
   assert.equal(await feedback.getAttribute('data-result'),'retry');
   assert.match(await feedback.textContent(),lang==='fa'?/هنوز درست نیست/:/Noch nicht/);
   assert.equal(await feedback.locator('svg').evaluate(el=>getComputedStyle(el).animationName),lang==='fa'?'none':'lex-answer-icon');
   const answer=page.getByRole('button',{name:'wohne',exact:true});
   await page.keyboard.press('Shift+Tab');
   assert.equal(await answer.evaluate(el=>document.activeElement===el),true);
   assert.notEqual(await answer.evaluate(el=>getComputedStyle(el).outlineStyle),'none');
   await page.keyboard.press('Enter');
   assert.equal(await feedback.getAttribute('data-result'),'success');
   await page.locator('#learnNext').click();
   assert.equal(await feedback.textContent(),'');
   assert.equal(await feedback.getAttribute('data-result'),null);
   assert.equal(await page.locator('#learnExerciseTitle').evaluate(el=>document.activeElement===el),true);
   await page.goto(origin+'/',{waitUntil:'load'});
   const summary=page.locator('details.mobile-menu summary');
   await summary.click();
   const menu=page.locator('details.mobile-menu .mobile-menu-panel');
   await menu.waitFor();
   assert.equal(await menu.evaluate(el=>getComputedStyle(el).animationName),lang==='fa'?'none':'lex-menu-reveal');
   await page.keyboard.press('Escape');
   assert.equal(await menu.isVisible(),false);
   assert.equal(await summary.evaluate(el=>document.activeElement===el),true);
   await context.close();
  }
  assert.deepEqual(findings,[]);
  console.log(`Mobile interaction PASS: ${checks} page/locale/viewport checks; German/Persian feedback, keyboard, menu and reduced motion`);
 }finally{
  await browser?.close();await new Promise(resolve=>server.close(resolve));
 }
}
main().catch(error=>{console.error(error);process.exitCode=1;});
