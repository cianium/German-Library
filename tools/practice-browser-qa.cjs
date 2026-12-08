/* Local synthetic QA: no real account, mail, media catalog or audio provider. */
const assert=require('node:assert/strict');
const path=require('node:path');
const fs=require('node:fs/promises');
const http=require('node:http');
const {chromium}=require(process.env.PLAYWRIGHT_DIR||'playwright');
const root=path.resolve(__dirname,'../dist');
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8'};
const mock=`window.GLBackend={hydrate:async()=>{},getStatus:()=>({status:'ready'}),isCloudMode:()=>false,currentUser:()=>window.testAccount?{id:window.testAccount}:null,currentRole:()=>'learner'};`;
(async()=>{
 const server=http.createServer(async(req,res)=>{
  try{
   const url=new URL(req.url,'http://127.0.0.1'),full=path.resolve(root,'.'+decodeURIComponent(url.pathname));
   assert.ok(full.startsWith(root+path.sep));
   res.setHeader('content-type',types[path.extname(full)]||'application/octet-stream');
   res.setHeader('Permissions-Policy',url.pathname==='/practice.html'?'camera=(), microphone=(self)':'camera=(), microphone=()');
   res.end(await fs.readFile(full));
  }catch{res.statusCode=404;res.end('Not found');}
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const origin='http://127.0.0.1:'+server.address().port;
 const browser=await chromium.launch({executablePath:process.env.LEXIPFAD_TEST_CHROMIUM||undefined,
  args:['--no-sandbox','--use-fake-ui-for-media-stream','--use-fake-device-for-media-stream']});
 try{
  const c=await browser.newContext({viewport:{width:320,height:820}});
  const error=[],outbound=[],unexpected=[];
  await c.route('**/*',route=>{
   const u=new URL(route.request().url());
   if(u.protocol==='blob:')return route.continue();
   if(u.origin!==origin){outbound.push(u.origin);return route.abort();}
   if(!['GET','HEAD'].includes(route.request().method()))unexpected.push(u.pathname);
   if(u.pathname==='/assets/backend.js')return route.fulfill({contentType:'text/javascript',body:mock});
   return route.continue();
  });
  const fixtures=[['Cartoon','cartoon-one','QA Cartoon'],['Music','music-one','QA Music'],['Podcast','podcast-one','QA Podcast']];
  await c.route('**/data/content.js',async route=>{
   const r=await route.fetch();
   const rows=fixtures.map(([type,id,title],i)=>({id,title,type,description:'QA',collection:'media',level:'A2',courseId:'',skill:'Hören',priority:'recommended',provider:'QA',url:'https://example.test/entry',status:'published',order:i+1}));
   await route.fulfill({response:r,body:await r.text()+'\nwindow.GERMAN_LIBRARY_CONTENT.resources.push(...'+JSON.stringify(rows)+');'});
  });
  await c.addInitScript(()=>{window.testAccount=sessionStorage.getItem('test-account');});
  const p=await c.newPage();p.on('pageerror',e=>error.push(e.message));p.on('dialog',d=>void d.accept());
  const go=async path=>assert.equal((await p.goto(origin+path)).status(),200,path);
  const a='11111111-1111-4111-8111-111111111111',b='22222222-2222-4222-8222-222222222222';
  async function account(id){await p.evaluate(id=>{sessionStorage.setItem('test-account',id);window.testAccount=id;document.dispatchEvent(new CustomEvent('gl:auth-changed'));},id);}
  await go('/practice.html');await account(a);await p.getByRole('heading',{name:'مرکز تمرین'}).waitFor();
  assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
  assert.equal(await p.locator('#practiceSummary').isVisible(),false);
  await p.getByRole('checkbox',{name:'فعال‌کردن پیشرفت روی این دستگاه'}).check();
  await p.getByRole('combobox',{name:'سطح هدف'}).selectOption('B1+');
  await p.getByRole('button',{name:'ذخیرهٔ تنظیمات'}).click();
  await p.locator('#practiceSummary').waitFor();
  await go('/media.html?mode=watch&kind=Cartoon&level=A2');
  const box=p.locator('.media-track-slot').filter({hasText:'QA Cartoon'});await box.waitFor();
  await box.getByRole('button',{name:'ذخیره برای بعد'}).click();
  assert.equal(await box.getByRole('button',{name:'در فهرست برای بعد'}).getAttribute('aria-pressed'),'true');
  await box.getByRole('button',{name:'تکمیل کردم'}).click();
  assert.equal(await box.getByRole('button',{name:'تکمیل شده'}).getAttribute('aria-pressed'),'true');
  await p.reload();assert.equal(await p.locator('#mediaType').inputValue(),'Cartoon');
  await go('/practice.html');
  await p.getByRole('link',{name:'QA Cartoon'}).waitFor();
  assert.equal(await p.locator('#weeklyProgress').getAttribute('value'),'1');
  assert.equal(await p.getByRole('combobox',{name:'سطح هدف'}).inputValue(),'B1+');
  await account(b);
  assert.equal(await p.locator('#practiceSummary').isVisible(),false);
  assert.equal(await p.getByRole('link',{name:'QA Cartoon'}).count(),0);
  await account(a);await p.getByRole('link',{name:'QA Cartoon'}).waitFor();
  await p.getByRole('button',{name:'شروع ضبط',exact:false}).click();
  await p.getByText('میکروفون فعال است.',{exact:false}).waitFor();await p.waitForTimeout(700);
  await p.getByRole('button',{name:'پایان ضبط'}).click();
  await p.locator('#practiceAudio').waitFor();assert.ok((await p.locator('#practiceAudio').getAttribute('src')).startsWith('blob:'));
  await p.getByRole('button',{name:'حذف ضبط'}).click();assert.equal(await p.locator('#practiceAudio').isVisible(),false);
  await p.getByRole('button',{name:'پاک‌کردن دادهٔ این تمرین'}).click();
  assert.equal(await p.locator('#practiceSummary').isVisible(),false);
  await p.reload();assert.equal(await p.locator('#practiceSummary').isVisible(),false);
  assert.deepEqual(outbound,[]);assert.deepEqual(unexpected,[]);assert.deepEqual(error,[]);
  console.log('Practice browser PASS: album/filter links, opt-in, per-account isolation, save/done/reload, fake microphone record/stop/replay/delete; no network writes.');
 }finally{await browser.close();server.close();}
})().catch(err=>{console.error(err);process.exit(1);});
