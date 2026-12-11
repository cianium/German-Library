/* Integration QA for learner-i18n + the media/reading/practice UI. No external traffic or actual test bank. */
const assert=require('node:assert/strict');
const fs=require('node:fs/promises'),http=require('node:http'),path=require('node:path');
const {chromium}=require(process.env.PLAYWRIGHT_DIR||'playwright');
const root=path.resolve(__dirname,'..');
const mime={'.html':'text/html;charset=utf-8','.css':'text/css','.js':'application/javascript','.png':'image/png','.woff2':'font/woff2'};
const rows=Array.from({length:5},(_,i)=>({id:'qa-film-'+i,title:'Prüfungsfilm '+i,type:'Film',description:'Originaltitel',collection:'media',level:'A1',skill:'Hören',priority:'recommended',provider:'QA',url:'https://example.invalid/entry',status:'published',order:i+1}));
(async()=>{
 const server=http.createServer(async(req,res)=>{
  try{
   const url=new URL(req.url,'http://127.0.0.1'),file=path.resolve(root,'.'+url.pathname);
   if(!file.startsWith(root+'/'))throw Error();
   res.setHeader('content-type',mime[path.extname(file)]||'application/octet-stream');res.end(await fs.readFile(file));
  }catch{res.writeHead(404).end();}
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 let browser;
 try{
  browser=await chromium.launch({executablePath:process.env.LEXIPFAD_TEST_CHROMIUM||undefined,args:['--no-sandbox']});
  const base='http://127.0.0.1:'+server.address().port;
  const c=await browser.newContext({viewport:{width:320,height:820},reducedMotion:'reduce'});
  const unknown=[],readerRequests=[],errors=[];
  await c.route('**/*',async r=>{
    const u=new URL(r.request().url());
    if(u.origin!==base){unknown.push(u.href);return r.abort();}
    if(r.request().frame().url().startsWith(base+'/reader.html')) readerRequests.push(u.pathname);
    if(u.pathname==='/assets/backend.js')return r.fulfill({contentType:'text/javascript',body:"window.GLBackend={hydrate:async()=>{},getStatus:()=>({status:'ready'}),isCloudMode:()=>false,currentUser:()=>null};"});
    if(u.pathname==='/data/content.js'){
     const res=await r.fetch();
     return r.fulfill({response:res,body:await res.text()+'\nwindow.GERMAN_LIBRARY_CONTENT.resources.push(...'+JSON.stringify(rows)+');'});
    }
    if(u.pathname==='/api/placement')return r.fulfill({json:{enabled:false}});
    return r.continue();
  });
  const p=await c.newPage();p.setDefaultTimeout(7500);p.on('pageerror',e=>errors.push(e.message));
  const readLocale=async(lang,dir)=>{
   assert.equal(await p.locator('html').getAttribute('lang'),lang);
   assert.equal(await p.locator('html').getAttribute('dir'),dir);
  };
  const fit=async()=>assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  await p.goto(base+'/media.html?mode=watch');
  await p.getByRole('heading',{name:'Auf Deutsch sehen'}).waitFor();
  await readLocale('de','ltr');await fit();
  await p.getByRole('searchbox',{name:'Suche'}).waitFor();
  await p.getByRole('heading',{name:'Prüfungsfilm 0',exact:true}).waitFor();
  await p.getByRole('button',{name:'Weiter in Filme'}).click();
  await p.waitForFunction(()=>document.querySelector('#media-list-Film').scrollLeft>25);
  await p.getByRole('button',{name:'Zurück in Filme'}).click();
  await p.waitForFunction(()=>document.querySelector('#media-list-Film').scrollLeft===0);
  await p.goto(base+'/reader.html');
  await p.getByRole('heading',{name:'Ein kurzer Besuch · Beispiel A1'}).waitFor();
  await p.getByRole('button',{name:'Bibliothek',exact:true}).first().click();
  const dialog=p.getByRole('dialog',{name:'Bibliothek'});
  await dialog.getByRole('button',{name:'Wort hören'}).waitFor();
  assert.equal(await dialog.locator('[lang=fa]').first().textContent(),'کتابخانه');
  await dialog.getByRole('button',{name:'Schließen'}).click();
  for(const path of ['/assets/backend.js','/assets/app.js','/data/content.js','/assets/vendor/supabase-js-2.117.2.js','/assets/runtime-config.js'])assert.ok(!readerRequests.includes(path),'Reader requested '+path);
  await p.getByRole('button',{name:'Sprache: Persisch'}).click();
  await p.getByRole('heading',{name:'Ein kurzer Besuch · نمونهٔ A1'}).waitFor();
  await readLocale('fa','rtl');await fit();
  await p.goto(base+'/placement.html');
  await p.getByRole('heading',{name:'سنجش تشخیصی'}).waitFor();
  await p.evaluate(()=>LexLocale.setLanguage('de'));
  await p.getByRole('heading',{name:'Niveau-Check'}).waitFor();
  await p.getByText('Der Test ist noch nicht verfügbar.',{exact:false}).waitFor();
  await p.goto(base+'/practice.html');
  await p.getByRole('heading',{name:'Lernen',exact:true}).waitFor();
  await p.getByText('Dieser Fortschritt gilt für Gäste auf diesem Gerät.').waitFor();
  await p.getByRole('checkbox',{name:'Fortschritt auf diesem Gerät speichern'}).check();
  await p.getByRole('button',{name:'Einstellungen speichern'}).click();
  await p.getByText('Einstellungen gespeichert.',{exact:true}).waitFor();await fit();
  assert.deepEqual(errors,[]);assert.deepEqual(unknown,[]);
  console.log('German/Persian media, private reader, placement and practice integration passed; no external traffic.');
 }finally{if(browser)await browser.close();server.close();}
})().catch(err=>{console.error(err);process.exit(1);});
