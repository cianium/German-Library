/* DISPOSABLE empty local PostgreSQL only. Refuses remote servers and nonempty fixtures.
 * Run with LEXIPFAD_QA_PG_PASSWORD, LEXIPFAD_QA_PG_PORT and optional PG_MODULE.
 */
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const {Client}=require(process.env.PG_MODULE||'pg');
const path=require('node:path');
const root=path.resolve(__dirname,'..');
const read=p=>fs.readFile(path.join(root,p),'utf8');
const ids=Object.fromEntries(['admin','learner','learner2','editor','learner3'].map((name,i)=>[name,'00000000-0000-4000-8000-00000000000'+(i+1)]));
(async()=>{
 const password=process.env.LEXIPFAD_QA_PG_PASSWORD||'';
 assert(/^lex-author-fixture-[a-f0-9]{32}$/.test(password),'Use a dedicated empty local fixture cluster');
 const db=new Client({host:'127.0.0.1',port:Number(process.env.LEXIPFAD_QA_PG_PORT||15983),user:'postgres',database:'postgres',password});
 await db.connect();
 const run=(s,args=[])=>db.query(s,args);
 const scalar=async(s,args)=>Object.values((await run(s,args)).rows[0]||{})[0];
 const as=async (name,fn)=>{
   await run('begin');
   try{
     await run('set local role '+(name==='anon'?'anon':'authenticated'));
     await run("select set_config('request.jwt.claim.sub',$1,true)",[ids[name]||'']);
     const value=await fn();await run('commit');return value;
   }catch(e){await run('rollback');throw e;}
 };
 const appMsg='Synthetic application for testing ordinary workflows only.';
 const call=(name,...args)=>scalar('select public.'+name+'('+args.map((_,i)=>'$'+(i+1)).join(',')+')',args);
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
   const known=[
     '20261014_v3_book_metadata.sql','20261014_v74_books_media.sql','20261014_vnext_articles.sql',
     '20261015_p0_article_source_read_access.sql','20261027_s1_author_resource_ownership.sql','20261028_v33_production_hardening.sql',
     '20261029_v34_admin_role_guard.sql','20261029_v34_admin_rpc_invoker.sql','20261029_v34_public_article_snapshots.sql',
     '20261208_v35_media_categories.sql','20261209_v36_finance_reporting.sql','20261209_v36_subscription_entitlements.sql'
   ];
   for(const file of known)await run(await read('backend/migrations/'+file));
   for(const id of Object.values(ids))await run('insert into auth.users(id) values($1)',[id]);
   // Emulate documented privileged initial staff bootstrap, before or after upgrade.
   const migration=await read('backend/migrations/20261209_v37_author_invitations.sql');
   await run(migration);
   await run(migration);
   await run("update public.profiles set role='admin' where id=$1",[ids.admin]);
   await run("update public.profiles set role='editor' where id=$1",[ids.editor]);
   assert.equal(await scalar("select has_table_privilege('anon','public.author_invitations','select')"),false);
   assert.equal(await scalar("select has_column_privilege('authenticated','public.profiles','role','update')"),false);
   assert.equal(await scalar("select not prosecdef from pg_proc where oid='public.admin_set_author(uuid,boolean)'::regprocedure"),true);
   assert.equal(await scalar("select has_function_privilege('anon','public.accept_author_invitation(uuid)','execute')"),false);
   const app=await as('learner',()=>call('submit_author_application','Synthetic Author',appMsg));
   assert(app.ok&&app.status==='pending');
   await assert.rejects(as('learner',()=>call('submit_author_application','Uncommitted change',appMsg)),{code:'23505'});
   assert.equal(await scalar('select display_name from public.profiles where id=$1',[ids.learner]),'Synthetic Author');
   const invite=await as('admin',()=>call('admin_create_author_invitation',ids.learner));
   assert(invite.ok&&invite.status==='pending'&&invite.expires_at);
   assert.equal((await as('admin',()=>call('admin_create_author_invitation',ids.learner))).id,invite.id);
   assert.equal(await as('learner2',()=>scalar('select count(*)::int from public.author_invitations')),0);
   assert.equal(await as('editor',()=>scalar('select count(*)::int from public.author_invitations')),0);
   assert.equal(await as('learner',()=>scalar('select count(*)::int from public.author_invitations')),1);
   assert.equal(await scalar('select role from public.profiles where id=$1',[ids.learner]),'learner');
   assert.equal((await as('learner',()=>call('accept_author_invitation',invite.id))).status,'accepted');
   assert.equal(await scalar('select status from public.author_requests where id=$1',[app.id]),'approved');
   assert.equal(await scalar('select count(*)::int from public.role_audit_events where subject_id=$1',[ids.learner]),1);
   const invite2=await as('admin',()=>call('admin_create_author_invitation',ids.learner2));
   assert.equal((await as('admin',()=>call('admin_revoke_author_invitation',invite2.id))).status,'revoked');
   const replacement=await as('admin',()=>call('admin_create_author_invitation',ids.learner2));
   assert.notEqual(replacement.id,invite2.id);
   const application2=await as('learner2',()=>call('submit_author_application','QA Learner',appMsg));
   assert.equal((await as('admin',()=>call('admin_review_author_request',application2.id,true,'Ordinary review'))).status,'approved');
   assert.equal(await scalar('select status from public.author_invitations where id=$1',[replacement.id]),'revoked');
   await as('admin',()=>call('admin_set_author',ids.learner2,false));
   assert.equal(await scalar('select role from public.profiles where id=$1',[ids.learner2]),'learner');
   const old=await scalar(`insert into public.author_invitations(user_id,created_by,created_at,expires_at)
     values($1,$2,now()-interval '10 days',now()-interval '3 days') returning id`,[ids.learner3,ids.admin]);
   const renewed=await as('admin',()=>call('admin_create_author_invitation',ids.learner3));
   assert.notEqual(renewed.id,old);
   assert.equal(await scalar('select status from public.author_invitations where id=$1',[old]),'expired');
   console.log('Author workflow PostgreSQL QA PASS: migration reapply, private grants and scoped inbox, atomic application, create/accept/revoke/expire, admin review/role compatibility, audits');
 }finally{await db.end();}
})().catch(err=>{console.error(err);process.exit(1);});
