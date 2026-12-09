/* Lexipfad discovery checks with production assets and synthetic configuration. */
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const http=require('node:http');
const path=require('node:path');
const {chromium}=require(process.env.PLAYWRIGHT_DIR||'playwright');
const root=path.resolve(__dirname,'../dist');
(async()=>{
 const server=http.createServer(async(req,res)=>{
  try{
   const url=new URL(req.url,'http://127.0.0.1');
   const file=path.resolve(root,'.'+url.pathname);
   if(!file.startsWith(root+path.sep))throw Error();
   res.setHeader('content-type',({'.html':'text/html;charset=utf-8','.css':'text/css','.js':'application/javascript','.png':'image/png','.webp':'image/webp'})[path.extname(file)]||'application/octet-stream');
   res.end(await fs.readFile(file));
  }catch{res.writeHead(404).end();}
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const origin='http://127.0.0.1:'+server.address().port;
 let browser;
 try{
  browser=await chromium.launch({executablePath:process.env.LEXIPFAD_TEST_CHROMIUM||undefined,args:['--no-sandbox']});
  for(const locale of ['de','fa']){
   const context=await browser.newContext({viewport:{width:320,height:844},hasTouch:true,reducedMotion:'reduce'});
   const page=await context.newPage();
   await context.addCookies([{name:'lexipfad_language',value:locale,url:origin}]);
   await context.route('**/*',async r=>{
    if(!r.request().url().startsWith(origin+'/'))return r.abort();
    if(r.request().url()===origin+'/data/content.js'){
     const response=await r.fetch();
     return r.fulfill({response,body:await response.text()+'\nwindow.GERMAN_LIBRARY_CONTENT.courses=window.GERMAN_LIBRARY_CONTENT.courses.filter(x=>x.level!=="C2");'});
    }
    return r.continue();
   });
   const search=page.locator('#bookSearch');
   await page.goto(origin+'/books.html?level=C2');
   await page.locator('#bookEmpty').waitFor();
   assert.equal(await page.locator('html').getAttribute('lang'),locale);
   assert.equal(await page.locator('html').getAttribute('dir'),locale==='de'?'ltr':'rtl');
   assert.match(await page.locator('.lex-library-intro .eyebrow').innerText(),/A1.*C2/);
   assert.match(await page.locator('#bookEmptyHelp').innerText(),/C2/);
   assert.ok(await search.evaluate(el=>el.getBoundingClientRect().bottom<650),'search visible above first fold');
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
   assert.equal(await page.locator('.lex-library-actions a[href=articles]').count(),1);
   assert.equal(await page.locator('.lex-library-more a').count(),4);
   const actions=await page.locator('.lex-library-actions a,.lex-library-controls input,.lex-library-controls select').evaluateAll(nodes=>nodes.map(el=>el.getBoundingClientRect().height));
   assert.ok(actions.every(h=>h>=44));
   await page.locator('#clearBookFilters').click();
   assert.equal(await search.evaluate(el=>document.activeElement===el),true);
   assert.equal(new URL(page.url()).search,'');
   await page.locator('.lex-library-actions a[href="reader.html"]').click();
   await page.locator('[data-word=Bibliothek]').first().tap();
   await page.locator('#wordDialog[open]').waitFor();
   await page.keyboard.press('Escape');
   assert.equal(await page.evaluate(()=>document.activeElement.dataset.word),'Bibliothek');
   await context.close();
  }
  console.log('Library discovery browser QA: DE + FA 320px, full C2 filter/empty, touch controls, filter reset, EPUB and word sheet/focus PASS.');
 }finally{if(browser)await browser.close();await new Promise(resolve=>server.close(resolve));}
})().catch(err=>{console.error(err);process.exitCode=1;});
