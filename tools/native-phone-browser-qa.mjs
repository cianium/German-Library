import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm,access} from 'node:fs/promises';
import {randomBytes} from 'node:crypto';
import {createRequire} from 'node:module';
import path from 'node:path';
import os from 'node:os';
import {nativeTestDatabase} from './lib/native-test-database.mjs';
import {nativeMigrationManifest} from '../server/native-migration-preflight.mjs';
import {startNativeVpsRehearsal} from '../server/native-vps-rehearsal.mjs';
import {buildNativeAccountRehearsal} from '../scripts/build-native-account-rehearsal.mjs';

const require=createRequire(import.meta.url),{chromium}=require(process.env.PLAYWRIGHT_DIR||'playwright');
const root=await mkdtemp(path.join(os.tmpdir(),'lex-phone-browser-'));
const staged=path.join(root,'staged'),regular=path.join(root,'regular');
let fixture,db,app,ordinary,browser;
try{
 await buildNativeAccountRehearsal(regular);
 await assert.rejects(access(path.join(regular,'phone.html')),{code:'ENOENT'});
 await buildNativeAccountRehearsal(staged,{phone:true});
 fixture=await nativeTestDatabase();db=await fixture.open();
 for(const entry of await nativeMigrationManifest())await db.exec(await readFile(new URL('../backend/native/'+entry.filename,import.meta.url),'utf8'));
 ordinary=await startNativeVpsRehearsal({db,accountWebRoot:regular,deliverFixture:()=>{}});
 assert.equal((await fetch(ordinary.url+'/phone.html')).status,404);
 assert.equal((await fetch(ordinary.url+'/api/native-phone/request')).status,404);
 await assert.rejects(startNativeVpsRehearsal({db,accountWebRoot:staged,deliverFixture:()=>{}}),/requires a fixture/);
 const inbox=new Map(),sessionIds=[];
 const known='+989120000011';
 app=await startNativeVpsRehearsal({db,accountWebRoot:staged,deliverFixture:()=>{},
   phoneOtpFixture:{secret:randomBytes(32),acceptNumber:n=>n===known,deliverFixture:m=>inbox.set(m.phone,m)}});
 assert.equal((await fetch(app.url+'/api/native-phone/request',{method:'POST',headers:{origin:'https://other.example.invalid','content-type':'application/json'},body:'{}'})).status,403);
 assert.match((await fetch(app.url+'/phone.html')).headers.get('x-robots-tag'),/noindex/);
 assert.equal((await fetch(app.url+'/health')).status,200);
 browser=await chromium.launch({executablePath:process.env.LEXIPFAD_TEST_CHROMIUM||undefined,args:['--no-sandbox']});
 for(const [lang,width,number,isNew] of [['fa',320,'۰۹۱۲۰۰۰۰۰۱۱',true],['de',1440,known,false]]){
   const context=await browser.newContext({viewport:{width,height:844},reducedMotion:'reduce'}),page=await context.newPage(),outbound=[],errors=[],verifyResponses=[];
   if(lang==='fa')await context.addCookies([{name:'lexipfad_language',value:'fa',url:app.origin}]);
   page.on('pageerror',error=>errors.push(error.message));
   await context.route('**/*',async route=>{
     const req=route.request(),url=new URL(req.url());
     if(url.origin!==app.origin){outbound.push(url.origin);return route.abort();}
     const inbound=await req.allHeaders(),headers={};
     for(const field of ['cookie','origin','content-type'])if(inbound[field])headers[field]=inbound[field];
     const response=await fetch(app.url+url.pathname+url.search,{method:req.method(),headers,body:req.postData()??undefined,redirect:'manual'});
     const body=Buffer.from(await response.arrayBuffer());
     if(url.pathname==='/api/native-phone/verify')verifyResponses.push(JSON.parse(body));
     if(url.pathname==='/api/native-auth/session'&&response.ok)sessionIds.push(JSON.parse(body).account.id);
     return route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body});
   });
   await page.goto(app.origin+'/login.html');
   await page.locator('a[href="/phone.html"]').click();
   await page.waitForURL(/phone\.html/);
   assert.equal(await page.locator('html').getAttribute('lang'),lang);
   assert.equal(await page.locator('html').getAttribute('dir'),isNew?'rtl':'ltr');
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
   assert.equal(await page.locator('#phone-profile').isVisible(),false);
   await page.locator('#phone').fill(number);
   await page.locator('#phone-start button').click();
   await page.locator('#otp').waitFor();
   assert.equal(await page.locator('#otp').getAttribute('autocomplete'),'one-time-code');
   assert.equal(await page.locator('#otp').evaluate(el=>document.activeElement===el),true);
   assert.equal(await page.locator('#phone-profile').isVisible(),false);
   const item=inbox.get(known);assert.ok(item);
   await page.locator('#otp').fill(item.code);
   await page.locator('#phone-code button').click();
   if(isNew){
     await page.locator('#phone-profile').waitFor();
     assert.equal(await page.locator('#given').evaluate(el=>document.activeElement===el),true);
     assert.deepEqual(verifyResponses,[{status:'profile_required'}]);
     const grant=(await context.cookies()).find(c=>c.name==='__Host-lexipfad_phone_profile');
     assert.ok(grant?.secure&&grant.httpOnly&&grant.sameSite==='Strict');
     assert.equal(await page.evaluate(()=>document.cookie.includes('lexipfad_phone_profile')),false);
     assert.equal(await page.evaluate(()=>sessionStorage.length),0);
     await page.locator('#given').fill('آزاده');await page.locator('#family').fill('نیک');
     await page.locator('#phone-profile button').click();
   }
   await page.waitForURL(/profile\.html/);
   await page.getByText('آزاده نیک',{exact:true}).waitFor();
   if(!isNew)assert.deepEqual(verifyResponses,[{status:'signed_in'}]);
   assert.ok((await context.cookies()).some(c=>c.name==='__Host-lexipfad_session'&&c.secure&&c.httpOnly));
   await db.query("UPDATE lex_identity.phone_challenges SET issued_at=statement_timestamp()-interval '1 minute',expires_at=statement_timestamp()+interval '4 minutes' WHERE id=$1",[item.challenge]);
   assert.deepEqual(outbound,[]);assert.deepEqual(errors,[]);
   await context.close();
 }
 assert.equal(new Set(sessionIds).size,1);assert.equal(sessionIds.length,2);
 console.log('Native phone browser Chromium PASS:',fixture.engine,'new phone/name pair (Persian, 320px), linked learner/no names (German, 1440px), HttpOnly cookies and disabled default; synthetic SMS.');
}finally{
 await browser?.close();await app?.close();await ordinary?.close();await db?.close();await fixture?.dispose();await rm(root,{recursive:true,force:true});
}
