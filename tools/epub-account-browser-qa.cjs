/* Test only: two simulated accounts, real reader page, no live database. */
const assert=require('node:assert/strict');
const fs=require('node:fs/promises'),http=require('node:http'),path=require('node:path');
const {chromium}=require(process.env.PLAYWRIGHT_DIR||'playwright');
const root=path.resolve(__dirname,'..','dist');
(async()=>{
 const server=http.createServer(async(req,res)=>{
  try{const u=new URL(req.url,'http://127.0.0.1'),file=path.resolve(root,'.'+u.pathname);if(!file.startsWith(root+path.sep))throw Error();
   res.setHeader('content-type',({'.html':'text/html;charset=utf-8','.js':'application/javascript','.css':'text/css','.woff2':'font/woff2'})[path.extname(file)]||'application/octet-stream');res.end(await fs.readFile(file));
  }catch{res.statusCode=404;res.end();}
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const origin='http://127.0.0.1:'+server.address().port,browser=await chromium.launch({executablePath:process.env.LEXIPFAD_TEST_CHROMIUM||undefined,args:['--no-sandbox']});
 try{
  const c=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce'}),p=await c.newPage(),outgoing=[],errors=[],calls=[],data=new Map();
  p.on('pageerror',e=>errors.push(e.message));
  await c.addInitScript(()=>{window.fixtureToken='account-a';});
  await c.route('**/*',async route=>{
   const req=route.request(),u=new URL(req.url());
   if(u.origin!==origin){outgoing.push(u.href);return route.abort();}
   if(u.pathname==='/assets/word-auth.js')return route.fulfill({contentType:'application/javascript',body:"window.LexWordAuth={getAccessToken:async()=>window.fixtureToken}"});
   if(u.pathname==='/api/vocabulary'){
    const token=req.headers().authorization,body=req.postDataJSON();calls.push({token,body});
    assert.equal(body.bookKey,'sample-v1');
    assert.ok(Object.keys(body).every(k=>['action','bookKey','chapter','paragraph','note'].includes(k)));
    if(!['Bearer account-a','Bearer account-b'].includes(token))return route.fulfill({status:401,contentType:'application/json',body:'{"error":"sign-in-required"}'});
    const row=data.get(token)||{saved:false,chapter:null,paragraph:null,note:''};
    let result=row;
    if(body.action==='epub-position'){result={...row,saved:true,chapter:body.chapter,paragraph:body.paragraph};data.set(token,result);}
    if(body.action==='epub-note'){result={...row,saved:true,note:body.note};data.set(token,result);}
    if(body.action==='epub-clear'){result={deleted:data.delete(token)};}
    return route.fulfill({contentType:'application/json',body:JSON.stringify({data:result})});
   }
   return route.continue();
  });
  await p.goto(origin+'/reader.html');await p.locator('#readerText p').first().waitFor();
  assert.equal(calls.length,0,'No account reads on initial page load');
  await p.locator('#readerCloud summary').click();
  await p.locator('#readerCloudNote').fill('Meine private Notiz');
  await p.locator('#readerCloudSaveNote').click();
  await p.waitForFunction(()=>document.querySelector('#readerCloudStatus').textContent.includes('Im Konto gespeichert'));
  assert.equal(data.get('Bearer account-a').note,'Meine private Notiz');
  await p.locator('#readerCloudNote').fill('Unsaved edit');
  await p.locator('#readerCloudPosition').click();
  await p.waitForFunction(()=>!document.querySelector('#readerCloudPosition').disabled);
  assert.equal(await p.locator('#readerCloudNote').inputValue(),'Unsaved edit');
  assert.equal(data.get('Bearer account-a').note,'Meine private Notiz');
  await p.locator('#readerCloudLoad').click();
  await p.waitForFunction(()=>document.querySelector('#readerCloudNote').value==='Meine private Notiz');
  assert.equal(await p.locator('#readerCloudResume').isVisible(),true);
  await p.locator('#readerCloudResume').click();
  await p.waitForFunction(()=>!document.querySelector('#readerCloudResume').disabled);
  await p.evaluate(()=>{window.fixtureToken='account-b';document.dispatchEvent(new Event('gl:auth-changed'));});
  assert.equal(await p.locator('#readerCloudNote').inputValue(),'');
  assert.equal(await p.locator('#readerCloudResume').isVisible(),false);
  await p.locator('#readerCloudLoad').click();
  await p.waitForFunction(()=>document.querySelector('#readerCloudStatus').textContent.includes('Noch keine'));
  assert.equal(await p.locator('#readerCloudNote').inputValue(),'');
  await p.locator('#readerCloudNote').fill('Second account');
  await p.locator('#readerCloudSaveNote').click();
  await p.waitForFunction(()=>document.querySelector('#readerCloudStatus').textContent.includes('Im Konto gespeichert'));
  p.once('dialog',d=>d.accept());await p.locator('#readerCloudClear').click();
  await p.waitForFunction(()=>document.querySelector('#readerCloudStatus').textContent.includes('gelöscht'));
  assert.equal(data.has('Bearer account-b'),false);
  assert.equal(data.get('Bearer account-a').note,'Meine private Notiz');
  assert.deepEqual(outgoing,[]);assert.deepEqual(errors,[]);
  console.log('EPUB account browser PASS: explicit reads/writes, independent notes/position, resume, account switch, delete, no external traffic');
 }finally{await browser.close();await new Promise(r=>server.close(r));}
})().catch(err=>{console.error(err);process.exit(1);});
