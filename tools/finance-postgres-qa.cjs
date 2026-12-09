/* Disposable local PostgreSQL only. No Supabase connection or production state. */
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path');
const {Client}=require(process.env.PG_MODULE||'pg');
const host=process.env.QA_FINANCE_PG_SOCKET||'127.0.0.1';
if(host!=='127.0.0.1'&&!host.startsWith('/tmp/'))throw Error('Use a disposable local PostgreSQL only');
const owner='11111111-1111-4111-8111-111111111111',editor='22222222-2222-4222-8222-222222222222',author='33333333-3333-4333-8333-333333333333',learner='44444444-4444-4444-8444-444444444444';
(async()=>{
 const db=new Client({host,port:Number(process.env.QA_FINANCE_PG_PORT||5432),user:'postgres',database:'lexfinance_fixture'});
 await db.connect();
 const query=(sql,args)=>db.query(sql,args);
 const auth=async(user,role='authenticated')=>{await query('reset role');await query('select set_config(\'request.jwt.claim.sub\',$1,false)',[user]);await query('set role '+role)};
 const summary=async(currency='IRR',months=3)=>(await query('select public.lexipfad_finance_summary($1,$2) as report',[currency,months])).rows[0].report;
 try {
  await query(`create role authenticated;create role anon;create role service_role;
   create schema auth;create schema private;
   revoke all on schema private from public;grant usage on schema private to authenticated;
   create function auth.uid() returns uuid language sql stable set search_path='' as
     $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
   create table public.profiles(id uuid primary key,role text not null);
   insert into public.profiles values ('${owner}','admin'),('${editor}','editor'),('${author}','author'),('${learner}','learner');`);
  const root=path.join(__dirname,'..','backend');
  const schema=await fs.readFile(path.join(root,'supabase-schema.sql'),'utf8');
  const guard=schema.match(/create or replace function private\.is_admin\(\)[\s\S]*?\$\$;/)?.[0];
  assert.ok(guard);await query(guard);
  const migration=await fs.readFile(path.join(root,'migrations','20261209_v36_finance_reporting.sql'),'utf8');
  await query(migration);await query(migration);
  await auth('', 'anon');await assert.rejects(summary(),{code:'42501'});
  for(const user of [editor,author,learner,'']){await auth(user);await assert.rejects(summary(),{code:'42501'});await assert.rejects(query("select private.finance_summary('IRR',3)"),{code:'42501'});}
  await auth(owner);
  assert.deepEqual(await summary(),{status:'not_connected'});
  for(const invalid of ['XSS',null])await assert.rejects(summary(invalid),{code:'22023'});
  await assert.rejects(summary('IRR',150),{code:'22023'});
  await assert.rejects(query('select * from private.finance_settlement_events'),{code:'42501'});
  await assert.rejects(query("insert into private.finance_coverage values('IRR',current_date,current_date)"),{code:'42501'});
  await query('reset role');
  await query(`with d as (select ((now() at time zone 'Asia/Tehran')::date) as today,(date_trunc('month',now() at time zone 'Asia/Tehran')::date) as m)
    insert into private.finance_coverage select 'IRR',(m-interval '2 months')::date,today from d union all select 'EUR',m,today from d`);
  await query(`with d as (select (date_trunc('month',now() at time zone 'Asia/Tehran')::date) as m)
    insert into private.finance_settlement_events
      select 'IRR','fixture','fake-1','receipt',(m-interval '2 months')::date,10000 from d union all
      select 'IRR','fixture','fake-2','receipt',(m-interval '1 month')::date,16000 from d union all
      select 'IRR','fixture','fake-2','refund',(m-interval '1 month')::date,1000 from d union all
      select 'IRR','fixture','fake-3','refund',m,500 from d union all
      select 'IRR','fixture','future','receipt',m+interval '2 months',1 from d union all
      select 'EUR','fixture','unit-1','receipt',m,200 from d`);
  await assert.rejects(query("insert into private.finance_settlement_events values('IRR','fixture','fake-2','receipt',current_date,42)"),{code:'23505'});
  await auth(owner);
  let report=await summary();
  assert.equal(report.status,'ready');
  assert.equal(report.timezone,'Asia/Tehran');
  assert.deepEqual(report.periods.map(p=>[p.gross,p.refunds,p.net,p.receipts]),[['10000','0','10000','1'],['16000','1000','15000','1'],['0','500','-500','0']]);
  assert.ok(report.periods.slice(0,2).every(p=>p.complete));
  report=await summary('EUR',6);
  assert.ok(report.periods.slice(0,5).every(p=>p.net===null&&p.through===null));
  assert.equal(report.periods.at(-1).net,'200');
  assert.ok(!JSON.stringify(report).includes('unit-1'));
  await query('reset role');await query("update public.profiles set role='editor' where id=$1",[owner]);
  await auth(owner);await assert.rejects(summary(),{code:'42501'});
  console.log('Finance PostgreSQL QA passed: migration replay, narrow RPC guard and revocation, absent vs covered zero, refunds, no future/currency leakage, and no direct browser access.');
 }finally{await db.end();}
})().catch(err=>{console.error(err);process.exit(1)});
