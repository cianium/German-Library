/* Local fixture: real admin entry point and catalog validation, no live media fetches. */
const assert=require('node:assert/strict'),http=require('node:http'),path=require('node:path'),fs=require('node:fs/promises');
const {chromium}=require(process.env.PLAYWRIGHT_DIR||'playwright');
const root=path.join(__dirname,'..',process.env.LEX_ADMIN_MEDIA_ROOT||'.');
const backend=`
window.GLBackend={hydrate:async()=>{},getStatus:()=>({status:'ready'}),isCloudMode:()=>false,isStaff:()=>true,
 requireStaff:async()=>({allowed:true,demo:true,role:'demo'}),
 currentUser:()=>null,currentRole:()=>'demo'};
`;
(async()=>{
 const exactApp=process.env.LEX_ADMIN_MEDIA_APP_SOURCE?await fs.readFile(process.env.LEX_ADMIN_MEDIA_APP_SOURCE):null;
 const server=http.createServer(async(req,res)=>{
  try{const u=new URL(req.url,'http://127.0.0.1'),p=path.resolve(root,'.'+u.pathname);if(!p.startsWith(path.resolve(root)+path.sep))throw Error();
   const mime={'.html':'text/html;charset=utf-8','.css':'text/css','.js':'application/javascript','.png':'image/png','.woff2':'font/woff2'};
   res.setHeader('content-type',mime[path.extname(p)]||'application/octet-stream');res.end(await fs.readFile(p));
  }catch{res.statusCode=404;res.end();}
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const origin='http://127.0.0.1:'+server.address().port;
 const browser=await chromium.launch({executablePath:process.env.LEXIPFAD_TEST_CHROMIUM||undefined,args:['--no-sandbox']});
 try{
 for(const width of [320,390,1440]){
   const context=await browser.newContext({viewport:{width,height:844},reducedMotion:width===320?'reduce':'no-preference',hasTouch:width<600}),p=await context.newPage(),errors=[];
   p.on('pageerror',e=>errors.push(e.message));
   let keepChanges=false,confirmationCount=0;
   p.on('dialog',d=>{confirmationCount++;return keepChanges?d.dismiss():d.accept();});
   await context.route('**/*',async r=>{
    const url=new URL(r.request().url());if(url.origin!==origin)return r.abort();
    if(url.pathname==='/assets/backend.js')return r.fulfill({contentType:'text/javascript',body:backend});
    if(exactApp&&url.pathname==='/assets/app.js')return r.fulfill({contentType:'text/javascript',body:exactApp});
    return r.continue();
   });
   await p.goto(origin+'/admin.html');await p.locator('#adminApp').waitFor();
   await p.locator('[data-quick="media"]').click();
   const form=p.locator('#resourceForm'),detail=p.locator('#independentMediaDetails'),episode=p.locator('.media-episode-card');
   const type=form.locator('select[name="type"]'),title=form.locator('input[name="title"]'),save=form.locator('button[type="submit"]');
   const pick=async kind=>{await p.locator('#newMediaType').selectOption(kind);await p.locator('#addMedia').click();await form.waitFor();};
   const field=(i,name)=>episode.nth(i).getByLabel(name,{exact:true});
   const link='https://example.test/first.mp4';
   await pick('Series');
   const dialog=p.getByRole('dialog',{name:'منبع جدید'}), close=dialog.getByRole('button',{name:'بستن'}), heading=dialog.getByRole('heading',{name:'منبع جدید'});
   const active=locator=>locator.evaluate(n=>document.activeElement===n);
   assert.equal(await active(heading),true,'heading is focused without opening the keyboard');
   assert.equal(await p.locator('.admin-editor').evaluate(n=>n.scrollTop),0);
   assert.equal(await p.locator('main').evaluate(n=>n.inert),true);
   assert.equal(await p.locator('.admin-editor').evaluate(n=>getComputedStyle(n).animationName),width===320?'none':'admin-editor-enter');
   assert.deepEqual(await close.evaluate(n=>[n.offsetWidth,n.offsetHeight]),[44,44]);
   await p.keyboard.press('Tab');assert.equal(await active(close),true);
   await p.keyboard.press('Shift+Tab');assert.equal(await active(form.locator('#cancelEdit')),true);
   await p.keyboard.press('Tab');assert.equal(await active(close),true);
   await title.fill('پیش‌نویس آزمایشی');
   keepChanges=true;await p.keyboard.press('Escape');
   assert.equal(confirmationCount,1);assert.equal(await dialog.isVisible(),true);
   assert.equal(await title.inputValue(),'پیش‌نویس آزمایشی');
   keepChanges=false;await p.keyboard.press('Escape');
   assert.equal(confirmationCount,2);await dialog.waitFor({state:'hidden'});
   assert.equal(await active(p.locator('#addMedia')),true,'focus returns to the opener');
   assert.equal(await p.locator('main').evaluate(n=>n.inert),false);
   await pick('Series');assert.equal(await p.locator('.admin-editor').evaluate(n=>n.scrollTop),0);
   await title.fill('سریال آزمایشی');
   await p.locator('#addMediaEpisode').click();
   assert.equal(await p.evaluate(()=>document.activeElement?.labels?.[0]?.textContent),'عنوان قسمت');
   await field(0,'عنوان قسمت').fill('عنوان نخست');
   await field(0,'شمارهٔ فصل').fill('2');
   await field(0,'پیوند امن قسمت').fill('http://example.test/wrong');
   await save.click();await p.locator('#mediaDetailsError').waitFor();
   assert.match(await p.locator('#mediaDetailsError').textContent(),/HTTPS/);
   await field(0,'پیوند امن قسمت').fill(link);
   await field(0,'مدت قسمت (دقیقه، اختیاری)').fill('10.5');
   await field(0,'توضیح قسمت (اختیاری)').fill('جزئیات آزمایشی');
   await type.selectOption('Music');await detail.getByLabel('آلبوم (اختیاری)').fill('آلبوم موقت');
   await type.selectOption('Series');
   assert.equal(await field(0,'عنوان قسمت').inputValue(),'عنوان نخست');
   assert.equal(await field(0,'شمارهٔ فصل').inputValue(),'2');
   await p.locator('#addMediaEpisode').click();
   await field(1,'عنوان قسمت').fill('قسمت دوم');await field(1,'پیوند امن قسمت').fill('https://example.test/second.mp4');
   await field(1,'شمارهٔ قسمت').fill('1');
   await save.click();await p.locator('#mediaDetailsError').waitFor();
   assert.match(await p.locator('#mediaDetailsError').textContent(),/تکراری/);
   await episode.nth(1).getByRole('button',{name:'حذف این قسمت'}).click();
   await form.locator('select[name=status]').selectOption('published');
   await save.click();await form.waitFor({state:'hidden'});
   const view=p.locator('#mediaAdminList article').filter({hasText:'سریال آزمایشی'});
   assert.match(await view.textContent(),/۱ قسمت/);
   assert.deepEqual(await p.evaluate(()=>GL.getContent().resources.find(r=>r.title==='سریال آزمایشی')?.mediaDetails),{episodes:[{season:2,number:1,title:'عنوان نخست',url:link,durationMinutes:10.5,description:'جزئیات آزمایشی'}]});
   await view.getByRole('button',{name:'ویرایش'}).click();await form.waitFor();
   assert.equal(await field(0,'پیوند امن قسمت').inputValue(),link);
   await p.locator('#cancelEdit').click();
   await p.reload();await p.locator('[data-quick="media"]').click();
   await view.waitFor();
   await pick('Podcast');await title.fill('پادکست آزمایشی');await p.locator('#addMediaEpisode').click();
   assert.equal(await field(0,'شمارهٔ فصل').count(),0);
   await field(0,'پیوند امن قسمت').fill('https://example.test/audio.mp3');await field(0,'عنوان قسمت').fill('صوت نخست');
   await save.click();try{await form.waitFor({state:'hidden',timeout:6000});}catch(e){throw Error('Podcast save: '+await p.evaluate(()=>JSON.stringify({invalid:[...document.querySelectorAll('#resourceForm :invalid')].map(n=>({name:n.name,id:n.id,message:n.validationMessage})),notice:document.querySelector('#mediaDetailsError')?.textContent,toasts:[...document.querySelectorAll('[role=status],.toast')].map(n=>n.textContent).filter(Boolean).slice(-8)})));}
   assert.equal(await p.evaluate(()=>GL.getContent().resources.find(r=>r.title==='پادکست آزمایشی')?.mediaDetails.episodes[0].season),1);
   await pick('Film');await title.fill('فیلم آزمایشی');
   assert.equal(await p.locator('#mediaEpisodeEditor').isVisible(),false);
   await detail.getByLabel('سال انتشار (اختیاری)').fill('2026');
   await detail.getByLabel('کارگردان یا سازنده (اختیاری)').fill('سازندهٔ آزمایشی');
   assert.equal(await detail.getByLabel('مدت رسانه (دقیقه)').isVisible(),true);
   await detail.getByLabel('مدت رسانه (دقیقه)').fill('82');
   await form.locator('input[name=url]').fill('https://example.test/film');
   await save.click();await form.waitFor({state:'hidden'});
   const film=await p.evaluate(()=>GL.getContent().resources.find(r=>r.title==='فیلم آزمایشی'));
   assert.deepEqual(film.mediaDetails,{year:2026,creator:'سازندهٔ آزمایشی'});assert.equal(film.durationMinutes,82);
   const search=p.getByRole('searchbox',{name:'جست‌وجو در رسانه‌ها'}),list=p.locator('#mediaAdminList'),
     filterType=p.getByLabel('فیلتر نوع رسانه'),filterStatus=p.getByLabel('فیلتر وضعیت رسانه'),
     reset=p.getByRole('button',{name:'پاک کردن فیلترها'}),summary=p.locator('#mediaResultCount');
   await search.fill('سازنده آزمايشي');
   assert.equal(await list.locator('article').count(),1);
   assert.match(await list.locator('article').innerText(),/فیلم آزمایشی/);
   assert.match(await summary.textContent(),/^۱ از /);
   assert.equal(await active(search),true,'search keeps text input focused');
   await filterType.focus();await filterType.selectOption('Series');
   assert.match(await list.innerText(),/عنوان دیگری وارد کن|فیلترها را پاک کن/);
   assert.match(await summary.textContent(),/^۰ از /);
   assert.equal(await active(filterType),true);
   assert.equal(await p.locator('#newMediaType').inputValue(),'Film','filter never changes creation type');
   await reset.click();
   assert.equal(await active(search),true);
   assert.equal(await reset.isDisabled(),true);
   await search.fill('آزمايشي');
   await filterStatus.selectOption('published');
   assert.equal(await list.locator('article').count(),1);
   assert.match(await list.locator('article').innerText(),/سریال آزمایشی/);
   const itemEdit=list.getByRole('button',{name:'ویرایش'});
   await itemEdit.focus();
   await p.evaluate(()=>document.dispatchEvent(new CustomEvent('gl:content-synced')));
   assert.equal(await active(itemEdit),true,'sync replaces rows without losing the active edit button');
   await itemEdit.click();await form.waitFor();
   await title.fill('سریال با عنوان جدید');
   await form.locator('select[name=status]').selectOption('draft');
   await save.click();await form.waitFor({state:'hidden'});
   assert.equal(await list.locator('article').count(),0);
   assert.equal(await active(summary),true,'when an edited row leaves the filter, focus moves to the result count');
   await reset.click();
   assert.equal(await filterStatus.inputValue(),'');
   assert.equal(await search.inputValue(),'');
   await pick('Cartoon');await p.locator('#addMediaEpisode').click();assert.equal(await field(0,'شمارهٔ فصل').isVisible(),true);
   assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),true);
   assert.equal(await p.locator('.admin-editor').evaluate(n=>n.scrollWidth<=n.clientWidth+2),true);
   assert.deepEqual(errors,[]);await context.close();console.log('PASS admin media editor '+width+'px');
 }
 }finally{await browser.close();server.close();}
})().catch(err=>{console.error(err);process.exit(1);});
