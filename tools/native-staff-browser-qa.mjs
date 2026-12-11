import {nativeTestDatabase} from './lib/native-test-database.mjs';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {startNativeVpsRehearsal} from '../server/native-vps-rehearsal.mjs';
import {nativeMigrationManifest} from '../server/native-migration-preflight.mjs';
import {learnerPasswordDigest} from '../server/native-learner-auth.mjs';
import {sealStaffTotp,staffTotpAt} from '../server/native-staff-auth.mjs';
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.PLAYWRIGHT_DIR||'playwright');
const fixture=await nativeTestDatabase();
let db,app;
const staffMfaKey=randomBytes(32),now=1_800_000_000_000;
let browser;
try{
  db=await fixture.open();
  app=await startNativeVpsRehearsal({db,staffMfaKey,staffClock:()=>now,deliverFixture:()=>{}});
  for(const entry of await nativeMigrationManifest())await db.exec(await readFile(new URL('../backend/native/'+entry.filename,import.meta.url),'utf8'));
  browser=await chromium.launch({executablePath:process.env.LEXIPFAD_TEST_CHROMIUM||undefined,args:['--no-sandbox']});
  const staticFiles={'/staff':['native-staff.html','text/html; charset=utf-8'],
    '/native-staff.js':['native-staff.js','text/javascript; charset=utf-8'],'/native-staff.css':['native-staff.css','text/css; charset=utf-8']};
  const password='local synthetic staff access phrase',digest=await learnerPasswordDigest(password);
  for(const width of [320,1440]){
    const email='admin-'+width+'@local.example.invalid',slug='fixture-'+width,seed=randomBytes(20);
    const {rows:[account]}=await db.query("INSERT INTO lex_identity.accounts(role) VALUES ('admin') RETURNING id");
    await db.query('INSERT INTO lex_identity.staff_credentials(account_id,email,password_digest,totp_ciphertext) VALUES ($1,$2,$3,$4)',
      [account.id,email,digest,sealStaffTotp(seed,staffMfaKey,account.id)]);
    const otp=staffTotpAt(seed,Math.floor(now/30000));
    const context=await browser.newContext({viewport:{width,height:844},reducedMotion:'reduce'}),page=await context.newPage(),errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    await context.route('**/*',async route=>{
      const req=route.request(),url=new URL(req.url());
      if(url.origin!==app.origin)return route.abort();
      const f=staticFiles[url.pathname];
      if(f)return route.fulfill({contentType:f[1],body:await readFile(new URL('./fixtures/'+f[0],import.meta.url))});
      if(!url.pathname.startsWith('/api/'))return route.fulfill({status:404,body:''});
      // Bridge the fixture origin to a real loopback HTTP listener; the API
      // responses, DB operations and Set-Cookie are not mocked.
      const inbound=await req.allHeaders(),headers={};
      for(const field of ['cookie','origin','content-type'])if(inbound[field])headers[field]=inbound[field];
      const response=await fetch(app.url+url.pathname,{method:req.method(),headers,body:req.postData()??undefined});
      return route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:await response.text()});
    });
    const readGuest=async()=>{
      const res=await fetch(app.url+'/api/native/readings/'+slug);
      return res.status;
    };
    const screenFits=async()=>assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
    await page.goto(app.origin+'/staff');await page.locator('#login').waitFor();
    assert.equal(await page.locator('html').getAttribute('dir'),'rtl');
    await screenFits();
    assert.equal(await page.locator('#desk').isVisible(),false);
    await page.locator('#email').fill(email);await page.locator('#password').fill(password);
    await page.locator('#otp').fill(otp==='123456'?'234567':'123456');
    await page.keyboard.press('Enter');
    await page.waitForFunction(()=>document.querySelector('#notice').textContent.startsWith('ورود انجام نشد'));
    assert.equal(await page.evaluate(()=>document.activeElement.id),'otp');
    assert.equal((await context.cookies()).length,0);
    await page.locator('#otp').fill(width===320?otp.replace(/\d/g,n=>'۰۱۲۳۴۵۶۷۸۹'[Number(n)]):otp);
    assert.equal(await page.locator('#otp').inputValue(),otp);await page.keyboard.press('Enter');
    await page.locator('#desk').waitFor();
    assert.equal(await page.evaluate(()=>document.activeElement.id),'desk-title');
    assert.ok((await context.cookies()).some(c=>c.name==='__Host-lexipfad_session'&&c.secure&&c.httpOnly));
    await screenFits();
    await page.locator('#slug').fill(slug);await page.locator('#title').fill('متن آزمایشی');
    await page.locator('#body').fill('متن آزمایشی برای بررسی مسیر انتشار');
    await page.locator('#visibility').selectOption('public');
    await page.locator('#save').click();
    await page.waitForFunction(()=>document.querySelector('#notice').textContent==='پیش‌نویس ذخیره شد.');
    assert.equal(await readGuest(),404);
    await page.reload();await page.locator('#desk').waitFor();
    await page.locator('#slug').fill(slug);
    page.once('dialog',dialog=>dialog.accept());
    await page.locator('#load').click();
    await page.waitForFunction(()=>document.querySelector('#notice').textContent==='متن از سرور بارگیری شد.');
    await db.query('UPDATE lex_catalog.readings SET revision=revision+1 WHERE slug=$1',[slug]);
    await page.locator('#title').fill('تغییر کهنه');
    assert.equal(await page.locator('#publish').isDisabled(),true);
    await page.locator('#save').click();
    await page.waitForFunction(()=>document.querySelector('#notice').textContent.startsWith('نسخهٔ متن تغییر کرده'));
    assert.equal(await page.locator('#title').inputValue(),'تغییر کهنه');
    page.once('dialog',dialog=>dialog.accept());await page.locator('#load').click();
    await page.waitForFunction(()=>document.querySelector('#notice').textContent==='متن از سرور بارگیری شد.');
    await page.locator('#publish').click();
    await page.waitForFunction(()=>document.querySelector('#notice').textContent==='متن منتشر شد.');
    assert.equal(await readGuest(),200);
    page.once('dialog',dialog=>dialog.accept());await page.locator('#archive').click();
    await page.waitForFunction(()=>document.querySelector('#notice').textContent==='متن آرشیو شد.');
    assert.equal(await readGuest(),404);
    await page.locator('#signout').click();await page.locator('#login').waitFor();
    assert.equal(await page.locator('#body').inputValue(),'');
    await page.reload();await page.locator('#login').waitFor();
    assert.deepEqual(errors,[]);
    await context.close();
    console.log('Native staff browser PASS:',width,'Persian RTL, MFA, draft conflict, publish/archive, sign-out.',fixture.engine);
  }
}finally{await browser?.close();await app?.close();await db?.close();await fixture.dispose();}
