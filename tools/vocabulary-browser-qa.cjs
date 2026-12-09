/* Actual practice page; mocked API and session only; no external traffic. */
const assert=require('node:assert/strict');
const fs=require('node:fs/promises'),http=require('node:http'),path=require('node:path');
const {chromium}=require(process.env.PLAYWRIGHT_DIR||'playwright');
const root=path.resolve(__dirname,'..');
const userA='11111111-1111-4111-8111-111111111111',userB='22222222-2222-4222-8222-222222222222';
const entry={id:'33333333-3333-4333-8333-333333333333',word:'die Bibliothek',meaning:'کتابخانه',level:'A1',category:'Alltag',example:'Ich lese ein Buch.',article:'die',plural:'Bibliotheken'};
const card={...entry,id:'44444444-4444-4444-8444-444444444444',direction:'de-fa',version:0};
(async()=>{
 const server=http.createServer(async(req,res)=>{
  const loc=new URL(req.url,'http://127.0.0.1');
  if(loc.pathname==='/practice.html'||loc.pathname.startsWith('/assets/')){
   const file=path.resolve(root,'.'+loc.pathname);
   if(!file.startsWith(root+path.sep)){res.writeHead(404).end();return;}
   if(loc.pathname.endsWith('.js')&&!['/assets/learner-i18n.js','/assets/vocabulary.js'].includes(loc.pathname)){
    res.setHeader('content-type','application/javascript');return res.end('');
   }
   const types={'.html':'text/html;charset=utf-8','.css':'text/css','.js':'application/javascript','.png':'image/png','.webp':'image/webp','.woff2':'font/woff2'};
   try{res.setHeader('content-type',types[path.extname(file)]||'application/octet-stream');return res.end(await fs.readFile(file));}catch{}
  }
  res.writeHead(404).end();
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 let browser;
 try{
  browser=await chromium.launch({executablePath:process.env.LEXIPFAD_TEST_CHROMIUM||undefined,args:['--no-sandbox']});
  const base='http://127.0.0.1:'+server.address().port,context=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,reducedMotion:'reduce'});
  const calls=[],errors=[],external=[],saved=new Map([[userA,[]],[userB,[]]]);
  let available=true,reviewed=0,goal=5;
  await context.addInitScript(({userA})=>{
   window.fixtureUser=userA;
   window.GLBackend={getClient:()=>({auth:{getSession:async()=>({data:{session:window.fixtureUser?{user:{id:window.fixtureUser},access_token:'fixture-'+window.fixtureUser}:null}})}})};
  },{userA});
  await context.route('**/*',async route=>{
   const request=route.request(),url=new URL(request.url());
   if(url.origin!==base){external.push(url.href);return route.abort();}
   if(url.pathname!=='/api/vocabulary')return route.continue();
   if(request.method()==='GET')return route.fulfill({json:{available}});
   const owner=request.headers().authorization?.replace('Bearer fixture-','');
   assert.ok(saved.has(owner));const body=request.postDataJSON();calls.push({owner,body});
   const items=saved.get(owner);let result;
   if(body.action==='list')result={entries:items.filter(i=>!body.search||i.word.includes(body.search)),total:items.length,due:items.length&&!reviewed?1:0,new:items.length?1:0,reviewedToday:reviewed};
   else if(body.action==='save'){assert.equal(body.word,entry.word);assert.equal(body.meaning,entry.meaning);assert.equal(body.level,'A1');items.push(entry);result={created:true,id:entry.id};}
   else if(body.action==='due')result=items.length&&!reviewed?[card]:[];
   else if(body.action==='review'){assert.equal(body.rating,3);assert.equal(body.version,0);assert.match(body.requestId,/^[a-f0-9-]{36}$/);reviewed++;result={version:1,due:'2026-12-10T00:00:00Z'};}
   else if(body.action==='progress')result={goal,today:owner===userA?reviewed:0,xp:owner===userA?reviewed*5:0,level:1,streak:owner===userA?reviewed:0,weekDays:owner===userA?reviewed:0,calendar:[{day:'2026-12-09',words:owner===userA?reviewed:0}],achievements:owner===userA&&reviewed?['first-review']:[]};
   else if(body.action==='goal'){goal=body.goal;result={goal};}
   else if(body.action==='article-recent')result=owner===userA?[{slug:'fixture-reading',title:'Fixture reading',position:42,completed:false}]:[];
   else if(body.action==='history')result=[{word:entry.word,rating:3,reviewed_at:'2026-12-09T00:00:00Z'}];
   else if(body.action==='delete'){items.splice(0);result={deleted:true};}
   else throw Error('Unexpected request '+JSON.stringify(body));
   return route.fulfill({json:{data:result}});
  });
  const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());
  await page.goto(base+'/practice.html');
  await page.locator('#lexVocabBody').waitFor();
  await page.waitForFunction(()=>document.querySelector('#lexVocabStatus').textContent.includes('bereit'));
  const add=page.locator('#lexVocabAdd');
  await add.locator('[name=word]').fill(entry.word);await add.locator('[name=meaning]').fill(entry.meaning);await add.locator('[name=level]').selectOption('A1');await add.locator('[name=category]').fill('Alltag');
  await add.locator('button[type=submit]').click();
  await page.locator('#lexVocabList').getByText(entry.word,{exact:true}).waitFor();
  assert.equal(await page.locator('#lexVocabNext').isDisabled(),true);
  const search=page.locator('#lexVocabSearch');await search.locator('[name=search]').fill('Bibliothek');await search.locator('button[type=submit]').click();
  await page.waitForFunction(()=>!document.querySelector('#lexVocabStart').disabled);
  assert.equal(calls.filter(c=>c.body.action==='list').at(-1).body.search,'Bibliothek');
  await page.locator('#lexVocabStart').click();
  await page.waitForFunction(word=>document.querySelector('#lexVocabQuestion').textContent===word,entry.word);
  assert.equal(await page.locator('#lexVocabAnswer').isVisible(),false);
  await page.locator('#lexVocabReveal').click();
  assert.equal(await page.locator('#lexVocabBack').textContent(),entry.meaning);
  await page.locator('[data-rating="3"]').click();await page.waitForFunction(()=>document.querySelector('#lexVocabCard').hidden);
  assert.equal(reviewed,1);
  await page.waitForFunction(()=>document.querySelector('#lexLearningSummary').textContent.includes('XP 5'));
  await page.locator('#lexLearningGoal select').selectOption('10');await page.locator('#lexLearningGoal button').click();
  await page.waitForFunction(()=>document.querySelector('#lexDailyProgress').max===10);
  await page.locator('#lexVocabHistory summary').click();await page.locator('#lexVocabHistoryList li').waitFor();assert.match(await page.locator('#lexVocabHistoryList').textContent(),/Bibliothek/);
  await page.evaluate(user=>{window.fixtureUser=user;document.dispatchEvent(new CustomEvent('gl:auth-changed'));},userB);
  await page.waitForFunction(()=>document.querySelector('#lexVocabStatus').textContent.includes('bereit'));
  assert.equal(await page.locator('#lexVocabList').getByText(entry.word,{exact:true}).count(),0);
  assert.equal(await page.locator('#lexVocabHistoryList').textContent(),'');
  assert.equal(await page.locator('#lexVocabQuestion').textContent(),'');
  await page.evaluate(()=>{window.fixtureUser=null;document.dispatchEvent(new CustomEvent('gl:auth-changed'));});
  await page.locator('#lexVocabLogin').waitFor();assert.equal(await page.locator('#lexVocabBody').isVisible(),false);
  await page.evaluate(()=>localStorage.setItem('lexipfad_language','fa'));await page.reload();
  await page.locator('#lexVocabBody').waitFor();assert.equal(await page.locator('html').getAttribute('dir'),'rtl');
  assert.equal(await page.locator('#lexVocabTitle').textContent(),'واژه‌های من');
  const overflow=await page.evaluate(()=>document.querySelector('#vocabulary').scrollWidth>document.querySelector('#vocabulary').clientWidth+2);assert.equal(overflow,false);
  assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
  console.log('Vocabulary browser QA PASS: real page, bilingual/RTL, form values, search, reveal, rating, history, account isolation and no external traffic.');
 }finally{if(browser)await browser.close();server.close();}
})().catch(err=>{console.error(err);process.exit(1);});
