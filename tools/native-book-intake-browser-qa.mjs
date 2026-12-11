import assert from 'node:assert/strict';
import {createHash,randomBytes} from 'node:crypto';
import {mkdtemp,mkdir,readFile,readdir,rm} from 'node:fs/promises';
import {createRequire} from 'node:module';
import path from 'node:path';
import os from 'node:os';
import {nativeTestDatabase} from './lib/native-test-database.mjs';
import {nativeMigrationManifest} from '../server/native-migration-preflight.mjs';
import {nativeSessions} from '../server/native-sessions.mjs';
import {startNativeVpsRehearsal} from '../server/native-vps-rehearsal.mjs';
import {buildNativeAccountRehearsal} from '../scripts/build-native-account-rehearsal.mjs';
import {learnerPasswordDigest} from '../server/native-learner-auth.mjs';
import {sealStaffTotp,staffTotpAt} from '../server/native-staff-auth.mjs';

const require=createRequire(import.meta.url),{chromium}=require(process.env.PLAYWRIGHT_DIR||'playwright');
const root=await mkdtemp(path.join(os.tmpdir(),'lex-book-intake-')),staged=path.join(root,'staged'),storageRoot=path.join(root,'private');
const key=randomBytes(32),clock=1_800_000_000_000,secret=randomBytes(20);
const slug='fixture-admin-book',title='کتاب آزمایشی مستقل';
const staffEmail='manager@example.invalid',learnerEmail='learner@example.invalid',password='isolated fixture access phrase only';
function fixturePdf(){
 let text='%PDF-1.4\n';
 const offsets=[0],objects=[
  '<< /Type /Catalog /Pages 2 0 R >>',
  '<< /Type /Pages /Count 1 /Kids [3 0 R] >>',
  '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 300] >>'
 ];
 for(const [index,object] of objects.entries()){
   offsets.push(text.length);text+=(index+1)+' 0 obj\n'+object+'\nendobj\n';
 }
 const xref=text.length;text+='xref\n0 4\n0000000000 65535 f \n';
 for(const offset of offsets.slice(1))text+=String(offset).padStart(10,'0')+' 00000 n \n';
 return Buffer.from(text+'trailer\n<< /Size 4 /Root 1 0 R >>\nstartxref\n'+xref+'\n%%EOF\n');
}
const pdf=fixturePdf(),endpoint='/api/native/admin/book-files/'+slug+'/1';
let fixture,db,app,browser;
try{
 await mkdir(storageRoot,{mode:0o700});
 await buildNativeAccountRehearsal(staged,{staff:true});
 fixture=await nativeTestDatabase();db=await fixture.open();
 for(const entry of await nativeMigrationManifest())await db.exec(await readFile(new URL('../backend/native/'+entry.filename,import.meta.url),'utf8'));
 await assert.rejects(startNativeVpsRehearsal({db,accountWebRoot:staged,storageRoot,deliverFixture:()=>{}}),/staff MFA/);
 const digest=await learnerPasswordDigest(password);
 const {rows:[staff]}=await db.query("INSERT INTO lex_identity.accounts(role) VALUES ('admin') RETURNING id,session_epoch");
 await db.query('INSERT INTO lex_identity.staff_credentials(account_id,email,password_digest,totp_ciphertext) VALUES ($1,$2,$3,$4)',
  [staff.id,staffEmail,digest,sealStaffTotp(secret,key,staff.id)]);
 const {rows:[learner]}=await db.query("INSERT INTO lex_identity.accounts(verified_email,password_digest,display_name) VALUES($1,$2,'Learner Test') RETURNING id",[learnerEmail,digest]);
 const plain=await nativeSessions(db).issueAfterVerification(staff.id,staff.session_epoch);
 app=await startNativeVpsRehearsal({db,accountWebRoot:staged,storageRoot,staffMfaKey:key,staffClock:()=>clock,deliverFixture:()=>{}});
 async function upload(url,body,{token,origin=app.origin,type='application/pdf'}={}){
   return fetch(app.url+url,{method:'POST',headers:{origin,'content-type':type,...(token?{cookie:'__Host-lexipfad_session='+token}:{})},body});
 }
 assert.equal((await upload(endpoint,pdf)).status,404);
 assert.equal((await upload(endpoint,pdf,{token:plain.token})).status,404);
 assert.deepEqual(await readdir(storageRoot),[]);
 browser=await chromium.launch({executablePath:process.env.LEXIPFAD_TEST_CHROMIUM||undefined,args:['--no-sandbox']});
 const errors=[],outbound=[];
 async function browserView(width=320){
   const context=await browser.newContext({viewport:{width,height:844},reducedMotion:'reduce'}),page=await context.newPage();
   page.setDefaultTimeout(7500);page.on('pageerror',error=>errors.push(error.message));
   await context.route('**/*',async route=>{
     const req=route.request(),url=new URL(req.url());
     if(url.origin!==app.origin){outbound.push(url.origin);return route.abort();}
     const inbound=await req.allHeaders(),headers={};
     for(const field of ['cookie','origin','content-type'])if(inbound[field])headers[field]=inbound[field];
     const response=await fetch(app.url+url.pathname+url.search,{method:req.method(),headers,body:req.postDataBuffer()??undefined,redirect:'manual'});
     return route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:Buffer.from(await response.arrayBuffer())});
   });
   return {context,page};
 }
 const manager=await browserView();
 const m=manager.page;
 await m.goto(app.origin+'/staff.html');await m.locator('#login').waitFor();
 assert.equal(await m.locator('html').getAttribute('dir'),'rtl');
 assert.ok(await m.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
 await m.locator('#email').fill(staffEmail);await m.locator('#password').fill(password);
 await m.locator('#otp').fill(staffTotpAt(secret,Math.floor(clock/30000)));
 await m.locator('#signin').click();await m.locator('#desk').waitFor();
 assert.equal(await m.locator('#book-upload').isVisible(),false);
 await m.locator('#slug').fill(slug);await m.locator('#title').fill(title);
 await m.locator('#body').fill('متن آزمایشی برای بررسی حقوق دسترسی کتاب');
 await m.locator('#category').selectOption('graded-reader');
 await m.locator('#save').click();await m.locator('#book-upload').waitFor();
 const auth=(await manager.context.cookies()).find(c=>c.name==='__Host-lexipfad_session').value;
 assert.equal((await upload(endpoint,pdf,{token:auth,origin:'https://other.invalid'})).status,404);
 assert.equal((await upload(endpoint,pdf,{token:auth,type:'text/plain'})).status,415);
 assert.equal((await upload(endpoint,Buffer.alloc(8*1024*1024+1),{token:auth})).status,413);

 await m.locator('#book-pdf').setInputFiles({name:'invalid.pdf',mimeType:'application/pdf',buffer:Buffer.from('invalid')});
 await m.locator('#book-attach').click();await m.getByText('فایل پذیرفته نشد.',{exact:false}).waitFor();
 assert.deepEqual(await readdir(storageRoot),[]);
 await m.locator('#book-pdf').setInputFiles({name:'fixture.pdf',mimeType:'application/pdf',buffer:pdf});
 await m.locator('#book-attach').click();await m.locator('#book-attached').waitFor();
 await m.waitForFunction(()=>document.activeElement.id==='publish');
 assert.ok(await m.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
 const {rows:[download]}=await db.query("SELECT id,registered_sha256 FROM lex_catalog.downloads WHERE reading_slug=$1",[slug]);
 assert.deepEqual(Buffer.from(download.registered_sha256),createHash('sha256').update(pdf).digest());
 const downloadPath='/api/native/downloads/'+download.id;
 const membershipCookie=token=>({headers:{cookie:'__Host-lexipfad_session='+token}});
 assert.equal((await fetch(app.url+downloadPath)).status,404);
 assert.equal((await upload(endpoint,pdf,{token:auth})).status,409);
 assert.deepEqual(await readdir(storageRoot),[download.id]);
 assert.doesNotMatch(await (await fetch(app.url+'/api/native/catalog')).text(),new RegExp(slug));
 assert.doesNotMatch(await (await fetch(app.url+'/api/native/catalog/category/graded-reader')).text(),new RegExp(slug));
 await m.locator('#publish').click();await m.getByText('متن منتشر شد.',{exact:true}).waitFor();
 const guest=await browserView(1440);
 await guest.page.goto(app.origin+'/books.html');
 let card=guest.page.locator('#catalog-list > li').filter({hasText:title});await card.waitFor();
 const filter=guest.page.locator('#catalog-category');
 await filter.selectOption('story');await guest.page.getByText('Noch keine Texte.',{exact:true}).waitFor();
 assert.equal(await card.count(),0);
 await filter.selectOption('graded-reader');await card.getByText('Buch nach Niveau',{exact:true}).waitFor();

 assert.equal(await card.locator('a').count(),0);
 await guest.page.goto(app.origin+'/login.html');
 await guest.page.locator('#email').fill(learnerEmail);await guest.page.locator('#password').fill(password);
 await guest.page.locator('#loginForm button[type=submit]').click();await guest.page.waitForURL(/profile\.html/);
 const learnerToken=(await guest.context.cookies()).find(c=>c.name==='__Host-lexipfad_session').value;
 assert.equal((await upload(endpoint,pdf,{token:learnerToken})).status,404);
 assert.equal((await fetch(app.url+downloadPath,membershipCookie(learnerToken))).status,404);
 await guest.page.locator('#native-trial').click();await guest.page.getByText('Geschenk aktiv bis',{exact:false}).waitFor();
 await guest.page.locator('a[href="/books.html"]').click();
 const pdfLink=card.locator('a');
 await pdfLink.waitFor();assert.equal(await pdfLink.getAttribute('href'),downloadPath);
 const downloadEvent=guest.page.waitForEvent('download');await pdfLink.click();
 const result=await downloadEvent;assert.deepEqual(await readFile(await result.path()),pdf);
 await m.reload();await m.locator('#desk').waitFor();await m.locator('#slug').fill(slug);
 m.once('dialog',dialog=>dialog.accept());await m.locator('#load').click();await m.locator('#book-attached').waitFor();
 assert.equal(await m.locator('#category').inputValue(),'graded-reader');
 m.once('dialog',dialog=>dialog.accept());await m.locator('#archive').click();await m.getByText('متن آرشیو شد.',{exact:true}).waitFor();
 assert.equal((await fetch(app.url+downloadPath,membershipCookie(learnerToken))).status,404);
 assert.doesNotMatch(await (await fetch(app.url+'/api/native/catalog',membershipCookie(learnerToken))).text(),new RegExp(slug));
 const history=await db.query("SELECT operation,revision FROM lex_catalog.reading_history WHERE reading_slug=$1 ORDER BY revision",[slug]);
 assert.deepEqual(history.rows.map(r=>[r.operation,r.revision]),[['draft',1],['attach_pdf',2],['publish',3],['archive',4]]);
 assert.equal((await db.query("SELECT id FROM lex_identity.accounts WHERE id=$1",[learner.id])).rows.length,1);
 assert.deepEqual(outbound,[]);assert.deepEqual(errors,[]);
 console.log('Native book intake Chromium PASS:',fixture.engine,'Persian staff MFA → draft → private PDF → publication → eligible download → archive.');
}finally{
 await browser?.close();await app?.close();await db?.close();await fixture?.dispose();await rm(root,{recursive:true,force:true});
}
