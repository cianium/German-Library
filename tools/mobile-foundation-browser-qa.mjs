import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {makeLexipfadServer} from '../server/vps.mjs';
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.PLAYWRIGHT_DIR||'playwright');
process.env.SITE_URL='https://lexipfad.example.invalid';
delete process.env.SUPABASE_URL;delete process.env.SUPABASE_PUBLISHABLE_KEY;
const server=await makeLexipfadServer();
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const origin='http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch({executablePath:process.env.LEXIPFAD_TEST_CHROMIUM||undefined,args:['--no-sandbox']});
try{
 const sitemap=await fetch(origin+'/sitemap.xml');
 assert.equal(sitemap.status,200);
 const xml=await sitemap.text();
 assert.match(xml,/example.invalid\/about.html/);
 assert.doesNotMatch(xml,/privacy.html|terms.html|admin.html|vercel/);
 const worker=await fetch(origin+'/pwa-worker.js');
 assert.match(worker.headers.get('content-type'),/javascript/);
 const m=await (await fetch(origin+'/site.webmanifest')).json();
 assert.equal(m.display,'standalone');assert.equal(m.id,'/index.html');
 for(const {src,sizes} of m.icons){
   const image=Buffer.from(await (await fetch(origin+'/'+src)).arrayBuffer());
   assert.equal(image.readUInt32BE(16)+'x'+image.readUInt32BE(20),sizes);
 }
 const context=await browser.newContext({viewport:{width:320,height:844},reducedMotion:'reduce'});
 await context.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
 const page=await context.newPage(),errors=[];
 page.setDefaultTimeout(7500);page.on('pageerror',error=>errors.push(error.message));
 const visit=async path=>{await page.goto(origin+path);};
 const fit=async()=>assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),page.url());
 await visit('/');await fit();
 assert.ok(await page.locator('link[rel=canonical]').getAttribute('href'));
 await page.waitForFunction(()=>navigator.serviceWorker.controller);
 assert.match(await page.locator('.lex-hero-reader img').getAttribute('alt'),/Lexipfad/);
 await page.locator('footer a[href="/about.html"]').click();
 await page.locator('h1').getByText('Über uns',{exact:true}).waitFor();
 await page.locator('a[href="privacy.html"]').click();
 await page.locator('h1').getByText('Datenschutz',{exact:true}).waitFor();
 await page.locator('[data-lex-back]').click();await page.waitForURL(/about\.html/);
 await page.locator('[data-lex-toggle]').click();
 await page.waitForFunction(()=>document.documentElement.dir==='rtl');await fit();
 await page.locator('a[href="terms.html"]').click();
 assert.equal(await page.locator('meta[name=robots]').getAttribute('content'),'noindex,nofollow');
 await fit();
 await page.goto(origin+'/login.html?next=admin.html');
 await page.getByText('ورود به فضای کاری',{exact:true}).waitFor();
 assert.equal(await page.locator('[data-login-signup]').isVisible(),false);await fit();
 await visit('/signup.html?next=super-admin.html');
 await page.getByText('ساخت حساب کاری',{exact:true}).waitFor();
 assert.equal(await page.locator('#signupForm').isVisible(),false);
 await page.locator('[data-signup-login]').first().click();await page.waitForURL(/login\.html\?next=admin\.html/);
 await visit('/books.html');await fit();
 await visit('/resource.html?id=sw-a1-kursbuch');
 await page.locator('[data-lex-back]').click();await page.waitForURL(/books\.html$/);
 await visit('/about.html');
 await context.setOffline(true);
 await visit('/books.html');
 await page.getByRole('heading',{name:'Du bist offline'}).waitFor();
 const cacheKeys=await page.evaluate(async()=>{
    const names=await caches.keys(),cache=await caches.open(names.find(n=>n.startsWith('lexipfad-offline-shell-')));
    return (await cache.keys()).map(req=>new URL(req.url).pathname);
 });
 assert.deepEqual(cacheKeys,['/assets/pwa-offline.html']);
 assert.equal(await page.goto(origin+'/profile.html').then(()=>false,()=>true),true);
 await context.setOffline(false);
 assert.deepEqual(errors,[]);
 await context.close();
 for(const fallback of [false,true]){
   const c=await browser.newContext({viewport:{width:1440,height:900}});
   await c.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
   const direct=await c.newPage();
   if(fallback)await direct.addInitScript(()=>Object.defineProperty(window,'navigation',{value:undefined}));
   await direct.goto(origin+'/privacy.html');
   await direct.locator('[data-lex-back]').click();
   await direct.waitForURL(/index\.html/);
   if(fallback){
     await direct.locator('footer a[href="/about.html"]').click();
     await direct.locator('a[href="privacy.html"]').click();
     await direct.locator('[data-lex-back]').click();await direct.waitForURL(/about\.html/);
     // A synthetic same-site return must not create alternating About/Privacy pages.
     await direct.locator('[data-lex-back]').click();await direct.waitForURL(/index\.html/);
   }
   await c.close();
 }
 console.log('Mobile foundation Chromium PASS: same-site history/direct fallback, legal DE/FA, staff route, PWA icon dimensions, public offline shell only, degraded sitemap, no JS errors.');
}finally{
 await browser.close();await new Promise(resolve=>server.close(resolve));
}
