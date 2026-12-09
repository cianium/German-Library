/* Disposable local PostgreSQL only. No Supabase connection or production state. */
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path');
const {Client}=require(process.env.PG_MODULE||'pg');
const host=process.env.QA_SUBSCRIPTION_PG_SOCKET||'127.0.0.1';
if(host!=='127.0.0.1'&&!host.startsWith('/tmp/'))throw Error('Use a disposable local PostgreSQL only');
const one='11111111-1111-4111-8111-111111111111',two='22222222-2222-4222-8222-222222222222',missing='33333333-3333-4333-8333-333333333333';
(async()=>{
 const db=new Client({host,port:Number(process.env.QA_SUBSCRIPTION_PG_PORT||5432),user:'postgres',database:'lexsubscription_fixture'});
 await db.connect();
 const q=(sql,args)=>db.query(sql,args);
 const auth=async(user,role='authenticated')=>{await q('reset role');await q("select set_config('request.jwt.claim.sub',$1,false)",[user]);await q('set role '+role)};
 const get=async()=>(await q('select public.lexipfad_my_entitlements() as ent')).rows[0].ent;
 try{
  await q(`create role authenticated;create role anon;create role service_role;
   create schema auth;create schema private;
   revoke all on schema private from public;grant usage on schema private to authenticated;
   create function auth.uid() returns uuid language sql stable set search_path='' as
     $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
   create table auth.users(id uuid primary key);
   insert into auth.users values ('${one}'),('${two}');`);
  const sql=await fs.readFile(path.join(__dirname,'..','backend','migrations','20261209_v36_subscription_entitlements.sql'),'utf8');
  await q(sql);await q(sql);
  await auth('', 'anon');await assert.rejects(get(),{code:'42501'});
  await auth(one);assert.deepEqual(await get(),{signedIn:true,personalReview:true,premium:{}});
  await assert.rejects(q('select * from private.learning_entitlement_grants'),{code:'42501'});
  await assert.rejects(q('delete from private.learning_entitlement_grants'),{code:'42501'});
  await q('reset role');
  await q(`insert into private.learning_entitlement_grants values
    ('fixture','active','${one}','extended_catalog',now()-interval '1 day',now()+interval '2 days',null),
    ('fixture','longer','${one}','extended_catalog',now()-interval '1 day',now()+interval '4 days',null),
    ('fixture','future','${one}','interactive_media',now()+interval '1 day',now()+interval '2 days',null),
    ('fixture','revoked','${one}','interactive_media',now()-interval '1 day',now()+interval '2 days',now()),
    ('fixture','expired','${one}','interactive_media',now()-interval '2 days',now()-interval '1 day',null),
    ('fixture','other','${two}','voice_tutor',now()-interval '1 day',now()+interval '2 days',null)`);
  await assert.rejects(q(`insert into private.learning_entitlement_grants
    values('fixture','active','${two}','extended_catalog',now(),now()+interval '1 day',null)`),{code:'23505'});
  await auth(one);const report=await get();
  assert.deepEqual(Object.keys(report.premium),['extended_catalog']);
  assert.ok(new Date(report.premium.extended_catalog).getTime()-Date.now()>3*86400000);
  await auth(two);assert.deepEqual(Object.keys((await get()).premium),['voice_tutor']);
  await auth(missing);assert.deepEqual(await get(),{signedIn:false,personalReview:false,premium:{}});
  await q('reset role');await q('delete from auth.users where id=$1',[one]);
  await auth(one);assert.deepEqual((await get()).premium,{});
  console.log('Subscription baseline PostgreSQL QA passed: idempotent install, guest denial, own entitlement, valid windows, revocation, duplicate, no ledger writes or account leakage.');
 }finally{await db.end();}
})().catch(err=>{console.error(err);process.exit(1)});
