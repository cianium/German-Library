import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { nativeMembership } from '../server/native-membership.mjs';
import { nativeSubscriptions } from '../server/native-subscriptions.mjs';
import { createZarinpalCandidate } from '../server/native-zarinpal.mjs';

const { PGlite } = createRequire(import.meta.url)(process.env.LEX_FIXTURE_PGLITE_MODULE || '@electric-sql/pglite');
const db = new PGlite('memory://');
const payments = new Map();
const gateway = {
  id:'fixture',
  async start({orderId,amountIrr}) {
    const authority='fixture-'+orderId;
    payments.set(authority,{status:'pending',authority,amountIrr,receipt:null});
    return {authority};
  },
  async verify({authority}) { return payments.get(authority); }
};
try {
  for (const migration of ['0001_identity','0002_learner_credentials','0006_subscription_checkout','0007_membership_trial']) {
    await db.exec(await readFile(new URL(`../backend/native/${migration}.sql`,import.meta.url),'utf8'));
  }
  const shop = nativeSubscriptions(db,gateway);
  const membership=nativeMembership(db);
  const fresh=(await db.query("INSERT INTO lex_identity.accounts(role,verified_email,password_digest) VALUES ('learner','trial@example.invalid','synthetic') RETURNING id")).rows[0].id;
  assert.equal(await membership.canRead(null,'public'),true);
  assert.equal(await membership.canRead(null,'free'),false);
  assert.equal(await membership.canRead(fresh,'free'),true);
  assert.equal(await membership.canRead(fresh,'premium'),false);
  assert.equal(await membership.canRead(fresh,'invalid'),false);
  const [x,y]=await Promise.all([membership.startTrial(fresh),membership.startTrial(fresh)]);
  assert.equal(Number(x.started)+Number(y.started),1);
  assert.equal(+x.expiresAt,+y.expiresAt);
  assert.equal(x.tier,'trial');
  assert.equal((await db.query("SELECT extract(epoch from (trial_expires_at-trial_started_at))=1209600 AS exact FROM lex_billing.access WHERE account_id=$1",[fresh])).rows[0].exact,true);
  assert.equal(await membership.canRead(fresh,'premium'),true);
  assert.equal((await db.query('SELECT count(*)::int AS count FROM lex_billing.orders')).rows[0].count,0);
  await db.query("UPDATE lex_billing.plans SET price_irr=10000 WHERE code='monthly'");
  const giftOrder=await shop.begin(fresh,'monthly');
  Object.assign(payments.get(giftOrder.authority),{status:'paid',receipt:'synthetic-trial-then-paid'});
  assert.equal((await shop.reconcile(giftOrder.id,giftOrder.authority)).status,'settled');
  const end=(await db.query("SELECT ((trial_expires_at AT TIME ZONE 'UTC')+interval '1 month') AT TIME ZONE 'UTC' AS expected FROM lex_billing.access WHERE account_id=$1",[fresh])).rows[0].expected;
  assert.deepEqual(await membership.status(fresh),{tier:'paid',expiresAt:end,canStartTrial:false});
  assert.equal((await membership.startTrial(fresh)).started,false);
  await db.query("UPDATE lex_identity.accounts SET enabled=false WHERE id=$1",[fresh]);
  assert.equal(await membership.canRead(fresh,'premium'),false);
  await db.query("UPDATE lex_billing.plans SET price_irr=NULL");

  assert.deepEqual((await shop.listPlans()).map(p=>[p.code,p.months,p.price_irr]),
    [['monthly',1,null],['quarterly',3,null],['semiannual',6,null],['annual',12,null]]);
  const accounts=(await db.query("INSERT INTO lex_identity.accounts(role) VALUES ('learner'),('learner'),('admin') RETURNING id")).rows;
  const [a,b,staff]=accounts.map(x=>x.id);
  assert.equal(await shop.begin(a,'monthly'),null);
  assert.equal((await membership.startTrial(a)).started,false);
  assert.equal((await membership.startTrial(staff)).tier,'guest');
  await db.query("UPDATE lex_billing.plans SET price_irr=months * 10000");
  assert.equal(await shop.begin(staff,'annual'),null);
  assert.equal(await shop.begin(a,'unknown'),null);

  const first=await shop.begin(a,'monthly');
  assert.equal(first.amountIrr,'10000');
  const pay=payments.get(first.authority);
  assert.equal(await shop.activeAccess(a),null);
  assert.equal(await shop.reconcile(first.id,first.authority),null);
  Object.assign(pay,{status:'paid',amountIrr:'9000',receipt:'synthetic-1'});
  assert.equal(await shop.reconcile(first.id,first.authority),null);
  assert.equal(await shop.activeAccess(a),null);
  // A later catalog price change must not change the order's quoted price.
  await db.query("UPDATE lex_billing.plans SET price_irr=20000 WHERE code='monthly'");
  pay.amountIrr=first.amountIrr;
  assert.deepEqual(await shop.reconcile(first.id,first.authority),{status:'settled',repeated:false});
  const end1=(await shop.activeAccess(a)).expires_at;
  assert.deepEqual(await shop.reconcile(first.id,first.authority),{status:'settled',repeated:true});
  assert.equal(+(await shop.activeAccess(a)).expires_at,+end1);
  assert.equal(await shop.activeAccess(b),null);

  const second=await shop.begin(a,'quarterly');
  assert.equal(await shop.reconcile(second.id,first.authority),null);
  Object.assign(payments.get(second.authority),{status:'paid',receipt:'synthetic-2'});
  assert.deepEqual(await shop.reconcile(second.id,second.authority),{status:'settled',repeated:false});
  const { expected }=(await db.query(`SELECT (($1::timestamptz AT TIME ZONE 'UTC') + interval '3 months') AT TIME ZONE 'UTC' AS expected`,[end1])).rows[0];
  assert.equal(+(await shop.activeAccess(a)).expires_at,+expected);

  const third=await shop.begin(b,'semiannual');
  Object.assign(payments.get(third.authority),{status:'paid',receipt:'synthetic-2'});
  assert.equal(await shop.reconcile(third.id,third.authority),null);
  assert.equal(await shop.activeAccess(b),null);
  Object.assign(payments.get(third.authority),{status:'paid',receipt:'synthetic-3'});
  assert.deepEqual(await shop.reconcile(third.id,third.authority),{status:'settled',repeated:false});
  const fourth=await shop.begin(a,'annual');
  Object.assign(payments.get(fourth.authority),{status:'paid',receipt:'synthetic-4'});
  assert.deepEqual(await shop.reconcile(fourth.id,fourth.authority),{status:'settled',repeated:false});
  await db.query("UPDATE lex_billing.access SET expires_at=statement_timestamp()-interval '1 second' WHERE account_id=$1",[a]);
  assert.equal(await shop.activeAccess(a),null);
  assert.ok(await shop.activeAccess(b));
  let code=101;
  const calls=[];
  const merchantId='11111111-2222-4333-8444-555555555555';
  const adapter=createZarinpalCandidate({
    merchantId,callbackOrigin:'https://lexipfad.example.invalid',
    request:async(url,settings)=>{
      assert.equal(new URL(url).origin,'https://api.zarinpal.com');
      assert.equal(settings.redirect,'error');
      const body=JSON.parse(settings.body);
      calls.push(body);
      assert.equal(body.merchant_id,merchantId);
      assert.equal(body.amount,20000);
      return Response.json({data:new URL(url).pathname.endsWith('/request.json')?
        {code:100,authority:'example-fixture-authority'}:{code,ref_id:12345,amount:20000}});
    }
  });
  const selected=nativeSubscriptions(db,adapter);
  const external=await selected.begin(a,'monthly');
  assert.equal(external.redirectUrl,'https://www.zarinpal.com/pg/StartPay/example-fixture-authority');
  assert.equal(new URL(calls[0].callback_url).searchParams.get('order'),external.id);
  assert.equal(await selected.reconcile(external.id,external.authority),null,'No credit for unresolved duplicate verification');
  assert.equal(await selected.activeAccess(a),null);
  code=100;
  assert.deepEqual(await selected.reconcile(external.id,external.authority),{status:'settled',repeated:false});
  assert.ok(await selected.activeAccess(a));
  console.log('Native subscription QA passed: four terms, no default price, no grant from pending or wrong amount, immutable order, idempotency, renewal, receipt uniqueness and account isolation.');
} finally { await db.close(); }
