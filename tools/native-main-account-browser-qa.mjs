import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm,access} from 'node:fs/promises';
import {createRequire} from 'node:module';
import path from 'node:path';
import os from 'node:os';
import {nativeTestDatabase} from './lib/native-test-database.mjs';
import {nativeMigrationManifest} from '../server/native-migration-preflight.mjs';
import {startNativeVpsRehearsal} from '../server/native-vps-rehearsal.mjs';
import {buildNativeAccountRehearsal} from '../scripts/build-native-account-rehearsal.mjs';

const require=createRequire(import.meta.url);
const {chromium}=require(process.env.PLAYWRIGHT_DIR||'playwright');
const root=await mkdtemp(path.join(os.tmpdir(),'lex-main-account-'));
const staged=path.join(root,'staged'),inbox=new Map(),resets=new Map();
let fixture,db,app,browser;
try{
 await buildNativeAccountRehearsal(staged);
 await assert.rejects(access(path.join(staged,'assets/backend.js')),{code:'ENOENT'});
 await assert.rejects(access(path.join(staged,'admin.html')),{code:'ENOENT'});
 fixture=await nativeTestDatabase();db=await fixture.open();
 for(const entry of await nativeMigrationManifest())await db.exec(await readFile(new URL('../backend/native/'+entry.filename,import.meta.url),'utf8'));
 app=await startNativeVpsRehearsal({db,accountWebRoot:staged,deliverFixture:mail=>inbox.set(mail.email,mail.token),
   deliverRecoveryFixture:mail=>resets.set(mail.email,mail.token)});
 assert.equal((await fetch(app.url+'/admin.html')).status,404);
 assert.equal((await fetch(app.url+'/assets/backend.js')).status,404);
 assert.match((await fetch(app.url+'/login.html')).headers.get('x-robots-tag'),/noindex/);
 browser=await chromium.launch({executablePath:process.env.LEXIPFAD_TEST_CHROMIUM||undefined,args:['--no-sandbox']});
 for(const [lang,width,displayName] of [['de',320,'Testkonto'],['fa',1440,'زبان‌آموز آزمایشی']]){
   const email=lang+'@account.example.invalid',password='first native test password',nextPassword='second native test password';
   const context=await browser.newContext({viewport:{width,height:844},reducedMotion:'reduce'}),page=await context.newPage(),outbound=[],errors=[];
   if(lang==='fa')await context.addCookies([{name:'lexipfad_language',value:'fa',url:app.origin}]);
   page.on('pageerror',error=>errors.push(error.message));
   await context.route('**/*',async route=>{
     const req=route.request(),url=new URL(req.url());
     if(url.origin!==app.origin){outbound.push(url.origin);return route.abort();}
     const inbound=await req.allHeaders(),headers={};
     for(const field of ['cookie','origin','content-type'])if(inbound[field])headers[field]=inbound[field];
     const response=await fetch(app.url+url.pathname+url.search,{method:req.method(),headers,body:req.postData()??undefined,redirect:'manual'});
     return route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:Buffer.from(await response.arrayBuffer())});
   });
   async function fits(){
     assert.equal(await page.locator('html').getAttribute('lang'),lang);
     assert.equal(await page.locator('html').getAttribute('dir'),lang==='fa'?'rtl':'ltr');
     assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),page.url());
   }
   await page.goto(app.origin+'/signup.html');
   await fits();
   assert.equal(await page.locator('#displayName').isVisible(),false);
   assert.equal(await page.locator('input[name=password]').isVisible(),false);
   await page.locator('#email').fill(email);
   await page.locator('#signupForm button[type=submit]').click();
   await page.locator('#resendSignup').waitFor();
   assert.ok(inbox.get(email));
   await page.goto(app.origin+'/confirm-account.html#confirm='+inbox.get(email));
   await fits();
   assert.equal(new URL(page.url()).hash,'');
   await page.locator('#confirm-name').fill(displayName);
   await page.locator('#confirm-password').fill(password);
   await page.locator('#native-confirm button[type=submit]').click();
   await page.waitForURL(/login\.html\?confirmation=1/);
   await fits();
   async function signIn(pass){
     await page.locator('#email').fill(email);
     await page.locator('#password').fill(pass);
     await page.locator('#loginForm button[type=submit]').click();
   }
   await signIn(password);
   await page.waitForURL(/profile\.html/);
   await page.getByText(displayName,{exact:true}).waitFor();await fits();
   await page.locator('#native-trial').waitFor();
   await page.locator('#native-trial').click();
   await page.waitForFunction(()=>/هدیه فعال|Geschenk aktiv/.test(document.querySelector('#native-membership').textContent));
   assert.equal(await page.locator('#native-trial').isVisible(),false);
   const started=(await db.query('SELECT count(*)::int AS n FROM lex_billing.access WHERE trial_started_at IS NOT NULL')).rows[0].n;
   assert.equal((await db.query('SELECT count(*)::int AS n FROM lex_billing.orders')).rows[0].n,0);
   const cookies=await context.cookies();
   assert.ok(cookies.some(entry=>entry.name==='__Host-lexipfad_session'&&entry.secure&&entry.httpOnly));
   await page.locator('#native-account-logout').click();
   await page.waitForURL(/login\.html/);
   await page.goto(app.origin+'/reset-password.html');
   await page.locator('#resetEmail').fill(email);
   await page.locator('#resetRequestForm button[type=submit]').click();
   await page.waitForFunction(()=>document.querySelector('#resetMessage').textContent.includes('وجود')||document.querySelector('#resetMessage').textContent.includes('ein Konto hast'));
   assert.ok(resets.get(email));
   const recovery=app.origin+'/reset-password.html#recovery='+resets.get(email);
   await page.goto(recovery);
   await page.locator('#newPasswordForm').waitFor();await fits();
   assert.equal(await page.locator('#newPassword').getAttribute('minlength'),'15');
   assert.equal(new URL(page.url()).hash,'');
   await page.locator('#newPassword').fill(nextPassword);
   await page.locator('#confirmPassword').fill(nextPassword);
   await page.locator('#newPasswordForm button[type=submit]').click();
   await page.locator('#resetMessage a[href="login.html"]').click();
   await signIn(password);
   await page.waitForFunction(()=>document.querySelector('#message').textContent.includes('ورود انجام نشد')||document.querySelector('#message').textContent.includes('Anmelden geht nicht'));
   await signIn(nextPassword);
   await page.waitForURL(/profile\.html/);
   await page.getByText(displayName,{exact:true}).waitFor();
   await page.waitForFunction(()=>/هدیه فعال|Geschenk aktiv/.test(document.querySelector('#native-membership').textContent));
   assert.equal(await page.locator('#native-trial').isVisible(),false);
   assert.equal((await db.query('SELECT count(*)::int AS n FROM lex_billing.access WHERE trial_started_at IS NOT NULL')).rows[0].n,started);
   await db.query(`UPDATE lex_billing.access SET trial_started_at=statement_timestamp()-interval '337 hours',
     trial_expires_at=statement_timestamp()-interval '1 hour' WHERE account_id=(SELECT id FROM lex_identity.accounts WHERE verified_email=$1)`,[email]);
   await page.reload();
   await page.waitForFunction(()=>/دسترسی رایگان|Kostenloser Zugang/.test(document.querySelector('#native-membership').textContent));
   assert.equal(await page.locator('#native-trial').isVisible(),false);
   assert.equal((await db.query('SELECT count(*)::int AS n FROM lex_billing.orders')).rows[0].n,0);
   await page.goto(recovery);
   await page.waitForFunction(()=>document.querySelector('#resetMessage').textContent.includes('منقضی')||document.querySelector('#resetMessage').textContent.includes('Link geht nicht mehr'));
   assert.equal(await page.locator('#newPasswordForm').isVisible(),false);
   assert.deepEqual(outbound,[]);assert.deepEqual(errors,[]);
   await context.close();
   console.log('Native main account Chromium PASS:',lang,width,fixture.engine,'signup–confirm–login–trial–reset–login');
 }
}finally{
 await browser?.close();await app?.close();await db?.close();await fixture?.dispose();await rm(root,{recursive:true,force:true});
}
