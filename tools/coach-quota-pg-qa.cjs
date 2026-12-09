/* DISPOSABLE empty local PostgreSQL only. Refuses remote servers and nonempty fixtures.
 * Run with LEXIPFAD_QA_PG_PASSWORD, LEXIPFAD_QA_PG_PORT and optional PG_MODULE.
 */
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const {Client}=require(process.env.PG_MODULE||'pg');
const path=require('node:path');
const root=path.resolve(__dirname,'..');
const read=p=>fs.readFile(path.join(root,p),'utf8');
const userIds=Array.from({length:64},(_,i)=>'00000000-0000-4000-8000-'+String(i+1).padStart(12,'0'));
(async()=>{
 const password=process.env.LEXIPFAD_QA_PG_PASSWORD||'';
 assert(/^lex-coach-fixture-[a-f0-9]{32}$/.test(password),'Use a dedicated empty local fixture cluster');
 const config={host:'127.0.0.1',port:Number(process.env.LEXIPFAD_QA_PG_PORT||15987),user:'postgres',database:'postgres',password};
 const db=new Client(config);
 await db.connect();
 const run=(s,args=[])=>db.query(s,args);
 const scalar=async(s,args)=>Object.values((await run(s,args)).rows[0]||{})[0];
 const as=async (name,fn)=>{
   await run('begin');
   try{
     await run('set local role '+name);
     const value=await fn();await run('commit');return value;
   }catch(e){await run('rollback');throw e;}
 };
 try{
   assert.equal(await scalar("select count(*)::int from pg_tables where schemaname='public'"),0,'Fixture database must be empty');
   await run(`
     create role anon;
     create role authenticated;
     create role service_role;
     create schema auth;
     create table auth.users(id uuid primary key,email text);
     create function auth.uid() returns uuid language sql stable as $$
       select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid
     $$;
     grant usage on schema auth to anon,authenticated;
     create schema storage;
     create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
     create table storage.objects(id uuid primary key,bucket_id text,name text);
     alter table storage.objects enable row level security;
     create function storage.foldername(text) returns text[] language sql immutable as $$select string_to_array($1,'/')$$;
     create function storage.allow_any_operation(text[]) returns boolean language sql immutable as $$select true$$;
   `);
   await run(await read('backend/supabase-schema.sql'));
   const latest='20261209_v39_coach_quota.sql';
   const migrations=(await fs.readdir(path.join(root,'backend/migrations'))).filter(f=>f.endsWith('.sql')&&f<latest).sort();
   for(const file of migrations)await run(await read('backend/migrations/'+file));
   for(const id of userIds)await run('insert into auth.users(id) values($1)',[id]);
   const migration=await read('backend/migrations/'+latest);
   await run(migration);
   await run(migration);
   const bucket=await scalar("select (statement_timestamp() at time zone 'UTC')::date::text");
   const fq='public.lexipfad_consume_coach_quota(uuid,integer)';
   for(const role of ['anon','authenticated','service_role']){
     assert.equal(await scalar('select has_function_privilege($1,$2,$3)',[role,fq,'execute']),role==='service_role');
     assert.equal(await scalar("select has_table_privilege($1,'private.coach_daily_user_quota','select')",[role]),false);
     assert.equal(await scalar("select has_table_privilege($1,'private.coach_daily_global_quota','insert')",[role]),false);
   }
   const call=(id,n)=>as('service_role',()=>scalar('select public.lexipfad_consume_coach_quota($1,$2)',[id,n]));
   for(const n of [null,0,3,-1])assert.equal(await call(userIds[0],n),false);
   assert.equal(await call('00000000-0000-4000-8000-123456789012',1),false);
   assert.equal(await scalar('select count(*)::int from private.coach_daily_global_quota'),0);
   await run("set timezone to 'Pacific/Kiritimati'");
   for(const n of [2,2,2,1])assert.equal(await call(userIds[0],n),true);
   assert.equal(await call(userIds[0],2),false);
   assert.equal(await scalar('select used_units from private.coach_daily_global_quota where quota_day=$1',[bucket]),7);
   assert.equal(await call(userIds[0],1),true);
   assert.equal(await call(userIds[0],1),false);
   assert.equal(await scalar('select used_units from private.coach_daily_user_quota where quota_day=$1 and user_id=$2',[bucket,userIds[0]]),8);

   const values=await Promise.all(userIds.slice(1,63).map(async (userId)=>{
     const connection=new Client(config);
     await connection.connect();
     try{
       await connection.query('set role service_role');
       return (await connection.query('select public.lexipfad_consume_coach_quota($1,2) as consumed',[userId])).rows[0].consumed;
     }finally{await connection.end();}
   }));
   assert.equal(values.filter(Boolean).length,56);
   assert.equal(await scalar('select used_units from private.coach_daily_global_quota where quota_day=$1',[bucket]),120);
   assert.equal(await scalar('select sum(used_units)::int from private.coach_daily_user_quota where quota_day=$1',[bucket]),120);
   assert.equal(await scalar('select count(*)::int from private.coach_daily_user_quota where quota_day=$1',[bucket]),57);
   assert.equal(await call(userIds[63],1),false);
   assert.equal(await scalar('select count(*)::int from private.coach_daily_user_quota where user_id=$1',[userIds[63]]),0);
   // Approved calls perform bounded cleanup; rejected calls do not mutate old buckets.
   await run("insert into private.coach_daily_global_quota(quota_day,used_units) values($1::date-8,1)",[bucket]);
   await run("insert into private.coach_daily_user_quota(quota_day,user_id,used_units) values($1::date-8,$2,1)",[bucket,userIds[0]]);
   assert.equal(await call(userIds[63],1),false);
   assert.equal(await scalar('select count(*)::int from private.coach_daily_global_quota'),2);
   await run('delete from private.coach_daily_global_quota where quota_day=$1',[bucket]);
   await run('delete from private.coach_daily_user_quota where quota_day=$1',[bucket]);
   assert.equal(await call(userIds[0],1),true);
   assert.equal(await scalar('select count(*)::int from private.coach_daily_global_quota'),1);
   assert.equal(await scalar('select count(*)::int from private.coach_daily_user_quota'),1);
   await run('delete from auth.users where id=$1',[userIds[0]]);
   assert.equal(await scalar('select count(*)::int from private.coach_daily_user_quota'),0);
   assert.equal(await scalar('select used_units from private.coach_daily_global_quota'),1);
   console.log('Coach quota PostgreSQL QA PASS: full chain/reapply, grants, UTC unit limits, concurrent daily budget, no rejected writes, cleanup and user deletion');
 }finally{await db.end();}
})().catch(err=>{console.error(err);process.exit(1);});
