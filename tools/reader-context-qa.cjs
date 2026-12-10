const {chromium}=require(process.env.PLAYWRIGHT_DIR||'playwright');
const {execFileSync}=require('node:child_process');
const fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path');
const http=require('node:http'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..');
(async()=>{
 const temp=await fs.mkdtemp(path.join(os.tmpdir(),'lex-reader-'));
 const fixture=path.join(temp,'fixture.epub');
 execFileSync('python3',['-c',`import sys,zipfile
with zipfile.ZipFile(sys.argv[1],'w') as z:
 z.writestr('mimetype','application/epub+zip')
 z.writestr('META-INF/container.xml','<container><rootfiles><rootfile full-path="Book/content.opf"/></rootfiles></container>')
 z.writestr('Book/content.opf','<package><metadata><title>Reader Fixture</title></metadata><manifest><item id="c" href="one.xhtml" media-type="application/xhtml+xml"/><item id="d" href="two.xhtml" media-type="application/xhtml+xml"/></manifest><spine><itemref idref="c"/><itemref idref="d"/></spine></package>')
 z.writestr('Book/one.xhtml','<html><body><p>Fixture one.</p></body></html>',compress_type=zipfile.ZIP_DEFLATED)
 z.writestr('Book/two.xhtml','<html><body><p>Fixture two.</p><p>Alpha steht im selben Absatz. Beta wird getrennt erklärt.</p><p>Testwort im dritten Absatz.</p></body></html>',compress_type=zipfile.ZIP_DEFLATED)
 `,fixture]);
 const server=http.createServer(async(req,res)=>{
  try{
   const url=new URL(req.url,'http://127.0.0.1'),file=path.join(root,url.pathname);
   const mime={'.js':'application/javascript','.css':'text/css','.html':'text/html'};
   if(!file.startsWith(root+'/'))throw Error();
   res.setHeader('Content-Type',mime[path.extname(file)]||'application/octet-stream');
   res.end(await fs.readFile(file));
  }catch{res.writeHead(404).end();}
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 let browser;
 try{
  browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_EXECUTABLE_PATH,args:['--no-sandbox','--disable-dev-shm-usage']});
  const context=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,reducedMotion:'reduce'});
  const page=await context.newPage(),outgoing=[],pageErrors=[];
  const base='http://127.0.0.1:'+server.address().port;
  await context.addCookies([{name:'lexipfad_language',value:'fa',url:base}]);
  await context.route('**/*',r=>{if(r.request().url().startsWith(base+'/'))return r.continue();outgoing.push(r.request().url());return r.abort();});
  page.on('pageerror',e=>pageErrors.push(e.message));
  await page.addInitScript(()=>{
   let paused=false;
   window.played=[];
   window.SpeechSynthesisUtterance=class{constructor(text){this.text=text;}};
   Object.defineProperty(window,'speechSynthesis',{value:{
    getVoices:()=>[{lang:'de-DE',localService:true}],speak:u=>window.played.push(u),cancel:()=>{paused=false},
    pause:()=>{paused=true;},resume:()=>{paused=false;},get paused(){return paused;}
   }});
  });
  const catalog=base+'/books.html';
  for(const width of [320,390,1440]){
   await page.setViewportSize({width,height:844});await page.goto(catalog);
   await page.locator('#bookCount').waitFor();
   await page.waitForFunction(()=>document.querySelector('#allBooksGrid .gl-book-card'));
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  }
  const fixtureBook=await page.evaluate(()=>GL.getBooks(GL.getContent())[0]);
  await page.locator('#bookSearch').fill(fixtureBook.title);
  assert.equal(await page.locator('#bookResults').isVisible(),true);
  assert.equal(await page.locator('#allBooksList').isVisible(),false);
  assert.equal(await page.locator('#booksGrid a').first().isVisible(),true);
  await page.reload();
  await page.waitForFunction(()=>!document.querySelector('#bookResults').hidden);
  assert.equal(await page.locator('#bookSearch').inputValue(),fixtureBook.title);
  await page.locator('#bookType').selectOption(fixtureBook.bookType);
  assert.equal(await page.locator('#bookResults').isVisible(),true);
  await page.locator('#bookSearch').fill('zzzz-title-does-not-exist');
  assert.equal(await page.locator('#bookEmpty').isVisible(),true);
  await page.locator('#clearBookFilters').click();
  assert.equal(await page.evaluate(()=>document.activeElement.id),'bookSearch');
  assert.equal(new URL(page.url()).search,'');
  assert.equal(await page.locator('#allBooksList').isVisible(),true);
  await page.locator('#allBooksList summary').click();
  assert.equal(await page.locator('#allBooksGrid .gl-book-card').first().isVisible(),true);
  await page.setViewportSize({width:390,height:844});
  const reader=base+'/reader.html';
  for(const locale of ['de','fa']){
    await context.addCookies([{name:'lexipfad_language',value:locale,url:base}]);
    for(const width of [320,390,1440]){
      await page.setViewportSize({width,height:844});
      await page.goto(reader);
      await page.locator('#readerText p').first().waitFor();
      assert.equal(await page.locator('html').getAttribute('lang'),locale);
      const firstLine=await page.locator('#readerText p').first().boundingBox();
      assert.ok(firstLine.y < 430,`Reader line starts at ${firstLine.y}px in ${locale} at ${width}px`);
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
      const targets=await page.locator('.reader-topbar-inner a, .reader-topbar-inner button, .reader-chapter-tools button, .reader-file-cta').evaluateAll(nodes=>nodes.map(n=>n.getBoundingClientRect().height));
      assert.ok(targets.every(height=>height>=44),`44px controls in ${locale} at ${width}px: ${targets}`);
    }
    await page.setViewportSize({width:320,height:844});
    const saveSampleWord=async (word,note)=>{
      const trigger=page.locator(`[data-word=${word}]`).first();
      await trigger.focus();await page.keyboard.press('Enter');
      const grammar=page.locator('#dialogDefinition .reader-definition-grammar');
      assert.equal(await grammar.textContent(),note);
      assert.equal(await grammar.getAttribute('lang'),locale);
      await page.locator('#dialogSave').focus();await page.keyboard.press('Enter');
      await page.keyboard.press('Escape');
      assert.equal(await trigger.evaluate(el=>document.activeElement===el),true);
    };
    await saveSampleWord('ruhig',locale==='de'?'Adjektiv':'صفت');
    await saveSampleWord('geöffnet',locale==='de'?'Partizip II: geöffnet':'صفت مفعولی: geöffnet');
    const reviewStart=page.locator('#reviewStart');
    const reviewDue=page.locator('#reviewDue');
    const reviewAnswer=page.locator('#reviewAnswer .reader-definition-grammar');
    await reviewStart.focus();await page.keyboard.press('Enter');
    assert.equal(await page.evaluate(()=>document.activeElement.id),'reviewReveal');
    await page.keyboard.press('Enter');
    assert.equal(await reviewAnswer.textContent(),locale==='de'?'Adjektiv':'صفت');
    await page.locator('#reviewGot').focus();await page.keyboard.press('Enter');
    assert.equal(await reviewStart.evaluate(el=>document.activeElement===el),true,'Continue with the next due word');
    await page.keyboard.press('Enter');
    await page.keyboard.press('Enter');
    await page.locator('#reviewAgain').focus();await page.keyboard.press('Enter');
    assert.equal(await reviewStart.isDisabled(),true);
    assert.equal(await page.evaluate(()=>document.activeElement.id),'review-title','No due words: focus the review heading');
    assert.match(await reviewDue.textContent(),locale==='de'?/keine Wörter fällig/:/واژه‌ای برای مرور موعددار نیست/);
    await page.evaluate(()=>{localStorage.removeItem('lexipfad.reader.words.v1');localStorage.removeItem('lexipfad.reader.review.v1');});
    await page.reload();await page.locator('#readerText p').first().waitFor();
  }
  await page.setViewportSize({width:390,height:844});
  await page.locator('[data-word=Bibliothek]').first().tap();
  assert.match(await page.locator('#dialogDefinition').textContent(),/کتابخانه/);
  const studyDialog=page.getByRole('dialog',{name:'Bibliothek'});
  const mobileDialog=await studyDialog.boundingBox();
  assert.ok(Math.abs(mobileDialog.y+mobileDialog.height-844)<2,'Mobile dialog is anchored to bottom');
  assert.equal(await studyDialog.getByRole('button',{name:'بستن'}).evaluate(node=>node===document.activeElement),true);
  await studyDialog.getByRole('button',{name:'بستن'}).click();
  assert.equal(await page.evaluate(()=>document.activeElement.dataset.word),'Bibliothek');
  await page.locator('[data-word=Bibliothek]').first().tap();
  assert.equal(await page.locator('#dialogContext').textContent(),'Am Samstag besuche ich die Bibliothek.');
  await page.locator('#dialogListen').click();
  assert.equal(await page.locator('#dialogStop').isEnabled(),true);
  await page.locator('#dialogStop').click();
  assert.equal(await page.locator('#dialogStop').isDisabled(),true);
  await page.locator('#dialogSave').click();
  assert.equal(await page.locator('#dialogSave').isDisabled(),true);
  await page.locator('#dialogCoach').click();
  await page.locator('.lex-word-dialog[open]').waitFor();
  assert.equal(await page.locator('#lexWordTitle').textContent(),'Bibliothek');
  assert.match(await page.locator('.lex-word-context').textContent(),/Am Samstag besuche ich die Bibliothek\./);
  assert.equal(await page.locator('#wordDialog').isVisible(),false);
  await page.keyboard.press('Escape');
  assert.equal(await page.evaluate(()=>document.activeElement.dataset.word),'Bibliothek');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Enter');
  assert.equal(await page.locator('#dialogWord').textContent(),'Dort');
  await page.keyboard.press('Escape');
  await page.locator('[data-word=ruhig]').dispatchEvent('pointerdown',{button:0,isPrimary:true,pointerType:'touch'});
  await page.waitForFunction(()=>document.querySelector('#dialogWord').textContent==='ruhig'&&document.querySelector('#wordDialog').open);
  await page.keyboard.press('Escape');
  await page.locator('#readerSettings summary').click();
  await page.locator('#readerSize').selectOption('large');
  await page.locator('#readerFile').setInputFiles(fixture);
  await page.waitForFunction(()=>document.querySelector('#readerBook').textContent==='Reader Fixture');
  await page.locator('#readerNext').click();
  await page.waitForFunction(()=>document.activeElement.id==='readerChapter');
  await page.locator('[data-word=Beta]').tap();
  assert.equal(await page.locator('#dialogContext').textContent(),'Beta wird getrennt erklärt.');
  assert.match(await page.locator('#dialogDefinition').textContent(),/نداریم/);
  assert.equal(await page.locator('#dialogLookup').getAttribute('href'),'https://www.dwds.de/wb/Beta');
  assert.match(await page.locator('#dialogLookup').getAttribute('rel'),/noreferrer/);
  await page.keyboard.press('Escape');
  await page.locator('#readerRate').selectOption('0.75');
  await page.locator('#readerSpeak').click();
  assert.match(await page.evaluate(()=>played.at(-1).text),/Alpha/);
  assert.equal(await page.evaluate(()=>played.at(-1).rate),0.75);
  await page.locator('#readerPause').click();
  assert.equal(await page.evaluate(()=>speechSynthesis.paused),true);
  await page.locator('#readerPause').click();
  assert.equal(await page.evaluate(()=>speechSynthesis.paused),false);
  await page.locator('#readerStop').click();
  await page.reload();
  await page.locator('#readerFile').setInputFiles(fixture);
  await page.waitForFunction(()=>document.querySelector('#readerChapter').textContent.includes('2 از 2'));
  assert.match(await page.locator('.current-paragraph').textContent(),/Alpha/);
  assert.equal(await page.locator('#readerSize').inputValue(),'large');
  await page.locator('#readerFile').setInputFiles({name:'invalid.epub',mimeType:'application/epub+zip',buffer:Buffer.from('bad')});
  await page.waitForFunction(()=>document.querySelector('#readerStatus').textContent.includes('باز نشد'));
  assert.equal(await page.locator('#readerSpeak').isEnabled(),true);
  assert.equal(await page.locator('#readerText').getAttribute('aria-busy'),'false');
  await page.locator('#wordList [lang=de]').first().click();
  assert.equal(await page.locator('#dialogWord').textContent(),'Bibliothek');
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('#dialogContextGroup').isVisible(),false);
  await page.locator('#readerSettings summary').click();
  await page.evaluate(()=>{speechSynthesis.getVoices=()=>[{lang:'de-DE',localService:false}];});
  await page.locator('#readerSpeak').click();
  assert.match(await page.locator('#readerAudioStatus').textContent(),/آفلاین آلمانی پیدا نشد/);
  assert.equal(await page.evaluate(()=>played.length),0);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  assert.deepEqual(outgoing,[]);
  assert.deepEqual(pageErrors,[]);
  console.log('Customer catalog and reader browser QA passed: mobile reading-first, bottom sheet, keyboard, context, private lookup, compressed two-chapter EPUB, vocabulary, local speech controls (mock), and reopen persistence.');
 }finally{if(browser)await browser.close();await new Promise(r=>server.close(r));await fs.rm(temp,{recursive:true,force:true});}
})().catch(err=>{console.error(err);process.exitCode=1;});
