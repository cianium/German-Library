\set ON_ERROR_STOP on
-- Run only against the dedicated CI fixture database.
create role anon;
create role authenticated;
create role service_role bypassrls;
create schema auth;
create table auth.users(id uuid primary key);
insert into auth.users values ('11111111-1111-4111-8111-111111111111'),('22222222-2222-4222-8222-222222222222');
\ir ../backend/migrations/20261209_v40_private_vocabulary.sql
\ir ../backend/migrations/20261209_v40_private_vocabulary.sql
\ir ../backend/migrations/20261209_v41_learning_progress.sql
\ir ../backend/migrations/20261209_v41_learning_progress.sql
\ir ../backend/migrations/20261209_v47_epub_private_notes.sql
\ir ../backend/migrations/20261209_v47_epub_private_notes.sql
do $$
begin
 if has_table_privilege('authenticated','public.lex_vocab_entries','select')
 or has_table_privilege('anon','public.lex_vocab_entries','insert')
 or has_table_privilege('authenticated','public.lex_vocab_cards','update')
 or has_function_privilege('authenticated','public.lex_vocab_save(uuid,text,text,text,text,text,text,text,text)','execute')
 or has_function_privilege('anon','public.lex_vocab_due(uuid)','execute')
 or has_function_privilege('authenticated','public.lex_learning_goal(uuid,integer)','execute')
 or has_table_privilege('authenticated','public.lex_learning_preferences','update')
 then raise exception 'Browser privilege leak'; end if;
 if exists(select from pg_class where relname in ('lex_vocab_entries','lex_vocab_cards','lex_vocab_reviews') and not relrowsecurity) then raise exception 'RLS missing'; end if;
end $$;
set role service_role;
do $$
declare
 a constant uuid:='11111111-1111-4111-8111-111111111111';
 b constant uuid:='22222222-2222-4222-8222-222222222222';
 req constant uuid:='33333333-3333-4333-8333-333333333333';
 row1 jsonb; row2 jsonb; entry uuid; card uuid;
 due timestamptz:=clock_timestamp()+interval '1 day';
 state jsonb;
begin
 row1:=public.lex_vocab_save(a,'Bank','بانک','','','','A1','die','Banken');
 entry:=(row1->>'id')::uuid;
 if not (row1->>'created')::boolean then raise exception 'First save'; end if;
 row2:=public.lex_vocab_save(a,'Bank','بانک','','','','A1','die','Banken');
 if (row2->>'created')::boolean or (row2->>'id')::uuid<>entry then raise exception 'Duplicate sense'; end if;
 perform public.lex_vocab_save(a,'Bank','نیمکت','','','','A2','die','Bänke');
 perform public.lex_vocab_save(b,'Bank','بانک','','','','A1','die','Banken');
 if (public.lex_vocab_snapshot(a,'','','',0)->>'total')::int<>2 or (public.lex_vocab_snapshot(b,'','','',0)->>'total')::int<>1 then raise exception 'Account separation'; end if;
 if jsonb_array_length(public.lex_vocab_snapshot(a,'Bank','A1','',0)->'entries')<>1 then raise exception 'Filter'; end if;
 if jsonb_array_length(public.lex_vocab_due(a))<>4 or jsonb_array_length(public.lex_vocab_due(b))<>2 then raise exception 'Two directions'; end if;
 card:=(public.lex_vocab_due(a)->0->>'id')::uuid;
 if public.lex_vocab_review_context(b,card,req,3)->>'error'<>'not-found' then raise exception 'Cross-account card'; end if;
 state:=jsonb_build_object('reps',1,'due',due,'state',1);
 row1:=public.lex_vocab_apply_review(a,card,req,3,0,state,due,'{"rating":3}'::jsonb,'ts-fsrs@5.4.2/FSRS-6');
 if row1->>'version'<>'1' or row1->>'replayed'<>'false' then raise exception 'First review %',row1; end if;
 row2:=public.lex_vocab_apply_review(a,card,req,3,0,state,due,'{"rating":3}'::jsonb,'ts-fsrs@5.4.2/FSRS-6');
 if row2->>'version'<>'1' or row2->>'replayed'<>'true' then raise exception 'Replay %',row2; end if;
 if public.lex_vocab_apply_review(a,card,req,4,0,state,due,'{"rating":4}'::jsonb,'ts-fsrs@5.4.2/FSRS-6')->>'error'<>'conflict' then raise exception 'Replay mismatch'; end if;
 if public.lex_vocab_apply_review(a,card,gen_random_uuid(),3,0,state,due,'{"rating":3}'::jsonb,'ts-fsrs@5.4.2/FSRS-6')->>'error'<>'conflict' then raise exception 'Stale version'; end if;
 if public.lex_vocab_apply_review(a,card,gen_random_uuid(),3,1,state,due,'{"rating":3}'::jsonb,'ts-fsrs@5.4.2/FSRS-6')->>'error'<>'conflict' then raise exception 'Not due'; end if;
 if jsonb_array_length(public.lex_vocab_history(a))<>1 or jsonb_array_length(public.lex_vocab_history(b))<>0 then raise exception 'History ownership/replay'; end if;
 if (public.lex_learning_progress(a)->>'xp')::int<>5 or (public.lex_learning_progress(b)->>'xp')::int<>0 then raise exception 'XP ownership/replay'; end if;
 if (public.lex_learning_progress(a)->>'today')::int<>1 or (public.lex_learning_progress(a)->>'streak')::int<>1 then raise exception 'Progress day'; end if;
 if public.lex_learning_goal(a,10)->>'goal'<>'10' or public.lex_learning_goal(b,100)->>'error'<>'invalid' then raise exception 'Goal validation'; end if;
 if (public.lex_learning_progress(a)->>'goal')::int<>10 or (public.lex_learning_progress(b)->>'goal')::int<>5 then raise exception 'Private goal'; end if;
 if jsonb_array_length(public.lex_learning_progress(a)->'calendar')<>28 then raise exception 'Calendar'; end if;
 if public.lex_vocab_delete(b,entry)->>'deleted'<>'false' then raise exception 'Cross-account delete'; end if;
 if public.lex_vocab_delete(a,entry)->>'deleted'<>'true' then raise exception 'Own delete'; end if;
 if exists(select from public.lex_vocab_cards where entry_id=entry) then raise exception 'Cascade'; end if;
end $$;
do $$
declare a constant uuid:='11111111-1111-4111-8111-111111111111'; b constant uuid:='22222222-2222-4222-8222-222222222222'; k text:=repeat('a',64); v jsonb;
begin
 if has_table_privilege('authenticated','public.lex_epub_checkpoints','select') or has_function_privilege('authenticated','public.lex_epub_get(uuid,text)','execute') then raise exception 'EPUB permission leak'; end if;
 v:=public.lex_epub_write(a,k,'position',4,8,null);
 if v->>'chapter'<>'4' or v->>'paragraph'<>'8' then raise exception 'EPUB position %',v; end if;
 v:=public.lex_epub_write(a,k,'note',null,null,'private note');
 if v->>'note'<>'private note' or v->>'chapter'<>'4' then raise exception 'EPUB note preservation'; end if;
 v:=public.lex_epub_write(a,k,'position',5,9,null);
 if v->>'note'<>'private note' then raise exception 'EPUB checkpoint overwrote note'; end if;
 if public.lex_epub_get(b,k)->>'saved'<>'false' or public.lex_epub_write(b,k,'clear')->>'deleted'<>'false' then raise exception 'EPUB owner isolation'; end if;
 if public.lex_epub_write(a,k,'position',280,0,null)->>'error'<>'invalid' or public.lex_epub_write(a,k,'note',null,null,repeat('x',1501))->>'error'<>'invalid' then raise exception 'EPUB bounds'; end if;
 perform public.lex_epub_write(b,k,'note',null,null,'second user');
 if public.lex_epub_write(a,k,'clear')->>'deleted'<>'true' then raise exception 'EPUB clear'; end if;
end $$;
reset role;
delete from auth.users where id='22222222-2222-4222-8222-222222222222';
do $$begin
 if exists(select from public.lex_epub_checkpoints where user_id='22222222-2222-4222-8222-222222222222') or exists(select from public.lex_vocab_entries where user_id='22222222-2222-4222-8222-222222222222') or exists(select from public.lex_vocab_cards where user_id='22222222-2222-4222-8222-222222222222') then raise exception 'Account deletion cascade'; end if;
end $$;
\echo 'Vocabulary PostgreSQL QA PASS: migration reapply, grants/RLS, isolation, duplicate senses, two directions, replay, stale version, due and deletion.'

\echo 'EPUB private checkpoint/note QA PASS: grants, account isolation, independent updates, bounds, delete and cascade.'
