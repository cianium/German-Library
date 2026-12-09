/* Local-only Chromium QA; synthetic QA fixtures never enter the catalog. */
const assert=require('node:assert/strict');
const path=require('node:path');
const fs=require('node:fs/promises');
const http=require('node:http');
const {chromium}=require(process.env.PLAYWRIGHT_DIR||'playwright');
const root=path.resolve(__dirname,'..');
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8'};
const mock=`window.GLBackend={hydrate:async()=>{},getStatus:()=>({status:'ready'}),isCloudMode:()=>false,currentUser:()=>window.testAccount?{id:window.testAccount}:null,currentRole:()=>'learner'};`;
const fixtures=[
  ['Film','qa-film','QA Film','A2'],
  ['Film','qa-film-c2','QA Film C2','C2'],
  ['Series','qa-series','QA Series','B1'],
  ['Cartoon','qa-cartoon-1','QA Cartoon 1','A2','راهنماي يادگيري'],
  ['Cartoon','qa-cartoon-2','QA Cartoon 2','A2'],
  ['Cartoon','qa-cartoon-3','QA Cartoon 3','A2'],
  ['Cartoon','qa-cartoon-4','QA Cartoon 4','A2'],
  ['Cartoon','qa-cartoon-5','QA Cartoon 5','A2'],
  ['Podcast','qa-podcast','QA Podcast','A2'],
  ['Music','qa-music','QA Music','B1'],
  ['Article','qa-article','QA Article','A1']
].map(([type,id,title,level,description='QA'],i)=>({id,title,type,description,collection:'media',level,courseId:'',skill:'Hören',priority:'recommended',provider:'QA',url:'https://example.test/entry',status:'published',order:i+1,featured:id==='qa-film',...(id==='qa-podcast'?{mediaDetails:{creator:'QA Presenter',episodes:[{season:1,number:1,title:'QA Folge',url:'https://example.test/qa.mp3',study:{text:'QA Testtext.',rights:'owned',source:'QA',cues:[{start:0,end:2,text:'Guten Tag!'}]}}]}}:id==='qa-music'?{mediaDetails:{creator:'QA Künstler',album:'QA Album'}}:{})}));
(async()=>{
  const server=http.createServer(async(req,res)=>{
    try{
      const url=new URL(req.url,'http://127.0.0.1'),full=path.resolve(root,'.'+decodeURIComponent(url.pathname));
      assert.ok(full.startsWith(root+path.sep));
      res.setHeader('content-type',types[path.extname(full)]||'application/octet-stream');
      res.end(await fs.readFile(full));
    }catch{res.statusCode=404;res.end();}
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  let browser;
  try{
    browser=await chromium.launch({executablePath:process.env.LEXIPFAD_TEST_CHROMIUM||undefined,args:['--no-sandbox']});
    const origin='http://127.0.0.1:'+server.address().port;
    const context=await browser.newContext({viewport:{width:320,height:820},reducedMotion:'reduce'});
    const errors=[], writes=[], outbound=[];
    await context.addCookies([{name:'lexipfad_language',value:'fa',url:origin}]);
    await context.route('**/*',async route=>{
      const req=route.request(),url=new URL(req.url());
      if(url.origin!==origin){outbound.push(url.origin);return route.abort();}
      if(!['GET','HEAD'].includes(req.method()))writes.push(url.pathname);
      if(url.pathname==='/assets/backend.js')return route.fulfill({contentType:'text/javascript',body:mock});
      if(url.pathname==='/data/content.js'){
        const res=await route.fetch();
        return route.fulfill({response:res,body:await res.text()+'\nwindow.GERMAN_LIBRARY_CONTENT.resources='+JSON.stringify(fixtures)+';'});
      }
      return route.continue();
    });
    const page=await context.newPage();
    page.on('pageerror',err=>errors.push(err.message));
    const expectCurrent=mode=>page.locator('.media-mode [aria-current="page"]').getAttribute('href').then(href=>assert.equal(new URL(href).searchParams.get('mode'),mode));
    const fits=()=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2).then(result=>assert.ok(result));
    const go=async url=>assert.equal((await page.goto(origin+url)).status(),200);
    await go('/media.html?mode=watch&kind=Podcast&level=A2');
    await expectCurrent('watch');
    await fits();
    assert.equal(await page.getByRole('combobox').count(),1);
    assert.equal(await page.locator('#mediaLevel option[value=C2]').count(),1);
    assert.equal(await page.locator('#mediaFeature').isVisible(),false);
    assert.equal(await page.locator('#mediaType').inputValue(),'');
    assert.equal(await page.getByRole('heading',{name:'QA Podcast'}).count(),0);
    const cartoons=page.getByRole('list',{name:'کارتون‌ها'});
    assert.equal(await cartoons.getByRole('listitem').count(),5);
    assert.equal(await cartoons.getAttribute('tabindex'),'0');
    const next=page.getByRole('button',{name:'بعدی در کارتون‌ها'});
    const prev=page.getByRole('button',{name:'قبلی در کارتون‌ها'});
    assert.equal(await prev.getAttribute('aria-disabled'),'true');
    await next.focus();
    await page.keyboard.press('Enter');
    await page.waitForFunction(()=>document.querySelector('#media-list-Cartoon').scrollLeft< -25);
    await prev.focus();
    await page.keyboard.press('Space');
    await page.waitForFunction(()=>document.querySelector('#media-list-Cartoon').scrollLeft===0);
    const cartoonChip=page.getByRole('button',{name:'کارتون',exact:true});
    await cartoonChip.click();
    assert.equal(await page.locator('#mediaType').inputValue(),'Cartoon');
    assert.equal(await cartoonChip.getAttribute('aria-pressed'),'true');
    await page.getByRole('combobox',{name:'سطح',exact:true}).selectOption('B1');
    assert.equal(await page.getByRole('heading',{name:'نتیجه‌ای برای این فیلترها پیدا نشد'}).count(),1);
    await page.goBack();
    assert.equal(await page.locator('#mediaLevel').inputValue(),'A2');
    assert.equal(await cartoonChip.getAttribute('aria-pressed'),'true');
    await page.getByRole('searchbox').fill('راهنمای یادگیری');
    assert.equal(await page.locator('.media-track-slot').count(),1);
    await page.reload();
    assert.equal(await page.getByRole('searchbox').inputValue(),'راهنمای یادگیری');
    await page.getByRole('button',{name:'پاک کردن فیلترها'}).click();
    assert.equal(await page.evaluate(()=>document.activeElement.id),'mediaSearch');
    await page.locator('.media-mode').getByRole('link',{name:'شنیدن',exact:true}).click();
    await expectCurrent('listen');
    assert.equal(await page.locator('main').getAttribute('data-media-mode'),'listen');
    const podcast=page.locator('.media-format-card[data-format=Podcast]');
    assert.match(await podcast.textContent(),/متن زمان‌دار/);
    assert.equal(await podcast.getByRole('link',{name:'دیدن قسمت‌ها: QA Podcast'}).getAttribute('href'),'resource.html?id=qa-podcast');
    assert.equal(await page.evaluate(()=>document.querySelectorAll('audio,video').length),0);
    assert.equal(await page.getByRole('heading',{name:'QA Film'}).count(),0);
    assert.equal(await page.getByRole('heading',{name:'QA Podcast'}).count(),1);
    assert.equal(await page.getByRole('heading',{name:'QA Music'}).count(),1);
    assert.equal(await page.locator('#mediaViews').isVisible(),false);
    assert.equal(await page.evaluate(()=>LexPractice.configure(true,'A2',3)),true);
    const item=page.locator('.media-track-slot').filter({hasText:'QA Podcast'});
    await item.getByRole('button',{name:'ذخیره برای بعد'}).click();
    assert.equal(await page.evaluate(()=>document.activeElement.dataset.practiceKey),'saved');
    const queue=page.getByRole('region',{name:'برای بعد',exact:true});
    const queued=queue.getByRole('link',{name:/QA Podcast/});
    assert.equal(await queued.getAttribute('href'),'resource.html?id=qa-podcast');
    await page.reload();
    assert.equal(await queued.count(),1);
    await queue.getByRole('button',{name:'همهٔ ذخیره‌ها'}).click();
    assert.equal(await page.evaluate(()=>document.activeElement.id),'mediaSaved');
    assert.equal(await queue.isVisible(),false);
    await page.getByRole('checkbox',{name:'فقط برای بعد'}).uncheck();
    await item.getByRole('button',{name:'تکمیل کردم'}).click();
    assert.equal(await queue.isVisible(),false);
    await page.getByRole('checkbox',{name:'فقط برای بعد'}).check();
    assert.equal(await page.locator('.media-track-slot').count(),1);
    await item.getByRole('button',{name:'در فهرست برای بعد'}).click();
    assert.equal(await page.evaluate(()=>document.activeElement.id),'mediaSaved');
    assert.equal(await page.getByRole('heading',{name:'منبع ذخیره‌شده‌ای برای نمایش نیست'}).count(),1);
    await page.getByRole('checkbox',{name:'فقط تکمیل‌شده‌ها'}).check();
    assert.equal(await page.getByRole('checkbox',{name:'فقط برای بعد'}).isChecked(),false);
    assert.equal(await page.locator('.media-track-slot').count(),1);
    await page.reload();
    assert.equal(await page.getByRole('checkbox',{name:'فقط تکمیل‌شده‌ها'}).isChecked(),true);
    assert.equal(await item.getByRole('button',{name:'تکمیل شده'}).getAttribute('aria-pressed'),'true');
    await page.evaluate(()=>{window.testAccount='11111111-1111-4111-8111-111111111111';document.dispatchEvent(new Event('gl:auth-changed'));});
    assert.equal(await page.locator('#mediaViews').isVisible(),false);
    assert.equal(new URL(page.url()).searchParams.has('view'),false);
    assert.equal(await page.locator('.media-track-slot').count(),2);
    assert.equal(await page.locator('#mediaQueue').isVisible(),false);
    await go('/media.html?mode=watch&level=C2');
    assert.equal(await page.locator('#mediaLevel').inputValue(),'C2');
    assert.equal(await page.getByRole('heading',{name:'QA Film C2',exact:true}).count(),1);
    for(const mode of [null,'watch','listen']){
      await go('/media.html'+(mode?'?mode='+mode:''));
      await expectCurrent(mode);
      for(const width of [320,390,768,1440]){
        await page.setViewportSize({width,height:820});
        await fits();
      }
    }
    await context.addCookies([{name:'lexipfad_language',value:'de',url:origin}]);
    await go('/media.html?mode=watch');
    await page.getByRole('region',{name:'QA Film',exact:true}).getByRole('link',{name:'Details ansehen'}).waitFor();
    assert.equal(await page.locator('html').getAttribute('dir'),'ltr');
    await go('/media.html?mode=listen');
    const podcastInGerman=page.locator('.media-format-card[data-format=Podcast]');
    assert.match(await podcastInGerman.textContent(),/Text mit Zeitmarken/);
    await podcastInGerman.getByRole('link',{name:'Folgen ansehen: QA Podcast'}).click();
    await page.getByText('Text zum Lernen',{exact:true}).click();
    await page.getByText('Guten Tag!',{exact:true}).waitFor();
    assert.equal(await page.evaluate(()=>document.querySelectorAll('audio,video').length),0);
    await page.goBack();
    await page.getByRole('searchbox').fill('QA Künstler');
    assert.equal(await page.locator('.media-track-slot').count(),1);
    await page.getByRole('searchbox').fill('xyz absent');
    await page.getByRole('heading',{name:'Keine Treffer für diese Filter.'}).waitFor();
    await fits();
    assert.deepEqual(errors,[]);
    assert.deepEqual(writes,[]);
    assert.deepEqual(outbound,[]);
    console.log('Media Chromium QA passed: 3 modes at 320/390/768/1440, RTL shelf keyboard paging, category/history/search/reset, opt-in/account-scoped saved rail and views; dedicated shelves, available text and C2 filter; zero network writes.');
  }finally{if(browser)await browser.close();server.close();}
})().catch(err=>{console.error(err);process.exit(1);});
