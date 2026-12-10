/* Chromium test of catalog UI in both languages; no real backend or accounts. */
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const http=require('node:http');
const path=require('node:path');
const {chromium}=require(process.env.PLAYWRIGHT_DIR||'playwright');
const root=path.resolve(__dirname,'../dist');
const localeDir=process.env.LEXIPFAD_LOCALE_DIR;
const localeFiles=['learner-i18n.js','learner-shell.css'];
const mime={'.html':'text/html;charset=utf-8','.js':'application/javascript','.css':'text/css','.png':'image/png','.webp':'image/webp','.woff2':'font/woff2'};
const routes=[
 ['/index.html','#landing-title','Lerne Deutsch mit Dingen, die du magst.','آلمانی را از چیزی که دوست داری یاد بگیر.'],
 ['/books.html','h1','Bibliothek','کتابخانه'],
 ['/levels.html','h1','Wähle dein Sprachniveau','سطح زبانت را انتخاب کن'],
 ['/level.html','#levelTitle','Deutsch A1 · Anfänger','Deutsch A1 · مبتدی'],
 ['/course.html?id=unknown-book','h1','Buch oder Paket nicht gefunden','کتاب یا بسته پیدا نشد'],
 ['/resources.html','h1','Deutsch üben','تمرین مهارت‌ها'],
 ['/resource.html?id=unknown-material','h1','Material nicht verfügbar','منبع در دسترس نیست'],
 ['/roadmap.html','h1','Dein Deutsch-Lernweg','مسیر یادگیری آلمانی'],
 ['/special.html','h1','Auswahl','منتخب‌های ویژه']
];
(async()=>{
 const server=http.createServer(async(req,res)=>{
  try{
   const url=new URL(req.url,'http://127.0.0.1'),pathname=decodeURIComponent(url.pathname);
   const full=path.resolve(root,'.'+pathname);assert.ok(full.startsWith(root+path.sep));
   res.setHeader('content-type',mime[path.extname(full)]||'application/octet-stream');
   if(localeDir&&pathname.startsWith('/assets/')&&localeFiles.includes(path.basename(pathname)))return res.end(await fs.readFile(path.join(localeDir,path.basename(pathname))));
   if(pathname==='/assets/backend.js')return res.end('window.GLBackend={hydrate:async()=>{},getStatus:()=>({status:"ready"}),isCloudMode:()=>false,currentUser:()=>window.lexQAUser||null};');
   const data=await fs.readFile(full);
   if(localeDir&&pathname.endsWith('.html'))return res.end(data.toString().replace('<head>','<head><script src="assets/learner-i18n.js"></script><link rel="stylesheet" href="assets/learner-shell.css">'));
   return res.end(data);
  }catch{res.statusCode=404;res.end();}
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const origin='http://127.0.0.1:'+server.address().port;
 const browser=await chromium.launch({executablePath:process.env.LEXIPFAD_TEST_CHROMIUM||undefined,args:['--no-sandbox']});
 try{
 for(const lang of ['de','fa']){
  const c=await browser.newContext({viewport:{width:320,height:832},reducedMotion:'reduce'});
  await c.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
  if(lang==='fa')await c.addCookies([{name:'lexipfad_language',value:'fa',url:origin}]);
  const p=await c.newPage(),errors=[];p.setDefaultTimeout(5000);p.on('pageerror',err=>errors.push(err.message));
  const l=(de,fa)=>lang==='de'?de:fa;
  const goto=async route=>assert.equal((await p.goto(origin+route)).status(),200);
  for(const width of [320,390,1440]){
   await p.setViewportSize({width,height:832});
   for(const [route,sel,de,fa] of routes){
    await goto(route);
    await p.locator(sel).waitFor();
    assert.equal((await p.locator(sel).textContent()).trim(),l(de,fa),route);
    assert.deepEqual(await p.evaluate(()=>[document.documentElement.lang,document.documentElement.dir]),[lang,l('ltr','rtl')],route);
    assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),route+' overflow at '+width);
   }
  }
  await goto('/index.html');
  assert.match(await p.title(),/Lexipfad/);
  assert.deepEqual(await p.locator('#levelGrid a .level-code').allTextContents(),['A1','A2','B1','B2','C1','C2']);
  await p.evaluate(()=>{window.lexQAUser={id:'11111111-1111-4111-8111-111111111111'};document.dispatchEvent(new CustomEvent('gl:auth-changed'));});
  await p.getByRole('heading',{name:l('Mein Lernbereich','فضای یادگیری من')}).waitFor();
  assert.equal(await p.locator('#learnerNextLink').textContent(),l('Zur Bibliothek','رفتن به کتابخانه'));
  await goto('/books.html');
  assert.equal(await p.locator('#bookSearch').getAttribute('placeholder'),l('Titel, Text oder Verlag','عنوان، توضیحات یا ناشر'));
  assert.ok(await p.getByRole('link',{name:l('Buch ansehen','مشاهده کتاب')}).count());
  await p.locator('#bookSearch').fill('zzzz-no-title');
  await p.getByRole('heading',{name:l('Keine Bücher gefunden','کتابی یافت نشد')}).waitFor();
  await goto('/course.html?id=startenwir-a1');
  assert.ok(await p.locator('#courseHeader .meta-pill').count());
  assert.equal(await p.locator('#courseHeader h1').textContent(),await p.evaluate(()=>GL.getCourse(GL.getContent(),'startenwir-a1').title),'authored title unchanged');
  await goto('/resources.html');
  await p.locator('#q').fill('zzzz-no-resource');
  await p.getByRole('heading',{name:l('Keine Treffer mit diesen Filtern','نتیجه‌ای با این فیلترها پیدا نشد')}).waitFor();
  await goto('/roadmap.html');assert.equal(await p.locator('#pathLevel').textContent(),'A1');
  assert.deepEqual(errors,[]);await c.close();
  console.log('Catalog locale browser PASS: '+lang+'; nine pages, 3 widths, A1 default, localized filters/cards/status and unchanged book title.');
 }
 }finally{await browser.close();server.close();}
})().catch(err=>{console.error(err);process.exit(1);});
