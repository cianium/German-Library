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
 assert(/^lex-media-fixture-[a-f0-9]{32}$/.test(password),'Use a dedicated empty local fixture cluster');
 const db=new Client({host:'127.0.0.1',port:Number(process.env.LEXIPFAD_QA_PG_PORT||15986),user:'postgres',database:'postgres',password});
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
 try{
   assert.equal(await scalar("select count(*)::int from pg_tables where schemaname='public'"),0,'Fixture database must be empty');
   await run(`
     create role anon;
     create role authenticated;
     create role service_role bypassrls;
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
   const latest='20261209_v38_typed_media_details.sql';
   const migrations=(await fs.readdir(path.join(root,'backend/migrations'))).filter(f=>f.endsWith('.sql')&&f<latest).sort();
   for(const file of migrations)await run(await read('backend/migrations/'+file));
   for(const id of Object.values(ids))await run('insert into auth.users(id) values($1)',[id]);
   await run("update public.profiles set role='author' where id=$1",[ids.learner]);
   await run("update public.profiles set role='editor' where id=$1",[ids.editor]);
   await as('editor',()=>run(`insert into public.resources(id,collection,type,title,source_url,status)
     values('legacy','media','Film','Legacy Example','https://fixture.invalid/film','published')`));
   const migration=await read('backend/migrations/'+latest);
   await run(migration);
   await run(migration);
   assert.deepEqual(await scalar("select media_details from public.resources where id='legacy'"),{});
   const ep={season:1,number:1,title:'Erste Folge',url:'https://fixture.invalid:443/episode?q=@1',durationMinutes:0.25,description:'Erster Teil'};
   const insert=(id,type,details,status='draft',url='',collection='media',level=null)=>run(
     'insert into public.resources(id,collection,type,title,media_details,status,source_url,level_code) values($1,$2,$3,$1,$4::jsonb,$5,$6,$7)',
     [id,collection,type,JSON.stringify(details),status,url,level]
   );
   await as('learner',()=>insert('series','Series',{episodes:[ep,{...ep,season:2,url:'https://[::1]/example'}]}));
   assert.equal(await as('anon',()=>scalar("select count(*)::int from public.resources where id='series'")),0);
   assert.equal(await as('learner2',()=>scalar("select count(*)::int from public.resources where id='series'")),0);
   assert.equal(await as('learner',()=>scalar("select count(*)::int from public.resources where id='series'")),1);
   await assert.rejects(as('learner',()=>run("update public.resources set status='published' where id='series'")),{code:'42501'});
   await as('editor',()=>run("update public.resources set status='published' where id='series'"));
   assert.equal(await as('anon',()=>scalar("select media_details #>> '{episodes,0,title}' from public.resources where id='series'")),'Erste Folge');
   await as('editor',()=>insert('cartoon','Cartoon',{episodes:[ep]},'published'));
   await as('editor',()=>insert('podcast','Podcast',{episodes:[ep]},'published'));
   await run("insert into public.levels(code,title_fa,title_en) values('A1','Level','Level')");
   await as('editor',()=>insert('level-legacy-video','Video',{},'published','https://fixture.invalid/resource','level','A1'));
   await assert.rejects(as('editor',()=>insert('level-metadata','Video',{year:2025},'draft','','level','A1')),{code:'23514'});
   await as('editor',()=>insert('film','Film',{year:2025,creator:'Filmmacher'},'published','https://fixture.invalid/normal'));
   await as('editor',()=>insert('music','Music',{year:2025,album:'Testalbum'},'published','https://fixture.invalid/album'));
   for(const [type,details] of [
     ['Series',null],['Series',[]],['Series',{episodes:null}],['Podcast',{episodes:[{...ep,season:2}]}],
     ['Series',{episodes:[ep,ep]}],['Series',{episodes:[{...ep,number:0}]}],['Series',{episodes:[{...ep,season:1.5}]}],
     ['Series',{episodes:[{...ep,title:' Leer '}]}],['Series',{episodes:[{...ep,description:null}]}],
     ['Series',{episodes:[{...ep,durationMinutes:1440.1}]}],['Series',{episodes:[{...ep,url:'http://fixture.invalid/normal'}]}],
     ['Series',{episodes:[{...ep,url:'https://fixture.invalid/space here'}]}],
     ['Series',{episodes:[{...ep,url:'https://user:password@fixture.invalid/normal'}]}],
     ['Series',{episodes:[{...ep,status:'draft'}]}],['Series',{episodes:Array.from({length:81},(_,i)=>({...ep,number:i+1}))}],
     ['Film',{album:'not music'}],['Music',{year:1887}],['Film',{year:2020.5}],['Film',{creator:null}],
     ['Article',{year:2025}]
   ])await assert.rejects(as('editor',()=>insert('invalid',type,details)),{code:'23514'});
   await assert.rejects(as('editor',()=>insert('empty-series','Series',{episodes:[]},'published')),{code:'23514',constraint:'resources_published_access_check'});
   await assert.rejects(as('editor',()=>insert('empty-film','Film',{year:2025},'published')),{code:'23514',constraint:'resources_published_access_check'});
   await assert.rejects(as('editor',()=>run("update public.resources set media_details=null where id='legacy'")),{code:'23502'});
   await as('editor',()=>run("update public.resources set status='archived' where id='series'"));
   assert.equal(await as('anon',()=>scalar("select count(*)::int from public.resources where id='series'")),0);
   for(const name of ['20261209_v39_coach_quota.sql','20261209_v40_private_vocabulary.sql','20261209_v41_learning_progress.sql']){
    const migration=await read('backend/migrations/'+name);await run(migration);await run(migration);
   }
   const studyMigration=await read('backend/migrations/20261209_v42_media_study_text.sql');
   await run(studyMigration);await run(studyMigration);
   const study={text:'Ich lese ein Buch.',rights:'owned',source:'QA original text'};
   await as('editor',()=>insert('study-film','Film',{study},'published','https://fixture.invalid/film'));
   assert.deepEqual(await as('anon',()=>scalar("select media_details->'study' from public.resources where id='study-film'")),study);
   await as('learner',()=>insert('study-podcast','Podcast',{episodes:[{...ep,study}]}));
   assert.equal(await as('anon',()=>scalar("select count(*)::int from public.resources where id='study-podcast'")),0);
   await as('editor',()=>run("update public.resources set status='published' where id='study-podcast'"));
   assert.deepEqual(await as('anon',()=>scalar("select media_details #> '{episodes,0,study}' from public.resources where id='study-podcast'")),study);
   for(const bad of [{...study,rights:'unlicensed'},{...study,source:''},{text:'no rights'},{...study,text:'x'.repeat(12001)}]){
    await assert.rejects(as('editor',()=>insert('bad-study','Film',{study:bad})),{code:'23514'});
    await assert.rejects(as('editor',()=>insert('bad-episode-study','Series',{episodes:[{...ep,study:bad}]})),{code:'23514'});
   }
   console.log('Media rights and study text PostgreSQL QA PASS');
   const readingMigration=await read('backend/migrations/20261209_v43_article_reading_progress.sql');await run(readingMigration);await run(readingMigration);
   const aid='88888888-8888-4888-8888-888888888888';
   await as('editor',()=>run("insert into public.articles(id,slug,title,author_id,author_name,status,body_html) values($1,'qa-reading','QA reading article',$2,'QA Editor','draft','<p>Ich lese.</p>')",[aid,ids.editor]));
   await as('editor',()=>run("update public.articles set status='published' where id=$1",[aid]));
   const ver=await scalar("select snapshot->>'updated_at' from public.article_publications where article_id=$1",[aid]);assert.ok(ver);
   const sql=async(q,args)=>{await run('set role service_role');try{return await scalar(q,args);}finally{await run('reset role');}};
   assert.equal(await scalar("select has_table_privilege('authenticated','public.lex_article_reading','select')"),false);
   assert.equal(await scalar("select has_function_privilege('anon','public.lex_article_read_get(uuid,uuid,text)','execute')"),false);
   const put=(u,v,n=42,done=false)=>sql('select public.lex_article_read_save($1,$2,$3,$4,$5)',[u,aid,v,n,done]);
   const get=(u,v)=>sql('select public.lex_article_read_get($1,$2,$3)',[u,aid,v]);
   const recent=u=>sql('select public.lex_article_read_recent($1)',[u]);
   assert.equal((await put(ids.learner,ver)).position,42);
   assert.equal((await get(ids.learner2,ver)).saved,false);
   assert.equal((await recent(ids.learner)).length,1);assert.deepEqual(await recent(ids.learner2),[]);
   assert.equal((await put(ids.learner,ver,101)).error,'invalid');
   assert.equal((await put(ids.learner,ver,0,true)).position,100);
   assert.equal((await get(ids.learner,ver)).completed,true);
   await run("update public.article_publications set snapshot=jsonb_set(snapshot,'{updated_at}',to_jsonb('2027-01-01T00:00:00Z'::text)) where article_id=$1",[aid]);
   assert.equal((await get(ids.learner,ver)).error,'conflict');
   assert.equal((await get(ids.learner,'2027-01-01T00:00:00Z')).stale,true);
   assert.equal((await recent(ids.learner))[0].position,0);
   assert.equal((await put(ids.learner,ver)).error,'conflict');
   assert.equal((await put(ids.learner,'2027-01-01T00:00:00Z')).completed,false);
   assert.equal((await sql('select public.lex_article_read_clear($1,$2)',[ids.learner2,aid])).deleted,false);
   assert.equal((await sql('select public.lex_article_read_clear($1,$2)',[ids.learner,aid])).deleted,true);
   await as('editor',()=>run("update public.articles set status='archived' where id=$1",[aid]));
   assert.equal((await get(ids.learner,ver)).error,'not-found');
   console.log('Article reading PostgreSQL QA PASS: scoped private bookmarks, version change, clear and archive');
   await as('learner',()=>insert('old-author-draft','Film',{}));
   const isolation=await read('backend/migrations/20261209_v44_writer_role_isolation.sql');await run(isolation);await run(isolation);
   assert.equal(await as('learner',()=>scalar("select count(*)::int from public.resources where id='old-author-draft'")),0);
   assert.equal(await as('editor',()=>scalar("select count(*)::int from public.resources where id='old-author-draft'")),1);
   assert.equal(await as('learner',()=>scalar("select count(*)::int from public.resources where id='study-film'")),1);
   await assert.rejects(as('learner',()=>insert('forbidden-author-media','Film',{})),{code:'42501'});
   assert.equal((await as('learner',()=>run("update public.resources set title='blocked' where id='old-author-draft'"))).rowCount,0);
   assert.equal((await as('editor',()=>run("update public.resources set title='editor reviewed' where id='old-author-draft'"))).rowCount,1);
   const writerArticle='77777777-7777-4777-8777-777777777777';
   await as('learner',()=>run("insert into public.articles(id,slug,title,author_id,author_name,status,body_html) values($1,'qa-writer','QA writer article',$2,'QA Writer','draft','<p>Ich schreibe.</p>')",[writerArticle,ids.learner]));
   assert.equal(await as('learner',()=>scalar('select count(*)::int from public.articles where id=$1',[writerArticle])),1);
   assert.equal(await as('learner2',()=>scalar('select count(*)::int from public.articles where id=$1',[writerArticle])),0);
   await run('grant usage on schema storage to authenticated; grant select,insert,update,delete on storage.objects to authenticated');
   const file='99999999-9999-4999-8999-999999999999',draftFile='99999999-9999-4999-8999-999999999998';
   await assert.rejects(as('learner',()=>run("insert into storage.objects(id,bucket_id,name) values($1,'resource-files',$2)",[file,'authors/'+ids.learner+'/test.pdf'])),{code:'42501'});
   await as('editor',()=>run("insert into storage.objects(id,bucket_id,name) values($1,'resource-files',$2)",[file,'authors/'+ids.learner+'/test.pdf']));
   assert.equal(await as('learner',()=>scalar("select count(*)::int from storage.objects where id=$1",[file])),0);
   await as('learner',()=>run("insert into storage.objects(id,bucket_id,name) values($1,'article-drafts',$2)",[draftFile,ids.learner+'/'+writerArticle+'/cover.png']));
   assert.equal(await as('learner',()=>scalar("select count(*)::int from storage.objects where id=$1",[draftFile])),1);
   console.log('Writer isolation PostgreSQL QA PASS: legacy drafts preserved, published read, editor write, author article and file ownership');
   const signals=await read('backend/migrations/20261209_v45_article_engagement.sql');await run(signals);await run(signals);
   await as('editor',()=>run("update public.articles set status='published' where id=$1",[writerArticle]));
   const signal=(u,kind,value)=>sql('select public.lex_article_signal_set($1,$2,$3,$4)',[u,writerArticle,kind,value]);
   const stat=u=>sql('select public.lex_writer_article_stats($1)',[u]);
   assert.equal(await scalar("select has_table_privilege('authenticated','public.lex_article_signals','select')"),false);
   assert.equal(await scalar("select has_function_privilege('authenticated','public.lex_writer_article_stats(uuid)','execute')"),false);
   assert.equal((await signal(ids.learner,'helpful',true)).error,'forbidden');
   assert.equal((await signal(ids.learner2,'helpful',true)).helpfulCount,1);
   assert.equal((await signal(ids.learner2,'helpful',true)).helpfulCount,1);
   assert.equal((await signal(ids.learner3,'read',true)).readCount,1);
   assert.equal((await stat(ids.learner2)).error,'forbidden');
   assert.equal((await stat(ids.learner)).articles[0].helpful_count,1);
   assert.equal((await stat(ids.editor)).articles[0].read_count,1);
   assert.equal(await as('anon',()=>scalar("select helpful_count from public.lex_popular_articles where slug='qa-writer'")), '1');
   await run("update public.profiles set role='author' where id=$1",[ids.learner3]);
   assert.deepEqual((await stat(ids.learner3)).articles,[]);
   assert.equal((await signal(ids.learner2,'helpful',false)).helpfulCount,0);
   assert.equal(await as('anon',()=>scalar("select count(*)::int from public.lex_popular_articles where slug='qa-writer'")),0);
   assert.equal((await signal(ids.learner2,'helpful',true)).helpfulCount,1);
   await run("delete from auth.users where id=$1",[ids.learner2]);
   assert.equal((await stat(ids.learner)).articles[0].helpful_count,0);
   await as('editor',()=>run("update public.articles set status='archived' where id=$1",[writerArticle]));
   assert.deepEqual((await stat(ids.learner)).articles,[]);
   console.log('Article engagement PostgreSQL QA PASS: explicit idempotent votes, undo, author isolation, public totals, account cascade and archive');
   const timing=await read('backend/migrations/20261209_v46_timed_media_study.sql');await run(timing);await run(timing);
   const timed={...study,cues:[{start:0,end:2.5,text:'Guten Morgen.'},{start:2.5,end:5,text:'Ich lese.'}]};
   await as('editor',()=>insert('timed-film','Film',{study:timed},'published','https://fixture.invalid/film.mp4'));
   assert.deepEqual(await as('anon',()=>scalar("select media_details->'study' from public.resources where id='timed-film'")),timed);
   for(const cues of [null,[],[{start:4,end:3,text:'bad'}],[{start:0,end:3,text:'one'},{start:2,end:4,text:'overlap'}],[{start:'0',end:4,text:'bad'}],[{start:0,end:86401,text:'bad'}]]){
    await assert.rejects(as('editor',()=>insert('bad-timed','Film',{study:{...study,cues}})),{code:'23514'});
   }
   console.log('Timed media cue validation PASS');
   const epub=await read('backend/migrations/20261209_v47_epub_private_notes.sql');await run(epub);await run(epub);
   assert.equal(await sql('select public.lexipfad_consume_coach_quota($1,1)',[ids.learner]),true);
   assert.equal(Number((await sql('select public.lex_learning_progress($1)',[ids.learner])).xp),0);
   assert.equal((await sql("select public.lex_epub_write($1,'sample-v1','note',null,null,'Full chain fixture')",[ids.learner])).note,'Full chain fixture');
   assert.equal((await sql("select public.lex_epub_get($1,'sample-v1')",[ids.learner3])).saved,false);
   console.log('Full migration chain through v47 PASS (isolated PostgreSQL fixture)');
   const schedule=await read('backend/migrations/20261209_v48_scheduled_first_publication.sql');await run(schedule);await run(schedule);
   const scheduled='99999999-9999-4999-8999-999999999991';
   await as('learner',()=>run("insert into public.articles(id,slug,title,author_id,author_name,status,body_html,excerpt,meta_description) values($1,'qa-schedule','QA scheduled article',$2,'QA Writer','in_review','<p>Ich lese einen neuen Text.</p>','QA excerpt','QA description')",[scheduled,ids.learner]));
   const rev=await scalar('select revision from public.articles where id=$1',[scheduled]);
   const at=new Date(Date.now()+3600000).toISOString();
   const approve=(actor,revision=rev)=>as(actor,()=>scalar('select public.lex_schedule_article($1,$2,$3)',[scheduled,revision,at]));
   await assert.rejects(approve('learner'),{code:'42501'});
   assert.equal((await approve('editor',rev+1)).error,'conflict');
   const approved=await approve('editor');assert.equal(approved.ok,true);
   const count=()=>as('anon',()=>scalar("select count(*)::int from public.published_articles where slug='qa-schedule'"));
   assert.equal(await count(),0);
   assert.equal(await as('anon',()=>scalar("select count(*)::int from public.article_publications where article_id=$1",[scheduled])),0);
   assert.equal(await as('learner3',()=>scalar("select count(*)::int from public.article_publications where article_id=$1",[scheduled])),0);
   assert.equal((await sql('select public.lex_article_signal_set($1,$2,$3,$4)',[ids.learner3,scheduled,'read',true])).error,'not-found');
   assert.equal((await sql('select public.lex_article_read_get($1,$2,$3)',[ids.learner3,scheduled,'before-release'])).error,'not-found');
   await assert.rejects(as('learner',()=>run('update public.articles set scheduled_publish_at=null where id=$1',[scheduled])),{code:'42501'});
   const cancel=await as('editor',()=>scalar('select public.lex_cancel_article_schedule($1,$2)',[scheduled,approved.revision]));
   assert.equal(cancel.ok,true);assert.equal(await count(),0);
   assert.equal(await scalar('select count(*)::int from public.article_publications where article_id=$1',[scheduled]),0);
   await as('learner',()=>run("update public.articles set status='in_review' where id=$1",[scheduled]));
   const revised=await scalar('select revision from public.articles where id=$1',[scheduled]);
   assert.equal((await approve('editor',revised)).ok,true);
   await as('learner',()=>run("update public.articles set body_html='<p>Private later edit.</p>',status='in_review' where id=$1",[scheduled]));
   await assert.rejects(as('editor',()=>run("update public.articles set status='published' where id=$1",[scheduled])),{code:'23514'});
   await run("update public.article_publications set release_at=clock_timestamp()-interval '1 second' where article_id=$1",[scheduled]);
   assert.equal(await count(),1);
   assert.equal(await as('anon',()=>scalar("select body_html from public.published_articles where slug='qa-schedule'")),'<p>Ich lese einen neuen Text.</p>');
   console.log('Scheduled publication QA PASS: editor approval, stale revision, hidden public/API reads, cancel, release boundary, approved snapshot');
   const quizMigration=await read('backend/migrations/20261209_v49_article_graded_quizzes.sql');await run(quizMigration);await run(quizMigration);
   const quizArticle='99999999-9999-4999-8999-999999999992';
   await as('learner',()=>run("insert into public.articles(id,slug,title,author_id,author_name,status,body_html,excerpt,meta_description) values($1,'qa-quiz','QA graded quiz article',$2,'QA Writer','in_review','<p>Ich lese einen neuen Text.</p>','QA excerpt','QA description')",[quizArticle,ids.learner]));
   const questions=[{prompt:'Was lese ich?',options:['Text','Brot'],answer:0},{prompt:'Wie viele?',options:['Eins','Zwei','Drei'],answer:1}];
   await as('learner',()=>run('insert into public.lex_article_quiz_drafts(article_id,questions) values($1,$2::jsonb)',[quizArticle,JSON.stringify(questions)]));
   assert.equal(await as('learner3',()=>scalar('select count(*)::int from public.lex_article_quiz_drafts where article_id=$1',[quizArticle])),0);
   assert.equal(await scalar("select has_table_privilege('authenticated','public.lex_article_quizzes','select')"),false);
   assert.equal(await scalar("select has_function_privilege('authenticated','public.lex_article_quiz_submit(uuid,uuid,jsonb)','execute')"),false);
   await as('editor',()=>run("update public.articles set status='published' where id=$1",[quizArticle]));
   const ar=await scalar('select revision from public.articles where id=$1',[quizArticle]);
   const qver=await scalar("select snapshot->>'updated_at' from public.article_publications where article_id=$1",[quizArticle]);
   const approveQuiz=(actor,dr=1)=>as(actor,()=>scalar('select public.lex_approve_article_quiz($1,$2,$3)',[quizArticle,ar,dr]));
   await assert.rejects(approveQuiz('learner'),{code:'42501'});
   assert.equal((await approveQuiz('editor',2)).error,'conflict');
   const q=await approveQuiz('editor');assert.equal(q.ok,true);
   const getQuiz=u=>sql('select public.lex_article_quiz_get($1,$2,$3)',[u,quizArticle,qver]);
   const submitQuiz=(u,answers)=>sql('select public.lex_article_quiz_submit($1,$2,$3::jsonb)',[u,q.quizId,JSON.stringify(answers)]);
   assert.deepEqual((await getQuiz(ids.learner3)).questions,questions.map(({prompt,options})=>({prompt,options})));
   assert.equal((await submitQuiz(ids.learner3,[0,3])).error,'invalid');
   assert.equal((await submitQuiz(ids.learner3,[0,1])).correct,2);
   assert.equal((await submitQuiz(ids.learner3,[1,0])).correct,2);
   assert.equal((await getQuiz(ids.admin)).completed,false);
   assert.equal((await submitQuiz(ids.admin,[1,0])).correct,0);
   assert.equal((await getQuiz(ids.admin)).questions,undefined);
   await as('learner',()=>run('update public.lex_article_quiz_drafts set questions=$2::jsonb where article_id=$1',[quizArticle,JSON.stringify([{...questions[0],answer:1},questions[1]])]));
   assert.equal((await getQuiz(ids.learner3)).correct,2);
   const replacement=await approveQuiz('editor',2);assert.equal(replacement.ok,true);assert.notEqual(replacement.quizId,q.quizId);
   assert.equal((await submitQuiz(ids.learner3,[0,1])).error,'conflict');
   assert.equal((await getQuiz(ids.learner3)).completed,false);
   await as('editor',()=>run("update public.articles set status='archived' where id=$1",[quizArticle]));
   assert.equal((await getQuiz(ids.admin)).error,'conflict');
   console.log('Graded article quizzes PostgreSQL QA PASS: private keys, exact revisions, editor approval, score, replay, account isolation and archive');
   console.log('Typed media PostgreSQL QA PASS: full chain/reapply, legacy defaults, parent publish gates, scoped draft visibility, typed fields and valid episodic access');
 }finally{await db.end();}
})().catch(err=>{console.error(err);process.exit(1);});
