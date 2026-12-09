const assert=require('node:assert/strict'),http=require('node:http'),path=require('node:path'),fs=require('node:fs/promises');
const {chromium}=require(process.env.PLAYWRIGHT_DIR||'playwright');
const root=process.cwd();
const supplied=process.env.QA_SHARED_LOCALE_ROOT;
(async()=>{
 const server=http.createServer(async(req,res)=>{
  try{
   const u=new URL(req.url,'http://127.0.0.1'),p=path.resolve(root,'.'+u.pathname);if(!p.startsWith(root+path.sep))throw Error();
   const mime={'.html':'text/html;charset=utf-8','.css':'text/css','.js':'application/javascript','.png':'image/png','.woff2':'font/woff2'};
   res.setHeader('content-type',mime[path.extname(p)]||'application/octet-stream');
   if(supplied&&['/assets/learner-i18n.js','/assets/learner-shell.css','/assets/site-ui.js'].includes(u.pathname)){
     return res.end(await fs.readFile(path.join(supplied,u.pathname)));
   }
   if(supplied&&u.pathname.endsWith('.html')){
     return res.end((await fs.readFile(p,'utf8')).replace('</head>','<script src="assets/learner-i18n.js"></script><link rel="stylesheet" href="assets/learner-shell.css"></head>'));
   }
   res.end(await fs.readFile(p));
  }catch{res.statusCode=404;res.end();}
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const origin='http://127.0.0.1:'+server.address().port;
 const browser=await chromium.launch({executablePath:process.env.LEXIPFAD_TEST_CHROMIUM,args:['--no-sandbox']});
 try{
 for(const lang of ['fa','de'])for(const width of [320,390,1440]){
   const context=await browser.newContext({viewport:{width,height:844},reducedMotion:'reduce'}),p=await context.newPage();
   const errors=[];p.on('pageerror',err=>errors.push(err.message));
   if(lang==='fa')await context.addCookies([{name:'lexipfad_language',value:'fa',url:origin}]);
   if(supplied||await fs.stat(path.join(root,'assets/learner-i18n.js')).catch(()=>null)){}else throw Error('Run against the combined locale workspace or set QA_SHARED_LOCALE_ROOT.');
   await context.route('**/*',r=>{
    const u=new URL(r.request().url());if(u.origin!==origin)return r.abort();
    if(u.pathname==='/assets/backend.js')return r.fulfill({contentType:'javascript',body:`window.GLBackend={configured:()=>true,demoAllowed:()=>false,hydrate:async()=>{},getStatus:()=>({status:'ready'}),currentUser:()=>null,refreshAuth:async()=>({user:null,role:null}),signIn:async()=>{throw Error('fixture')},requestPasswordReset:async()=>{}}`});
    return r.continue();
   });
   const expectHeading=async (fa,de)=>{
    await p.getByRole('heading',{name:lang==='de'?de:fa,exact:true}).waitFor();
    assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),'no overflow '+p.url());
   };
   await p.goto(origin+'/login.html?next=author-request.html');await expectHeading('ورود','Anmelden');
   assert.equal(await p.locator('[data-login-signup]').getAttribute('href'),'signup.html?next=author-request.html');
   await p.locator('#email').fill('qa@example.invalid');
   await p.locator('#password').fill('fixture-password');
   const reveal=p.locator('.auth-password-switch').first();
   await reveal.click();assert.equal(await p.locator('#password').getAttribute('type'),'text');assert.equal(await reveal.getAttribute('aria-pressed'),'true');
   await p.locator('#loginForm button[type=submit]').click();assert.equal(await p.locator('#password').getAttribute('type'),'password');
   assert.match(await p.locator('#message').textContent(),lang==='de'?/Anmelden geht nicht/:/ورود انجام نشد/);
   await p.locator('[data-login-signup]').click();await expectHeading('ساخت حساب','Konto erstellen');await p.locator('#signupForm').waitFor();
   assert.equal(await p.locator('[data-signup-login]').first().getAttribute('href'),'login.html?next=author-request.html');
   assert.ok(await p.locator('.auth-password-switch').isVisible());
   await p.goto(origin+'/reset-password.html');await expectHeading('بازیابی رمز عبور','Passwort vergessen?');
   assert.equal(await p.locator('#newPasswordForm').isVisible(),false);await p.locator('#resetEmail').fill('qa@example.invalid');
   await p.locator('#resetRequestForm button').click();
   assert.match(await p.locator('#resetMessage').textContent(),lang==='de'?/Wenn du ein Konto hast/:/اگر این حساب وجود داشته/);
   await p.goto(origin+'/profile.html');await expectHeading('پروفایل','Profil');
   await p.getByRole('heading',{name:lang==='de'?'Konto und Einstellungen':'حساب و تنظیمات'}).waitFor();
   assert.match(await p.locator('#profileStatus').textContent(),lang==='de'?/nicht angemeldet/:/وارد حساب نشده/);
   assert.deepEqual(errors,[]);
   if(lang==='de'&&width===390){
     await p.goto(origin+'/login.html');await expectHeading('ورود','Anmelden');
     if(process.env.QA_AUTH_SCREENSHOT)await p.screenshot({path:process.env.QA_AUTH_SCREENSHOT});
     await p.getByRole('button',{name:'Sprache: Persisch'}).click();
     await p.getByRole('heading',{name:'ورود',exact:true}).waitFor();
     assert.equal(await p.locator('html').getAttribute('dir'),'rtl');
     await p.getByRole('button',{name:'تغییر زبان به آلمانی'}).click();
     await expectHeading('ورود','Anmelden');
     await p.goto(origin+'/login.html?next=admin.html');
     await p.getByRole('heading',{name:'ورود به فضای کاری'}).waitFor();
     assert.equal(await p.locator('html').getAttribute('lang'),'fa');
   }
   await context.close();
   console.log('PASS',lang,width);
 }
 }finally{await browser.close();server.close();}
})().catch(err=>{console.error(err);process.exit(1);});
