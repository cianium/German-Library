import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {randomBytes} from 'node:crypto';
import {createRequire} from 'node:module';
import path from 'node:path';
import os from 'node:os';
import {nativeTestDatabase} from './lib/native-test-database.mjs';
import {nativeMigrationManifest} from '../server/native-migration-preflight.mjs';
import {startNativeVpsRehearsal} from '../server/native-vps-rehearsal.mjs';
import {learnerPasswordDigest} from '../server/native-learner-auth.mjs';
import {buildNativeAccountRehearsal} from '../scripts/build-native-account-rehearsal.mjs';
import {nativeSessions} from '../server/native-sessions.mjs';

const require=createRequire(import.meta.url),{chromium}=require(process.env.PLAYWRIGHT_DIR||'playwright');
const root=await mkdtemp(path.join(os.tmpdir(),'lex-phone-link-')),staged=path.join(root,'staged');
let fixture,db,app,browser;
try{
 await buildNativeAccountRehearsal(staged,{phone:true});
 fixture=await nativeTestDatabase();db=await fixture.open();
 for(const entry of await nativeMigrationManifest())await db.exec(await readFile(new URL('../backend/native/'+entry.filename,import.meta.url),'utf8'));
 const password='legacy synthetic email password',email='existing@example.invalid',number='+989120000088';
 const {rows:[account]}=await db.query("INSERT INTO lex_identity.accounts(verified_email,password_digest,display_name) VALUES($1,$2,'Existing learner') RETURNING id",[email,await learnerPasswordDigest(password)]);
 await db.query("INSERT INTO lex_billing.access(account_id,expires_at) VALUES($1,statement_timestamp()+interval '1 month')",[account.id]);
 const inbox=new Map(),sessionIds=[];
 app=await startNativeVpsRehearsal({db,accountWebRoot:staged,deliverFixture:()=>{},
   phoneOtpFixture:{secret:randomBytes(32),acceptNumber:n=>n===number,deliverFixture:item=>inbox.set(item.phone,item)}});
 async function request(endpoint,data,token){
   return fetch(app.url+'/api/native-phone/'+endpoint,{method:'POST',
     headers:{origin:app.origin,'content-type':'application/json',...(token?{cookie:'__Host-lexipfad_session='+token}:{})},body:JSON.stringify(data)});
 }
 assert.equal((await request('link-request',{phone:number})).status,401);
 assert.equal(inbox.size,0);
 browser=await chromium.launch({executablePath:process.env.LEXIPFAD_TEST_CHROMIUM||undefined,args:['--no-sandbox']});
 const context=await browser.newContext({viewport:{width:320,height:844},reducedMotion:'reduce'}),page=await context.newPage();
 await context.addCookies([{name:'lexipfad_language',value:'fa',url:app.origin}]);
 const external=[],errors=[];
 page.on('pageerror',error=>errors.push(error.message));page.setDefaultTimeout(7500);
 await context.route('**/*',async route=>{
   const req=route.request(),url=new URL(req.url());
   if(url.origin!==app.origin){external.push(url.origin);return route.abort();}
   const inbound=await req.allHeaders(),headers={};
   for(const field of ['cookie','origin','content-type'])if(inbound[field])headers[field]=inbound[field];
   const response=await fetch(app.url+url.pathname+url.search,{method:req.method(),headers,body:req.postData()??undefined,redirect:'manual'});
   const body=Buffer.from(await response.arrayBuffer());
   if(url.pathname==='/api/native-auth/session'&&response.ok)sessionIds.push(JSON.parse(body).account.id);
   return route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body});
 });
 await page.goto(app.origin+'/login.html');
 await page.locator('#email').fill(email);
 await page.locator('#password').fill(password);
 await page.locator('#loginForm button[type=submit]').click();
 await page.waitForURL(/profile\.html/);
 await page.getByText('اشتراک فعال است',{exact:true}).waitFor();
 const old=(await context.cookies()).find(c=>c.name==='__Host-lexipfad_session').value;
 await page.locator('a[href="/link-phone.html"]').click();
 await page.waitForURL(/link-phone\.html/);
 assert.equal(await page.locator('html').getAttribute('dir'),'rtl');
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
 await page.locator('#phone').fill(number);
 await page.locator('#phone-start button').click();
 await page.locator('#otp').waitFor();
 const {challenge,code}=inbox.get(number);
 assert.equal((await request('verify',{challenge,code})).status,400);
 await page.locator('#otp').fill(code);
 await page.locator('#phone-code button').click();
 await page.waitForURL(/profile\.html/);
 await page.getByText('اشتراک فعال است',{exact:true}).waitFor();
 assert.equal(await nativeSessions(db).resolve(old),null);
 assert.ok((await context.cookies()).find(c=>c.name==='__Host-lexipfad_session').value!==old);
 await page.locator('#native-account-logout').click();
 await page.waitForURL(/login\.html/);
 await db.query("UPDATE lex_identity.phone_challenges SET issued_at=statement_timestamp()-interval '1 minute',expires_at=statement_timestamp()+interval '4 minutes' WHERE id=$1",[challenge]);
 await page.locator('a[href="/phone.html"]').click();
 await page.locator('#phone').fill(number);
 await page.locator('#phone-start button').click();
 await page.locator('#otp').waitFor();
 await page.locator('#otp').fill(inbox.get(number).code);
 await page.locator('#phone-code button').click();
 await page.waitForURL(/profile\.html/);
 await page.getByText('اشتراک فعال است',{exact:true}).waitFor();
 assert.ok(sessionIds.length>=3);assert.deepEqual([...new Set(sessionIds)],[account.id]);
 assert.equal((await db.query('SELECT count(*)::int AS n FROM lex_identity.accounts')).rows[0].n,1);
 assert.deepEqual(external,[]);assert.deepEqual(errors,[]);
 console.log('Native phone link Chromium PASS:',fixture.engine,'existing email account, recent secure session, SMS proof, account ID and entitlement retained, OTP reentry.');
}finally{
 await browser?.close();await app?.close();await db?.close();await fixture?.dispose();await rm(root,{recursive:true,force:true});
}
