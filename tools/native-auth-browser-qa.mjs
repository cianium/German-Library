import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import articles from '../api/articles.js';
import { createNativeAuthRehearsal } from '../server/native-auth-rehearsal.mjs';

const require = createRequire(import.meta.url);
const { PGlite } = require(process.env.LEX_FIXTURE_PGLITE_MODULE || '@electric-sql/pglite');
const { chromium } = require(process.env.PLAYWRIGHT_DIR || 'playwright');
const origin = 'https://lexipfad.example.invalid';
const db = new PGlite('memory://');
const inbox = new Map();
const recoveryInbox = new Map();
const root = path.resolve(import.meta.dirname, '..');
const adapter = `(() => {
  const post = async (action, data={}) => {
    const response=await fetch('/api/native-auth/'+action,{method:'POST',
      headers:{'content-type':'application/json'},body:JSON.stringify(data)});
    return response.ok ? response.json() : null;
  };
  window.fixtureNativePost = post;
  const resume=() => new URL(location.href).searchParams.get('next')==='author-request.html'?'author-request':'profile';
  const recoveryToken=new URLSearchParams(location.hash.slice(1)).get('recovery');
  let user=null,role=null;
  const refreshAuth=async () => {
    const value=(await post('session'))?.account;
    user=value?{id:value.id,user_metadata:{full_name:value.display_name}}:null;
    role=value?.role||null;
    return {user,role};
  };
  window.GLBackend={
    configured:()=>true, hydrate:async()=>{}, demoAllowed:()=>false, isCloudMode:()=>false,
    getStatus:()=>({status:'ready'}), currentUser:()=>user,currentRole:()=>role,refreshAuth,
    signUp:async email=>{if(!await post('register',{email,resume:resume()}))throw Error('register'); return {};},
    signIn:async (email,password)=>{if(!await post('login',{email,password,resume:resume()}))throw Error('login'); return refreshAuth();},
    requestPasswordReset:async email=>{if(!await post('recovery',{email}))throw Error('recovery');},
    hadRecoveryCallback:()=>Boolean(recoveryToken),
    hasRecoverySession:async()=>/^[A-Za-z0-9_-]{43}$/.test(recoveryToken||''),
    updatePassword:async password=>{if(!await post('recovery-complete',{token:recoveryToken,password}))throw Error('recovery');},
    signOut:async()=>{if(!await post('logout'))throw Error('logout');user=null;role=null;},
    getClient:()=>({from:table=>({select(){return this},eq(){return this},order(){return this},limit(){return this},
      maybeSingle(){return this},then(done){return Promise.resolve({error:null,data:table==='profiles'&&user?
         {display_name:user.user_metadata.full_name}:[]}).then(done);}})})
  };
})();`;
const confirmation = `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><h1>Synthetic mail confirmation</h1>
<form id="confirmForm"><label>Name <input name="displayName" required></label>
<label>Passphrase <input name="password" type="password" required></label><button>Confirm</button></form>
<p id="confirmationStatus" role="status"></p><script>${adapter}
document.getElementById('confirmForm').onsubmit=async event=>{
  event.preventDefault();
  const token=location.hash.slice(1);
  const fields=new FormData(event.currentTarget);
  const result=await fixtureNativePost('confirm',{token,password:fields.get('password'),displayName:fields.get('displayName')});
  if(!result){document.getElementById('confirmationStatus').textContent='Not confirmed';return;}
  location.replace('/login.html?confirmation=1&next='+encodeURIComponent(result.next.slice(1)));
};</script>`;

process.env.SUPABASE_URL = 'https://fixture-public-data.supabase.co';
process.env.SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_fakeonly';
const previousFetch = globalThis.fetch;
globalThis.fetch = async (value) => {
  const url = new URL(value);
  assert.equal(url.origin, process.env.SUPABASE_URL);
  return Response.json([]);
};
const browser = await chromium.launch({executablePath:process.env.LEXIPFAD_TEST_CHROMIUM,args:['--no-sandbox']});
try {
  for (const migration of ['0001_identity','0002_learner_credentials','0003_signup_confirmation','0004_signup_context','0005_password_recovery']) {
    await db.exec(await readFile(path.join(root,'backend','native',migration+'.sql'),'utf8'));
  }
  const api = createNativeAuthRehearsal({ db, origin, deliverFixture: (mail) => inbox.set(mail.email,mail),
    deliverRecoveryFixture: (mail) => recoveryInbox.set(mail.email,mail) });
  const fixtures = [
    { lang:'de', width:320, name:'Testname De', writer:true },
    { lang:'fa', width:390, name:'نگار آزمایشی', writer:true },
    { lang:'de', width:1440, name:'Testname Profil', writer:false }
  ];
  for (const [i,{lang,width,name,writer}] of fixtures.entries()) {
    const email = 'learner'+i+'@example.invalid', password='synthetic local test passphrase';
    const context = await browser.newContext({ viewport:{width,height:844}, reducedMotion:'reduce' });
    if(lang==='fa')await context.addCookies([{name:'lexipfad_language',value:'fa',url:origin}]);
    let releaseRecovery;
    const recoveryReady = new Promise(resolve=>{ releaseRecovery=resolve; });
    await context.route('**/*',async route=>{
      const req=route.request(), url=new URL(req.url());
      if(url.origin!==origin)return route.abort();
      if(url.pathname.startsWith('/api/native-auth/')){
        if(url.pathname==='/api/native-auth/recovery-complete') await recoveryReady;
        const response=await api(new Request(url.href,{method:req.method(),headers:await req.allHeaders(),body:req.postData()??undefined}),'peer-'+i);
        return route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:await response.text()});
      }
      if(url.pathname==='/articles'){
        const headers={};let status=200,body='';
        await articles({url:url.pathname,method:'GET',headers:await req.allHeaders()},{
          setHeader:(key,value)=>{headers[key]=value;},status(value){status=value;return this;},send(value){body=value;}
        });
        return route.fulfill({status,headers,body});
      }
      if(url.pathname==='/assets/backend.js')return route.fulfill({contentType:'text/javascript',body:adapter});
      if(url.pathname==='/fixture-confirm')return route.fulfill({contentType:'text/html; charset=utf-8',body:confirmation});
      const full=path.resolve(root,'.'+url.pathname);
      if(!full.startsWith(root+path.sep))return route.abort();
      const types={'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2'};
      try { return await route.fulfill({contentType:types[path.extname(full)]||'application/octet-stream',body:await readFile(full)}); }
      catch { return route.fulfill({status:404}); }
    });
    const page=await context.newPage(),errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    const fits=async()=>assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),page.url());
    if(writer){
      assert.equal((await page.goto(origin+'/articles')).status(),200);
      await page.locator('.lex-article-cta a').click();
      await page.locator('#requestNotice a[href^="signup"]').click();
    }else await page.goto(origin+'/signup.html');
    await page.locator('#signupForm').waitFor();
    assert.equal(await page.locator('html').getAttribute('lang'),lang);
    await fits();
    await page.locator('#displayName').fill(name);
    await page.locator('#email').fill(email);
    await page.locator('#password').fill(password);
    await page.locator('#signupForm button[type=submit]').click();
    await page.locator('#resendSignup').waitFor();
    const mail=inbox.get(email);
    assert.ok(mail?.token);
    await page.goto(origin+'/fixture-confirm#'+mail.token);
    await page.locator('[name=displayName]').fill(name);
    await page.locator('[name=password]').fill(password);
    await page.locator('#confirmForm button').click();
    await page.waitForURL(/\/login.html/);
    await fits();
    assert.equal(new URL(page.url()).searchParams.get('next'),writer?'author-request.html':'profile.html');
    await page.locator('#email').fill(email);
    await page.locator('#password').fill(password);
    await page.locator('#loginForm button[type=submit]').click();
    await page.waitForURL(writer?/\/author-request.html/:/\/profile.html/);
    const field=page.locator(writer?'#requestForm #displayName':'#profileDisplayName');
    await field.waitFor();
    assert.equal(await field.inputValue(),name);
    await fits();
    const cookie=(await context.cookies()).find(c=>c.name==='__Host-lexipfad_session');
    assert.ok(cookie?.httpOnly&&cookie.secure);
    if (!writer) {
      await page.goto(origin+'/reset-password.html');
      await fits();
      await page.locator('#resetEmail').fill(email);
      await page.locator('#resetRequestForm button').click();
      await page.waitForFunction(()=>document.getElementById('resetMessage').textContent.includes('Wenn du ein Konto hast'));
      const resetMail=recoveryInbox.get(email);
      assert.ok(resetMail?.token);
      await page.goto(origin+'/reset-password.html#recovery='+resetMail.token);
      await page.reload();
      await page.locator('#newPasswordForm').waitFor();
      assert.equal(new URL(page.url()).hash,'');
      await fits();
      const replacement='another synthetic test passphrase';
      await page.locator('#newPassword').fill(replacement);
      await page.locator('#confirmPassword').fill(replacement);
      const submit = page.locator('#newPasswordForm button[type=submit]');
      await submit.click();
      try {
        assert.equal(await submit.isDisabled(),true);
        assert.equal(await page.locator('#newPasswordForm button[aria-controls="newPassword"]').isEnabled(),true);
      } finally { releaseRecovery(); }
      await page.locator('#resetMessage a').waitFor();
      assert.equal(await page.evaluate(()=>window.fixtureNativePost('session')),null);
      await page.locator('#resetMessage a').click();
      await page.locator('#email').fill(email);
      await page.locator('#password').fill(replacement);
      await page.locator('#loginForm button[type=submit]').click();
      await page.waitForURL(/\/profile.html/);
      await page.locator('#profileDisplayName').waitFor();
      assert.equal(await page.locator('#profileDisplayName').inputValue(),name);
      console.log('Native browser recovery PASS:',lang,width);
    }
    assert.deepEqual(errors,[]);
    await context.close();
    console.log('Native browser handoff PASS:',lang,width,writer?'author request':'ordinary profile');
  }
} finally {
  globalThis.fetch=previousFetch;
  await browser.close();
  await db.close();
}
