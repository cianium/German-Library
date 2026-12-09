const assert=require('node:assert/strict'),http=require('node:http'),path=require('node:path'),fs=require('node:fs/promises');
const {chromium}=require(process.env.PLAYWRIGHT_DIR||'playwright');
const root=path.resolve(__dirname,'..','dist');
(async()=>{
 const server=http.createServer(async(req,res)=>{
  try{const u=new URL(req.url,'http://127.0.0.1'),p=path.resolve(root,'.'+u.pathname);if(!p.startsWith(root+path.sep))throw Error();
   const mime={'.html':'text/html;charset=utf-8','.css':'text/css','.js':'application/javascript','.png':'image/png','.woff2':'font/woff2','.webp':'image/webp'};
   res.setHeader('content-type',mime[path.extname(p)]||'application/octet-stream');res.end(await fs.readFile(p));
  }catch{res.statusCode=404;res.end();}
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const origin='http://127.0.0.1:'+server.address().port;
 const browser=await chromium.launch({executablePath:process.env.LEXIPFAD_TEST_CHROMIUM||undefined,args:['--no-sandbox']});
 try{
 for(const [language,width,reducedMotion] of [['de',320,'no-preference'],['fa',390,'reduce'],['de',1440,'reduce'],['fa',320,'no-preference']]){
  const context=await browser.newContext({viewport:{width,height:844},reducedMotion}),p=await context.newPage();
  const errs=[];p.on('pageerror',e=>errs.push(e.message));
  const remote=[];await context.route('**/*',r=>{if(new URL(r.request().url()).origin===origin)return r.continue();remote.push(r.request().url());return r.abort();});
  if(language==='fa')await context.addCookies([{url:origin,name:'lexipfad_language',value:'fa'}]);
  const checkSize=async()=>assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),'horizontal overflow '+language+'/'+width);
  const animation=reducedMotion==='reduce'?'none':'lex-enter';
  await p.goto(origin+'/index.html');await checkSize();
  const trigger=p.locator('.lex-word-demo summary');await trigger.focus();
  assert.equal(await p.locator('.lex-demo-note').isVisible(),false);
  await p.keyboard.press('Enter');await p.locator('.lex-demo-note').waitFor();
  assert.equal(await p.locator('.lex-demo-hide').isVisible(),true);
  assert.equal(await p.locator('.lex-demo-show').isVisible(),false);
  assert.equal(await p.locator('.lex-demo-note').evaluate(n=>getComputedStyle(n).animationName),animation);
  await p.keyboard.press('Enter');assert.equal(await p.locator('.lex-demo-note').isVisible(),false);
  await trigger.click();await Promise.all([p.waitForURL('**/reader.html',{waitUntil:'domcontentloaded'}),p.locator('.lex-demo-note a').click()]);
  const switcher=p.locator('[data-lex-toggle][data-lex-bound]');await switcher.waitFor();
  assert.equal((await switcher.innerText()).trim(),language==='de'?'پارسی':'Deutsch');
  assert.equal(await switcher.locator('span').count(),1);
  await p.locator('[data-word=Bibliothek]').first().click();await p.locator('#wordDialog[open]').waitFor();await checkSize();
  assert.equal(await p.locator('#wordDialog').evaluate(n=>getComputedStyle(n).animationName),reducedMotion==='reduce'?'none':'lex-sheet-in');
  await p.keyboard.press('Escape');
  assert.equal(await p.locator('#wordDialog').isVisible(),false);
  assert.equal(await p.evaluate(()=>document.activeElement.dataset.word),'Bibliothek');
  await p.goto(origin+'/books.html');await p.locator('#bookCount').waitFor();await checkSize();
  const first=await p.locator('#bookLevel').boundingBox(),second=await p.locator('#bookType').boundingBox();
  assert.equal(Math.round(first.y),Math.round(second.y));
  await p.locator('#bookSearch').fill('Nothing-should-match-123');
  assert.equal(await p.locator('#bookEmpty').isVisible(),true);await p.locator('#clearBookFilters').click();
  assert.equal(await p.evaluate(()=>document.activeElement.id),'bookSearch');
  assert.deepEqual(errs,[]);await context.close();
  console.log('Motion and interactive word demo PASS:',language,width,reducedMotion);
 }
 }finally{await browser.close();server.close();}
})().catch(err=>{console.error(err);process.exit(1)});
