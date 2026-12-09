/* DOM regression for typed media detail. Endpoint and catalog records are synthetic. */
const assert=require('node:assert/strict');
const fs=require('node:fs/promises'),http=require('node:http'),path=require('node:path');
const {chromium}=require(process.env.PLAYWRIGHT_DIR||'playwright');
const root=path.resolve(__dirname,'..');
const mime={'.html':'text/html;charset=utf-8','.css':'text/css','.js':'application/javascript','.png':'image/png','.woff2':'font/woff2'};
const episode=(season,number,title,url='https://media.example.invalid/episode',extra)=>({season,number,title,url,...extra});
const rows=[
 {id:'qa-series',type:'Series',title:'QA series',mediaDetails:{year:2024,creator:'QA Creator',episodes:[
  episode(2,2,'Last'),episode(1,2,'Second',undefined,{durationMinutes:33,description:'<b>Text stays literal</b>',study:{text:'Ich lese ein Buch.\n<em>Ein sicherer Text.</em>',rights:'owned',source:'QA eigener Text'}}),episode(1,1,'<em>Sample label</em>'),
 ]}},
 {id:'qa-invalid',type:'Series',title:'QA invalid',mediaDetails:{episodes:[
   episode(1,1,'HTTP blocked','http://media.example.invalid/bad'),episode(1,2,'Credentials blocked','https://qa@media.example.invalid/bad'),
   episode(0,1,'Zero blocked'),episode(1,3,'Protocol blocked','javascript:void(0)'),
 ]}},
 {id:'qa-podcast',type:'Podcast',title:'QA podcast',url:'',mediaDetails:{episodes:[episode(1,1,'Audio episode')]}},
 {id:'qa-music',type:'Music',title:'QA music',mediaDetails:{year:2021,creator:'QA Artist',album:'QA Album'}},
 {id:'qa-film',type:'Film',title:'QA film',url:'https://media.example.invalid/film.mp4',mediaDetails:{year:2020,creator:'Film Author',study:{text:'Ich lese.',rights:'owned',source:'QA',cues:[{start:0,end:2,text:'Ich lese.'},{start:2,end:4,text:'Guten Morgen.'}]}}},
 {id:'qa-paper',type:'PDF',title:'QA handout',collection:'level',storagePath:'qa/handout.pdf',url:''},
 {id:'qa-draft',type:'Cartoon',title:'QA draft',status:'draft',mediaDetails:{episodes:[episode(1,1,'Do not expose draft link','https://media.example.invalid/private-draft')]}},
 {id:'qa-course-paper',type:'PDF',title:'QA private course resource',courseId:'qa-draft-course',collection:'library'}
].map((item,i)=>({url:'https://media.example.invalid/original',description:'Original text',collection:'media',level:'A1',skill:'Hören',priority:'recommended',provider:'QA',status:'published',order:i+9000,...item}));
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
  const base='http://127.0.0.1:'+server.address().port,c=await browser.newContext({viewport:{width:320,height:820},reducedMotion:'reduce'});
  const outbound=[],errors=[];
  await c.route('**/*',async r=>{
    const url=new URL(r.request().url());if(url.origin!==base){outbound.push(url.href);return r.abort();}
    if(url.pathname==='/assets/backend.js')return r.fulfill({contentType:'text/javascript',body:`(()=>{let n=0;window.GLBackend={hydrate:async()=>{},getStatus:()=>({status:'ready'}),isCloudMode:()=>false,currentUser:()=>null,resolveResourceUrl:async()=>++n===1?'':'https://files.example.invalid/handout.pdf',requireStaff:async()=>({allowed:window.testStaff===true})};})()`});
    if(url.pathname==='/data/content.js'){
     const res=await r.fetch();
     return r.fulfill({response:res,body:await res.text()+'\nwindow.GERMAN_LIBRARY_CONTENT.resources.push(...'+JSON.stringify(rows)+');window.GERMAN_LIBRARY_CONTENT.courses.push({id:"qa-draft-course",title:"Draft course",status:"draft"});'});
    }
    // Standalone UI mode for pre-integration check only; normal execution tests the real catalog normalizer.
    if(process.env.TYPED_UI_ONLY==='1'&&url.pathname==='/assets/app.js'){
     const res=await r.fetch();
     const index=Object.fromEntries(rows.map(row=>[row.id,row.mediaDetails??{}]));
     return r.fulfill({response:res,body:await res.text()+'\n(()=>{const original=GL.getResource,m='+JSON.stringify(index)+';GL.getResource=(c,id)=>{const row=original(c,id);return row?{...row,mediaDetails:m[id]}:row;};})();'});
    }
    return r.continue();
  });
  const p=await c.newPage();p.setDefaultTimeout(7500);p.on('pageerror',err=>errors.push(err.message));
  const open=id=>p.goto(base+'/resource.html?id='+id);
  await open('qa-series');
  await p.getByRole('heading',{name:'QA series',exact:true}).waitFor();
  assert.equal(await p.title(),'QA series · Lexipfad');
  await p.getByText('QA Creator',{exact:true}).waitFor();
  await p.getByText('2024',{exact:true}).waitFor();
  const season1=p.locator('#mediaEpisodes .resource-season').nth(0),season2=p.locator('#mediaEpisodes .resource-season').nth(1);
  assert.match(await season1.locator(':scope > summary').textContent(),/Staffel 1/);
  assert.match(await season2.locator(':scope > summary').textContent(),/Staffel 2/);
  assert.equal(await season1.evaluate(el=>el.open),true);
  assert.equal(await season2.evaluate(el=>el.open),false);
  assert.deepEqual(await season1.locator('h3').allTextContents(),['<em>Sample label</em>','Second']);
  assert.equal(await season1.locator('em').count(),0);
  await season1.locator('.resource-study summary').click();
  const study=season1.locator('.resource-study-text');
  assert.equal(await study.getAttribute('data-lex-word-surface'),'');
  assert.equal(await study.locator('p').first().textContent(),'Ich lese ein Buch.');
  assert.equal(await study.locator('p').last().textContent(),'<em>Ein sicherer Text.</em>');
  assert.equal(await study.locator('em').count(),0);
  assert.equal(await p.locator('#mediaEpisodes a[href^="http:"]').count(),0);
  const external=season1.getByRole('link',{name:/Folge ansehen: Second/});
  assert.equal(await external.getAttribute('target'),'_blank');
  assert.match(await external.getAttribute('rel'),/noreferrer/);
  assert.equal(await season1.locator('.resource-episode-kicker').nth(1).textContent(),'Folge 2 · 33 Min.');
  await p.locator('#jumpToEpisodes').click();
  assert.equal(await p.evaluate(()=>document.activeElement.id),'episodesTitle');
  await season2.locator(':scope > summary').click();
  await season2.getByRole('heading',{name:'Last'}).waitFor();
  assert.equal(await p.locator('iframe, video, audio').count(),0);
  assert.equal(await p.locator('.mobile-bottom-nav [aria-current=page]').getAttribute('href'),'media.html?mode=watch');
  assert.match(await p.locator('#crumbs a').last().getAttribute('href'),/mode=watch&kind=Series/);
  if(process.env.LEXIPFAD_MEDIA_CAPTURE_DIR){await p.setViewportSize({width:390,height:844});await p.locator('#episodesTitle').scrollIntoViewIfNeeded();await p.screenshot({path:process.env.LEXIPFAD_MEDIA_CAPTURE_DIR+'/series-mobile.png'});}

  for(const width of [320,390,768,1440]){
   await p.setViewportSize({width,height:820});
   assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  }
  await open('qa-invalid');
  await p.getByRole('heading',{name:'QA invalid'}).waitFor();
  assert.equal(await p.locator('#mediaEpisodes').count(),0);
  await open('qa-podcast');
  await p.getByRole('heading',{name:'Podcast-Folgen'}).waitFor();
  assert.equal(await p.locator('#mediaEpisodes .resource-season').count(),0);
  assert.equal(await p.locator('#mediaEpisodes li').count(),1);
  assert.equal(await p.locator('#openResourceLink').isVisible(),false);
  assert.equal(await p.locator('#resourceLinkStatus').textContent(),'');
  await open('qa-music');
  await p.getByText('QA Album',{exact:true}).waitFor();
  assert.equal(await p.locator('#mediaEpisodes').count(),0);
  assert.equal(await p.locator('[data-resource-kind="listen"]').count(),1);
  await open('qa-film');
  await p.getByText('Film Author',{exact:true}).waitFor();
   assert.equal(await p.locator('video').count(),0);
   await p.locator('#mainPlayerArea [data-player-open]').click();
   assert.equal(await p.locator('video').count(),1);
   assert.equal(await p.locator('video').getAttribute('preload'),'none');
   assert.equal(await p.locator('video').evaluate(v=>v.autoplay),false);
   await p.locator('.resource-study summary').click();
   assert.equal(await p.locator('.resource-cues li').count(),2);
   await p.locator('#mainPlayerArea [data-player-host] button').click();
   assert.equal(await p.locator('video').count(),0);
  assert.equal(await p.getByText('Wrong Album',{exact:true}).count(),0);
  await p.context().addCookies([{name:'lexipfad_language',value:'fa',url:base}]);
  await p.setViewportSize({width:320,height:820});
  await open('qa-paper');
  await p.getByRole('heading',{name:'QA handout'}).waitFor();
  await p.getByRole('button',{name:'تلاش دوباره',exact:true}).click();
  const file=p.getByRole('link',{name:'باز کردن منبع (زبانهٔ جدید)'});
  await file.waitFor();
  assert.equal(await file.getAttribute('href'),'https://files.example.invalid/handout.pdf');
  assert.equal(await file.evaluate(e=>document.activeElement===e),true);
  assert.equal(await p.locator('[data-resource-kind="read"]').count(),1);
  await p.locator('#resourceSourceNote').waitFor();
  await open('qa-course-paper');
  await p.getByRole('heading',{name:'منبع در دسترس نیست'}).waitFor();
  await open('qa-draft&preview=1');
  await p.getByRole('heading',{name:'منبع در دسترس نیست'}).waitFor();
  await c.addInitScript(()=>{window.testStaff=true;});
  await open('qa-draft&preview=1');
  await p.getByRole('heading',{name:'QA draft'}).waitFor();
  assert.equal(await p.locator('a[href*="private-draft"]').count(),0);
  assert.equal(await p.locator('#mediaEpisodes').count(),0);
  assert.deepEqual(outbound,[]);assert.deepEqual(errors,[]);
  console.log('Typed resources passed: German and Persian, ordered seasons, podcasts/music/handout, signed retry, publication guards, zero external requests.');
 }finally{if(browser)await browser.close();server.close();}
})().catch(err=>{console.error(err);process.exit(1);});
