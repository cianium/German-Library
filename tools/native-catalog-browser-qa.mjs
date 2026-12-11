import assert from 'node:assert/strict';
import {mkdtemp,mkdir,readFile,rm,writeFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import path from 'node:path';
import os from 'node:os';
import {nativeTestDatabase} from './lib/native-test-database.mjs';
import {nativeMigrationManifest} from '../server/native-migration-preflight.mjs';
import {nativeSessions} from '../server/native-sessions.mjs';
import {learnerPasswordDigest} from '../server/native-learner-auth.mjs';
import {startNativeVpsRehearsal} from '../server/native-vps-rehearsal.mjs';
import {buildNativeAccountRehearsal} from '../scripts/build-native-account-rehearsal.mjs';

const require=createRequire(import.meta.url);
const {chromium}=require(process.env.PLAYWRIGHT_DIR||'playwright');
const root=await mkdtemp(path.join(os.tmpdir(),'lex-catalog-')),staged=path.join(root,'staged'),storageRoot=path.join(root,'private');
let fixture,db,app,browser,withoutStorage;
try{
 await mkdir(storageRoot,{mode:0o700});
 await buildNativeAccountRehearsal(staged);
 fixture=await nativeTestDatabase();db=await fixture.open();
 for(const entry of await nativeMigrationManifest())await db.exec(await readFile(new URL('../backend/native/'+entry.filename,import.meta.url),'utf8'));
 for(const [slug,visibility,state] of [['a-public','public','published'],['b-free','free','published'],['c-premium','premium','published'],
       ['d-archive','public','archived'],['e-draft','public','draft']]){
   const bytes=Buffer.from('Synthetic file '+slug);
   await db.query('INSERT INTO lex_catalog.readings (slug,title,visibility,publication,body) VALUES ($1,$1,$2,$3,$4)',
     [slug,visibility,state,'Synthetic body '+slug]);
   const {rows:[file]}=await db.query("INSERT INTO lex_catalog.downloads(reading_slug,format,byte_size) VALUES ($1,'pdf',$2) RETURNING id",[slug,bytes.length]);
   await writeFile(path.join(storageRoot,file.id),bytes,{mode:0o600});
 }
 await db.query(`INSERT INTO lex_catalog.readings (slug,title,visibility,publication,body)
  SELECT 'z-'||i,'Synthetic title '||i,'public','published','Synthetic pagination'
  FROM generate_series(100,122) i`);
 await db.query("UPDATE lex_catalog.readings SET category='story' WHERE slug LIKE 'z-%' OR slug IN ('a-public','c-premium','d-archive','e-draft')");

 const {rows:[learner]}=await db.query("INSERT INTO lex_identity.accounts(verified_email,display_name,password_digest) VALUES ('catalog@example.invalid','Catalog Test',$1) RETURNING id,session_epoch",[await learnerPasswordDigest('catalog synthetic password')]);
 const {token}=await nativeSessions(db).issueAfterVerification(learner.id,learner.session_epoch);
 const {rows:[{id:premiumFile}]}=await db.query("SELECT id FROM lex_catalog.downloads WHERE reading_slug='c-premium'");
 const prefix='__Host-lexipfad_session',cookie=prefix+'='+token;
 const endpoint='/api/native/catalog';
 app=await startNativeVpsRehearsal({db,accountWebRoot:staged,storageRoot,deliverFixture:()=>{}});
 withoutStorage=await startNativeVpsRehearsal({db,accountWebRoot:staged,deliverFixture:()=>{}});
 const disabled=(await (await fetch(withoutStorage.url+endpoint)).json()).items[0];
 assert.equal(disabled.accessible,true);assert.deepEqual(disabled.downloads,[]);
 const guestResponse=await fetch(app.url+endpoint);
 assert.match(guestResponse.headers.get('cache-control'),/no-store/);
 assert.equal(guestResponse.headers.get('vary'),'Cookie');
 const data=await guestResponse.json();
 assert.equal(data.items.length,24);
 assert.deepEqual(data.items.slice(0,3).map(i=>[i.slug,i.accessible,i.downloads.length]),
  [['a-public',true,1],['b-free',false,0],['c-premium',false,0]]);
 assert.deepEqual(Object.keys(data.items[0]),['slug','title','visibility','category','accessible','downloads']);
 assert.doesNotMatch(JSON.stringify(data),/Synthetic body|d-archive|e-draft/);
 assert.equal((await (await fetch(app.url+endpoint+'/'+data.next)).json()).items.length,2);
 const storyPath=endpoint+'/category/story';
 const stories=await (await fetch(app.url+storyPath)).json();
 assert.equal(stories.items.length,24);
 assert.ok(stories.items.every(i=>i.category==='story'&&i.slug!=='d-archive'&&i.slug!=='e-draft'));
 assert.deepEqual(stories.items.find(i=>i.slug==='c-premium').downloads,[]);
 const remaining=await (await fetch(app.url+storyPath+'/'+stories.next)).json();
 assert.deepEqual(remaining.items.map(i=>i.slug),['z-122']);assert.equal(remaining.next,null);
 assert.equal((await fetch(app.url+endpoint+'/category/not-a-category')).status,404);

 assert.equal((await fetch(app.url+'/api/native/downloads/'+premiumFile)).status,404);
 assert.equal((await fetch(app.url+'/api/native/readings/c-premium')).status,404);
 assert.equal((await fetch(app.url+'/api/native/readings/d-archive',{headers:{cookie}})).status,404);
 browser=await chromium.launch({executablePath:process.env.LEXIPFAD_TEST_CHROMIUM||undefined,args:['--no-sandbox']});
 const context=await browser.newContext({viewport:{width:320,height:844},reducedMotion:'reduce'}),page=await context.newPage();
 const errors=[],outbound=[];
 page.setDefaultTimeout(7500);
 page.on('pageerror',error=>errors.push(error.message));
 await context.route('**/*',async route=>{
   const req=route.request(),url=new URL(req.url());
   if(url.origin!==app.origin){outbound.push(url.origin);return route.abort();}
   const inbound=await req.allHeaders(),headers={};
   for(const field of ['cookie','origin','content-type'])if(inbound[field])headers[field]=inbound[field];
   const response=await fetch(app.url+url.pathname+url.search,{method:req.method(),headers,body:req.postData()??undefined,redirect:'manual'});
   return route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:Buffer.from(await response.arrayBuffer())});
 });
 const cards=page.locator('#catalog-list > li'),premium=cards.filter({hasText:'c-premium'}),free=cards.filter({hasText:'b-free'});
 async function visit(){await page.goto(app.origin+'/books.html');await premium.waitFor();}
 await visit();
 assert.equal(await page.locator('html').getAttribute('lang'),'de');
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
 assert.equal(await free.locator('button').count(),0);
 assert.equal(await premium.locator('a').count(),0);
 const open=cards.first().locator('button');
 await open.focus();await page.keyboard.press('Enter');await page.locator('#catalog-reading').waitFor();
 assert.equal(await page.locator('#reading-body').textContent(),'Synthetic body a-public');
 await page.keyboard.press('Escape');
 assert.equal(await open.evaluate(el=>document.activeElement===el),true);
 assert.equal(await page.locator('#reading-body').textContent(),'');
 await page.locator('#catalog-next').click();await page.locator('#catalog-list > li:nth-child(26)').waitFor();
 assert.equal(await page.evaluate(()=>document.activeElement.tagName),'H3');
 await page.locator('[data-lex-toggle]').click();
 await page.waitForFunction(()=>document.documentElement.lang==='fa');
 await premium.waitFor();
 assert.equal(await page.locator('html').getAttribute('dir'),'rtl');
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
 await page.setViewportSize({width:1440,height:900});
 await context.addCookies([{name:prefix,value:token,url:app.origin,secure:true,httpOnly:true}]);
 await visit();
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
 assert.equal(await free.locator('button').count(),1);
 assert.equal(await premium.locator('button').count(),0);
 await page.locator('a[href="/profile.html"]').click();
 await page.locator('#native-trial').click();
 await page.waitForFunction(()=>document.querySelector('#native-membership').textContent.includes('هدیه فعال'));
 await page.locator('a[href="/books.html"]').click();await premium.locator('button').waitFor();
 assert.equal(await premium.locator('a').getAttribute('href'),'/api/native/downloads/'+premiumFile);
 await premium.locator('button').click();await page.locator('#catalog-reading').waitFor();
 assert.equal(await page.locator('#reading-body').textContent(),'Synthetic body c-premium');
 const dl=await fetch(app.url+'/api/native/downloads/'+premiumFile,{headers:{cookie}});
 assert.equal(dl.status,200);assert.equal(await dl.text(),'Synthetic file c-premium');
 await db.query(`UPDATE lex_billing.access SET trial_started_at=statement_timestamp()-interval '337 hours',
   trial_expires_at=statement_timestamp()-interval '1 hour' WHERE account_id=$1`,[learner.id]);
 await visit();assert.equal(await premium.locator('a').count(),0);assert.equal(await premium.locator('button').count(),0);
 assert.equal((await fetch(app.url+'/api/native/downloads/'+premiumFile,{headers:{cookie}})).status,404);
 assert.equal((await fetch(app.url+'/api/native/readings/c-premium',{headers:{cookie}})).status,404);
 await db.query("UPDATE lex_billing.access SET expires_at=statement_timestamp()+interval '31 days' WHERE account_id=$1",[learner.id]);
 await visit();assert.equal(await premium.locator('a').count(),1);
 await page.locator('a[href="/profile.html"]').click();
 await page.locator('#native-account-logout').click();await page.waitForURL(/login\.html/);
 await visit();assert.equal(await free.locator('button').count(),0);
 assert.equal((await fetch(app.url+'/api/native/readings/b-free',{headers:{cookie}})).status,404);
 assert.deepEqual(outbound,[]);assert.deepEqual(errors,[]);
 console.log('Native catalog Chromium PASS:',fixture.engine,'guest/public, free, trial, expiry, logout, pagination, DE/FA, focus, private file');
}finally{
 await browser?.close();await app?.close();await withoutStorage?.close();await db?.close();await fixture?.dispose();await rm(root,{recursive:true,force:true});
}
