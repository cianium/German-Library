import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { nativeSubscriptions } from '../server/native-subscriptions.mjs';
import { nativeMembership } from '../server/native-membership.mjs';
import { nativeProtectedReadings } from '../server/native-protected-readings.mjs';
import { nativeSessions } from '../server/native-sessions.mjs';

const require=createRequire(import.meta.url);
const {PGlite}=require(process.env.LEX_FIXTURE_PGLITE_MODULE||'@electric-sql/pglite');
const {chromium}=require(process.env.PLAYWRIGHT_DIR||'playwright');
const db=new PGlite('memory://');
const origin='https://lexipfad.example.invalid';
const root=path.resolve(import.meta.dirname,'..');
const bank=new Map();
const shop=nativeSubscriptions(db,{
  id:'fixture',
  async start({orderId,amountIrr}) {
    const authority='fixture-'+orderId;
    bank.set(authority,{status:'pending',authority,amountIrr,receipt:null});
    return {authority};
  },
  async verify({authority}){return bank.get(authority);}
});
const session=nativeSessions(db),membership=nativeMembership(db),readings=nativeProtectedReadings(db);
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const browser=await chromium.launch({executablePath:process.env.LEXIPFAD_TEST_CHROMIUM,args:['--no-sandbox']});
async function handle(route) {
  const request=route.request(),url=new URL(request.url());
  if(url.origin!==origin)return route.abort();
  const reply=(status,data)=>route.fulfill({status,headers:{'cache-control':'no-store','content-type':'application/json'},body:JSON.stringify(data)});
  if(url.pathname.startsWith('/api/native/readings/')){
    const response=await readings(new Request(url,{method:request.method(),headers:await request.allHeaders()}));
    return route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:await response.text()});
  }
  if(url.pathname.startsWith('/fixture-api/')){
    const headers=await request.allHeaders();
    if(request.method()!=='POST'||headers.origin!==origin)return reply(403,{status:'forbidden'});
    const raw=request.postData()||'';
    if(raw.length>1024)return reply(400,{status:'invalid'});
    const data=JSON.parse(raw);
    const cookies=(headers.cookie||'').split(';').map(x=>x.trim()).filter(x=>x.startsWith('__Host-lexipfad_session='));
    const account=await session.resolve(cookies.length===1?cookies[0].split('=')[1]:null);
    const access=account?await shop.activeAccess(account.id):null;
    const action=url.pathname.split('/').at(-1);
    if(action==='plans')return reply(200,{account:Boolean(account),plans:await shop.listPlans(),expiresAt:access?.expires_at??null,membership:await membership.status(account?.id)});
    if(!account)return reply(401,{status:'login_required'});
    if(action==='trial')return reply(200,await membership.startTrial(account.id));
    if(action==='private')return await membership.canRead(account.id,'premium') ? reply(200,{text:'Private synthetic reading sample.'}) : reply(403,{status:'no_access'});
    if(action==='begin'){
      const order=await shop.begin(account.id,data.plan);
      return order ? reply(201,{id:order.id}) : reply(409,{status:'unavailable'});
    }
    if(action==='verify'){
      const owned=typeof data.order==='string'&&uuid.test(data.order)
        ? (await db.query('SELECT authority FROM lex_billing.orders WHERE id=$1 AND account_id=$2',[data.order,account.id])).rows[0] : null;
      if(!owned)return reply(404,{status:'not_found'});
      const verified=await shop.reconcile(data.order,owned.authority);
      const updated=verified?await shop.activeAccess(account.id):null;
      return reply(updated?200:409,{expiresAt:updated?.expires_at??null});
    }
    return reply(404,{status:'not_found'});
  }
  const fixture={'/checkout':'tools/fixtures/native-checkout.html','/checkout.js':'tools/fixtures/native-checkout.js'}[url.pathname];
  if(!fixture&&!url.pathname.startsWith('/assets/'))return route.fulfill({status:404});
  const file=path.resolve(root,fixture||'.'+url.pathname);
  if(!file.startsWith(root+path.sep))return route.abort();
  const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2'};
  try{return await route.fulfill({contentType:mime[path.extname(file)]||'application/octet-stream',body:await readFile(file)});}
  catch{return route.fulfill({status:404});}
}
try {
  for(const name of ['0001_identity','0002_learner_credentials','0006_subscription_checkout','0007_membership_trial','0008_protected_readings']){
    await db.exec(await readFile(path.join(root,'backend','native',name+'.sql'),'utf8'));
  }
  await db.query("INSERT INTO lex_catalog.readings (slug,visibility,publication,title,body) VALUES ('public-demo','public','published','Öffentlich','Test A'),('free-demo','free','published','Kostenlos','Test B'),('premium-demo','premium','published','Premium','Test C'),('draft-demo','public','draft','Entwurf','Test D'),('archive-demo','public','archived','Archiv','Test E')");
  const accounts=(await db.query("INSERT INTO lex_identity.accounts(role,verified_email,password_digest) VALUES ('learner','one@example.invalid','fixture'),('learner','two@example.invalid','fixture'),('learner','three@example.invalid','fixture') RETURNING id,session_epoch")).rows;
  for(const [i,[lang,width]] of [['fa',320],['de',1440],['fa',320]].entries()){
    const account=accounts[i];
    const {token}=await session.issueAfterVerification(account.id,account.session_epoch);
    const context=await browser.newContext({viewport:{width,height:844},reducedMotion:'reduce'});
    await context.route('**/*',handle);
    const page=await context.newPage(),errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    const visit=async()=>{
      await page.goto(origin+'/checkout?lang='+lang);
      await page.locator('#checkout[aria-busy=false]').waitFor();
      assert.equal(await page.locator('html').getAttribute('dir'),lang==='fa'?'rtl':'ltr');
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
      assert.equal(await page.locator('#plans section').count(),4);
    };
    const call=(action,body={})=>page.evaluate(async({action,body})=>await (await fetch('/fixture-api/'+action,{
      method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)
    })).status,{action,body});
    const read=(id,mode='GET')=>page.evaluate(async({id,mode})=>{
      const response=await fetch('/api/native/readings/'+id,{method:mode});
      return {status:response.status,cache:response.headers.get('cache-control'),body:await response.json()};
    },{id,mode});
    await visit();
    assert.equal((await read('public-demo')).status,200);
    for(const id of ['free-demo','premium-demo','draft-demo','archive-demo','unknown'])
      assert.deepEqual(await read(id),{status:404,cache:'private, no-store',body:{status:'not_found'}});
    assert.equal((await read('public-demo','POST')).status,405);
    assert.equal(await page.locator('#plans button:enabled').count(),0);
    assert.equal(await call('private'),401);
    assert.equal(await call('trial'),401);
    if(i>0){
      assert.equal(await call('begin',{plan:'quarterly'}),401);
    }
    await context.addCookies([{name:'__Host-lexipfad_session',value:token,url:origin,secure:true,httpOnly:true}]);
    if(i===0){
      await visit();
      assert.equal(await page.locator('#plans button:enabled').count(),0);
      assert.equal(await call('begin',{plan:'quarterly'}),409);
      await db.query("UPDATE lex_billing.plans SET price_irr=months*100000");
    }
    await visit();
    assert.equal(await page.locator('#plans button:enabled').count(),4);
    assert.equal(await call('private'),403);
    assert.equal((await read('free-demo')).status,200);
    assert.equal((await read('premium-demo')).status,404);
    if(i===0){
      const choice=page.locator('#plans button').nth(1);
      await choice.focus();await page.keyboard.press('Enter');
      await page.locator('#check-payment').waitFor();
      assert.equal(await page.locator('#check-payment').evaluate(el=>el===document.activeElement),true);
      await page.locator('#check-payment').click();
      await page.waitForFunction(()=>document.querySelector('#message').textContent.includes('هنوز تأیید نشده'));
      assert.equal(await call('private'),403);
      const [authority]=bank.keys();
      Object.assign(bank.get(authority),{status:'paid',receipt:'checkout-qa-receipt'});
      await page.locator('#check-payment').click();
      await page.waitForFunction(()=>document.querySelector('#message').textContent.startsWith('دسترسی تا '));
      assert.equal(await call('private'),200);
      assert.deepEqual(await read('premium-demo'),{status:200,cache:'private, no-store',body:{reading:{slug:'premium-demo',title:'Premium',body:'Test C'}}});
      assert.equal((await read('draft-demo')).status,404);
      const other=await session.issueAfterVerification(accounts[1].id,accounts[1].session_epoch);
      const row=(await db.query('SELECT id FROM lex_billing.orders WHERE account_id=$1',[account.id])).rows[0];
      await context.addCookies([{name:'__Host-lexipfad_session',value:other.token,url:origin,secure:true,httpOnly:true}]);
      assert.equal(await call('verify',{order:row.id}),404);
      assert.equal(await call('private'),403);
      await context.addCookies([{name:'__Host-lexipfad_session',value:token,url:origin,secure:true,httpOnly:true}]);
      await db.query("UPDATE lex_billing.access SET expires_at=statement_timestamp()-interval '1 second' WHERE account_id=$1",[account.id]);
      assert.equal(await call('private'),403);
    }
    if(i>0){
      assert.equal((await read('free-demo')).status,200);
      const button=page.locator('#start-trial');
      await button.focus();assert.notEqual(await button.evaluate(el=>getComputedStyle(el).outlineStyle),'none');
      await page.keyboard.press('Enter');
      await page.waitForFunction(label=>document.querySelector('#membership-status').textContent.startsWith(label),lang==='fa'?'هدیه فعال تا':'Geschenk aktiv');
      assert.equal(await page.locator('#membership-title').evaluate(el=>el===document.activeElement),true);
      assert.equal(await call('private'),200);
      assert.deepEqual(await read('premium-demo'),{status:200,cache:'private, no-store',body:{reading:{slug:'premium-demo',title:'Premium',body:'Test C'}}});
      assert.equal((await read('draft-demo')).status,404);
      assert.equal((await db.query('SELECT count(*)::int AS n FROM lex_billing.orders WHERE account_id=$1',[account.id])).rows[0].n,0);
      await db.query("UPDATE lex_billing.access SET trial_started_at=statement_timestamp()-interval '337 hours',trial_expires_at=statement_timestamp()-interval '1 hour' WHERE account_id=$1",[account.id]);
      await visit();
      assert.equal(await page.locator('#membership-status').textContent(),lang==='fa'?'دسترسی رایگان':'Kostenloser Zugang');
      assert.equal(await button.isVisible(),false);
      assert.equal(await call('trial'),200);
      assert.equal(await call('private'),403);
      assert.equal((await read('premium-demo')).status,404);
      await page.locator('#open-free').click();
      await page.waitForFunction(label=>document.querySelector('#message').textContent===label,lang==='fa'?'نمونهٔ رایگان باز شد.':'Kostenloses Beispiel geöffnet.');
    }
    await session.revoke(token);
    assert.equal((await read('free-demo')).status,404);
    assert.deepEqual(errors,[]);
    await context.close();
    console.log('Isolated checkout browser PASS:',lang,width);
  }
} finally { await browser.close(); await db.close(); }
