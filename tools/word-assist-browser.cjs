/* Chromium test for standalone word-assist; zero third-party traffic. */
const assert=require('node:assert/strict');
const fs=require('node:fs/promises'),http=require('node:http'),path=require('node:path');
const {chromium}=require(process.env.PLAYWRIGHT_DIR||'playwright');
const root=path.resolve(__dirname,'..');
const article='<article id="paper" data-lex-word-surface lang="de"><p id="prose">Heute gehe ich in die Bibliothek. Hier ist es ruhig.</p><p><a id="link" href="#prose">Wort</a> bleibt ein Link.</p><p lang="fa" id="fa-prose">یک عبارت Buch باز است.</p><p id="editable" contenteditable>Bibliothek</p></article><p id="outside">Die Bibliothek hat heute offen.</p><div id="readerText" data-lex-word-surface><p data-reader-row id="private-reader">Die Bibliothek hat heute offen.</p></div><button id="opener">Open via reader</button>';
(async()=>{
 const server=http.createServer(async(req,res)=>{
  const loc=new URL(req.url,'http://127.0.0.1');
  if(loc.pathname==='/'){
   res.setHeader('content-type','text/html;charset=utf-8');
   const lang=loc.searchParams.get('lang')==='fa'?'fa':'de',dir=lang==='fa'?'rtl':'ltr';
   return res.end(`<!doctype html><html lang="${lang}" dir="${dir}"><head><meta charset="utf-8"><link rel="stylesheet" href="/assets/word-assist.css"><script defer src="/assets/word-assist.js"></script></head><body>${article}</body></html>`);
  }
  if(loc.pathname==='/assets/word-assist.js'||loc.pathname==='/assets/word-assist.css'){
   res.setHeader('content-type',loc.pathname.endsWith('.js')?'application/javascript':'text/css');
   return res.end(await fs.readFile(path.join(root,'.'+loc.pathname)));
  }
  res.writeHead(404).end();
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 let browser;
 try{
  browser=await chromium.launch({executablePath:process.env.LEXIPFAD_TEST_CHROMIUM||undefined,args:['--no-sandbox']});
  const base='http://127.0.0.1:'+server.address().port,c=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,reducedMotion:'reduce'});
  const api=[],vocab=[],external=[],errors=[];
  let available=false;
  await c.route('**/*',async r=>{
   const request=r.request(),url=new URL(request.url());
   if(url.origin!==base){external.push(url.href);return r.abort();}
   if(url.pathname==='/api/vocabulary'){vocab.push({method:request.method(),body:request.postDataJSON()});return r.fulfill({json:request.method()==='GET'?{available:true}:{data:{created:true,id:'fixture-id'}}});}
   if(url.pathname!=='/api/coach')return r.continue();
   api.push({method:request.method(),headers:request.headers(),body:request.postDataJSON()});
   if(request.method()==='GET')return r.fulfill({json:{available,voice:false}});
   return r.fulfill({json:{answer:{meaning:'Eine Bibliothek hat Bücher.',translation:'<b>کتابخانه</b>',practice:'Was liest du?'}}});
  });
  await c.addInitScript(()=>{
   window.localVoice=false;window.voicesSpoken=[];window.cancelled=0;window.tokenRead=0;window.authenticated=false;
   window.SpeechSynthesisUtterance=class{constructor(text){this.text=text;}};
   Object.defineProperty(window,'speechSynthesis',{value:{
    getVoices:()=>[{lang:'de-DE',localService:false},...(window.localVoice?[{lang:'de-DE',localService:true}]:[])],
    speak:line=>window.voicesSpoken.push({text:line.text,local:line.voice.localService}),cancel:()=>window.cancelled++,
   }});
   window.LexWordAuth={async getAccessToken(){window.tokenRead++;return window.authenticated?'fake-unit-access-token':'';}};
  });
  const p=await c.newPage();p.setDefaultTimeout(7500);p.on('pageerror',err=>errors.push(err.message));
  const select=async(id,term)=>p.evaluate(({id,term})=>{
   const node=document.getElementById(id).firstChild,index=node.textContent.indexOf(term);
   const r=document.createRange();r.setStart(node,index);r.setEnd(node,index+term.length);
   const s=getSelection();s.removeAllRanges();s.addRange(r);
  },{id,term});
  await p.goto(base+'/');
  await p.waitForFunction(()=>window.LexWordAssist);
  const marker=p.locator('.lex-word-entry');
  for(const [id,term] of [['outside','Bibliothek'],['link','Wort'],['private-reader','Bibliothek'],['fa-prose','Buch'],['editable','Bibliothek']]){
   await select(id,term);await p.waitForTimeout(20);
   assert.equal(await marker.isVisible(),false,id+' must stay untouched');
  }
  await select('prose','Bibliothek');
  await marker.click();
  const dialog=p.getByRole('dialog',{name:'Bibliothek'});
  assert.equal(await dialog.locator('blockquote').textContent(),'Heute gehe ich in die Bibliothek.');
  await dialog.getByText('Bibliothek: Ein Ort mit Büchern.',{exact:true}).waitFor();
  assert.equal(await dialog.getByRole('button',{name:'Schließen'}).evaluate(el=>el===document.activeElement),true);
  assert.equal(api.length,0);
  assert.equal(vocab.length,0);
  await dialog.getByText('Artikel: die',{exact:true}).waitFor();
  await dialog.getByText('Plural: Bibliotheken',{exact:true}).waitFor();
  await dialog.getByRole('button',{name:'Wort hören'}).click();
  await dialog.getByText('Keine deutsche Offline-Stimme verfügbar.',{exact:false}).waitFor();
  assert.equal(await p.evaluate(()=>voicesSpoken.length),0);
  await p.evaluate(()=>{window.localVoice=true;});
  await dialog.getByRole('button',{name:'Satz hören'}).click();
  assert.deepEqual(await p.evaluate(()=>voicesSpoken),[{text:'Heute gehe ich in die Bibliothek.',local:true}]);
  await dialog.getByRole('button',{name:'Zum Wiederholen merken'}).click();
  assert.deepEqual(await p.evaluate(()=>JSON.parse(localStorage.getItem('lexipfad.reader.words.v1'))),['Bibliothek']);
  await dialog.getByText('KI-Hilfe (optional)',{exact:true}).click();
  const ask=dialog.getByRole('button',{name:'Erklärung anfragen'}),consent=dialog.getByRole('checkbox');
  assert.equal(await ask.isEnabled(),false);assert.equal(api.length,0);
  await consent.check();await ask.click();
  await dialog.getByText('Es wurde kein Text gesendet.',{exact:false}).waitFor();
  assert.deepEqual(api.map(x=>x.method),['GET']);assert.equal(await p.evaluate(()=>tokenRead),0);
  available=true;
  await ask.click();await dialog.getByText('Melde dich für die KI-Hilfe an.',{exact:false}).waitFor();
  assert.deepEqual(api.map(x=>x.method),['GET','GET']);
  await p.evaluate(()=>{window.authenticated=true;});
  await dialog.getByRole('textbox').fill('Heute lese ich.');
  await ask.click();
  await dialog.getByText('<b>کتابخانه</b>',{exact:true}).waitFor();
  assert.equal(await dialog.locator('.lex-word-answer b').count(),0);
  assert.deepEqual(api.map(x=>x.method),['GET','GET','GET','POST']);
  assert.equal(api[3].headers.authorization,'Bearer fake-unit-access-token');
  assert.deepEqual(api[3].body,{mode:'word',language:'de',level:'A1',word:'Bibliothek',context:'Heute lese ich.',consent:true});
  await dialog.getByRole('button',{name:'In meine Wortliste'}).click();
  assert.equal(await dialog.getByRole('textbox',{name:'Bedeutung auf Persisch'}).inputValue(),'کتابخانه');
  assert.equal(vocab.length,0);
  await dialog.getByRole('button',{name:'Im Konto speichern'}).click();
  await dialog.getByText('In deiner Wortliste und deinen Karten gespeichert.',{exact:true}).waitFor();
  assert.deepEqual(vocab.map(x=>x.method),['GET','POST']);
  assert.deepEqual(vocab[1].body,{action:'save',word:'Bibliothek',meaning:'کتابخانه',context:'Heute gehe ich in die Bibliothek.',article:'die',plural:'Bibliotheken'});
  await p.keyboard.press('Escape');
  await dialog.waitFor({state:'hidden'});
  await select('prose','die Bibliothek');
  await p.getByRole('button',{name:'Text erklären'}).click();
  const phraseDialog=p.getByRole('dialog',{name:'die Bibliothek'});
  await phraseDialog.waitFor();
  assert.equal(await phraseDialog.getByRole('button',{name:'Zum Wiederholen merken'}).count(),0);
  assert.equal(api.length,4);
  await phraseDialog.getByText('KI-Hilfe (optional)',{exact:true}).click();
  await phraseDialog.getByRole('checkbox').check();
  await phraseDialog.getByRole('button',{name:'Erklärung anfragen'}).click();
  await phraseDialog.getByText('<b>کتابخانه</b>',{exact:true}).waitFor();
  assert.deepEqual(api[5].body,{mode:'phrase',message:'die Bibliothek',language:'de',level:'A1',context:'Heute gehe ich in die Bibliothek.',consent:true});
  await p.keyboard.press('Escape');
  await phraseDialog.waitFor({state:'hidden'});
  const holding=await p.evaluate(()=>{
   getSelection().removeAllRanges();const el=document.querySelector('#prose'),n=el.firstChild,index=n.textContent.indexOf('ruhig'),r=document.createRange();r.setStart(n,index);r.setEnd(n,index+5);const box=r.getBoundingClientRect();
   const x=(box.left+box.right)/2,y=(box.top+box.bottom)/2;
   el.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,isPrimary:true,pointerType:'touch',pointerId:6,button:0,clientX:x,clientY:y}));
   return {x,y};
  });
  assert.ok(holding.x>0);
  const held=p.getByRole('dialog',{name:'ruhig'});await held.waitFor();
  assert.equal(await held.locator('blockquote').textContent(),'Hier ist es ruhig.');
  await held.getByRole('button',{name:'Schließen'}).click();
  await p.locator('#opener').focus();
  await p.evaluate(()=>LexWordAssist.open({word:'Buch',context:'Das ist ein Buch.',opener:document.getElementById('opener')}));
  await p.getByRole('dialog',{name:'Buch'}).waitFor();
  await p.keyboard.press('Escape');
  await p.waitForFunction(()=>document.activeElement.id==='opener');
  await p.goto(base+'/?lang=fa');
  await select('prose','Bibliothek');
  await p.getByRole('button',{name:'کمک واژه'}).click();
  const Persian=p.getByRole('dialog',{name:'Bibliothek'});
  await Persian.getByText('کتابخانه',{exact:true}).waitFor();
  await Persian.getByRole('button',{name:'بستن'}).waitFor();
  assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  assert.deepEqual(external,[]);assert.deepEqual(errors,[]);
  console.log('Word assist passed: selected prose, mobile long press, reader opener/focus, DE/FA, local speech/save, consent/auth and text-only rendering.');
 }finally{if(browser)await browser.close();server.close();}
})().catch(err=>{console.error(err);process.exit(1);});
