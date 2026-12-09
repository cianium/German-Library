/* Synthetic browser QA; no published lesson or account is needed. */
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const http=require('node:http');
const path=require('node:path');
const {chromium}=require(process.env.PLAYWRIGHT_DIR||'playwright');
const source=path.resolve(process.env.LEX_LEARN_ROOT||path.join(__dirname,'..'));
const overlay=process.env.LEX_LEARN_OVERLAY;
const type={'.html':'text/html;charset=utf-8','.css':'text/css;charset=utf-8','.js':'application/javascript;charset=utf-8','.svg':'image/svg+xml','.png':'image/png'};
(async()=>{
 const server=http.createServer(async(req,res)=>{
  try{
   const u=new URL(req.url,'http://127.0.0.1'),file=path.resolve(source,'.'+u.pathname);
   if(!file.startsWith(source+path.sep))throw Error();
   const local=overlay&&['/learn.html','/assets/lex-learning.js','/assets/lex-learning.css'].includes(u.pathname)?path.join(overlay,path.basename(file)):file;
   res.setHeader('content-type',type[path.extname(file)]||'application/octet-stream');res.end(await fs.readFile(local));
  }catch{res.writeHead(404).end();}
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const b=await chromium.launch({executablePath:process.env.LEXIPFAD_TEST_CHROMIUM||undefined,args:['--no-sandbox']});
 try{
  const c=await b.newContext({viewport:{width:320,height:844},hasTouch:true,reducedMotion:'reduce'}),p=await c.newPage();
  const base='http://127.0.0.1:'+server.address().port,traffic=[],errors=[];
  p.on('pageerror',e=>errors.push(e.message));
  await c.route('**/*',r=>{if(r.request().url().startsWith(base+'/')&&r.request().method()==='GET')return r.continue();traffic.push(r.request().url());return r.abort();});
  await c.addInitScript(()=>{
   window.testGermanVoice=false;window.played=[];
   window.SpeechSynthesisUtterance=class{constructor(text){this.text=text;}};
   Object.defineProperty(window,'speechSynthesis',{value:{cancel:()=>{},getVoices:()=>[{lang:'de-DE',localService:false},...(window.testGermanVoice?[{lang:'de-DE',localService:true}]:[])],speak:u=>window.played.push([u.text,u.voice.localService])}});
  });
  const click=name=>p.getByRole('button',{name,exact:true}).click();
  await p.goto(base+'/learn.html');
  assert.equal(await p.locator('html').getAttribute('lang'),'de');
  assert.equal(await p.locator('#learnMap button').count(),7);
  assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  assert.ok((await p.locator('#learnMap button').first().boundingBox()).height>=44);
  await click('wohnst');assert.match(await p.locator('#learnFeedback').innerText(),/Noch nicht/);
  assert.equal(await p.locator('#learnNext').isVisible(),false);
  await click('wohne');assert.match(await p.locator('#learnCount').innerText(),/1 von 7/);
  await click('Nächster Schritt');assert.equal(await p.evaluate(()=>document.activeElement.id),'learnExerciseTitle');
  await click('Satz hören');assert.match(await p.locator('#learnVoiceState').innerText(),/Keine deutsche Stimme/);
  assert.deepEqual(await p.evaluate(()=>played),[]);
  await p.evaluate(()=>{window.testGermanVoice=true;});await click('Satz hören');
  assert.deepEqual(await p.evaluate(()=>played),[['Ich trinke Wasser.',true]]);
  assert.equal(await p.locator('#learnQuote').isVisible(),false);
  await click('Satz lesen');assert.equal(await p.locator('#learnQuote').innerText(),'Ich trinke Wasser.');
  await click('Wasser');await click('Nächster Schritt');
  await click('auf dem Tisch');await click('Nächster Schritt');
  await p.getByLabel('Dein Satz').fill('Ich lerne Deutsch.');await click('Prüfen');await click('Nächster Schritt');
  await click('Ein Ort für Bücher');await click('Nächster Schritt');
  await click('Heute');await p.getByRole('button',{name:'Heute',exact:true}).dispatchEvent('click');await click('lerne');await click('ich');await click('Deutsch');
  assert.match(await p.locator('#learnCount').innerText(),/6 von 7/);
  await click('Nächster Schritt');await click('Ich habe laut gesprochen');
  assert.match(await p.locator('#learnFeedback').innerText(),/keine Bewertung/);
  assert.match(await p.locator('#learnCount').innerText(),/7 von 7/);
  await p.locator('.lex-learn-tip summary').click();await click('Tipp hören');assert.equal(await p.evaluate(()=>played.at(-1)[1]),true);
  await p.reload();assert.match(await p.locator('#learnCount').innerText(),/0 von 7/);
  await p.getByRole('button',{name:'Sprache: Persisch'}).click();await p.waitForFunction(()=>document.documentElement.lang==='fa');
  assert.equal(await p.locator('html').getAttribute('dir'),'rtl');
  await click('جمله‌سازی');assert.equal(await p.locator('#learnExerciseTitle').innerText(),'جمله‌سازی');
  assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  assert.equal(await p.locator('#learnExercise').evaluate(n=>getComputedStyle(n).animationName),'none');
  await p.setViewportSize({width:1440,height:1000});
  assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  assert.deepEqual(traffic,[]);assert.deepEqual(errors,[]);
  console.log('Learning Lab QA: seven drills, local-only voice, no data transmission, keyboard focus, 320px German/Persian, reduced motion and reset PASS');
 }finally{await b.close();await new Promise(r=>server.close(r));}
})().catch(err=>{console.error(err);process.exit(1);});
