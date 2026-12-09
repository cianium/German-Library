-- Versioned private answer keys, editorial approval, server-calculated scores.
begin;
create or replace function private.valid_article_quiz(p jsonb)
returns boolean language plpgsql immutable set search_path='' as $$
declare q jsonb; opt jsonb; a numeric; n integer;
begin
 if jsonb_typeof(p) is distinct from 'array' or octet_length(p::text)>32768 then return false; end if;
 if jsonb_array_length(p) not between 1 and 10 then return false; end if;
 for q in select value from jsonb_array_elements(p) loop
  if not coalesce(jsonb_typeof(q)='object' and (q-array['prompt','options','answer'])='{}'::jsonb
   and jsonb_typeof(q->'prompt')='string' and char_length(btrim(q->>'prompt')) between 4 and 500
   and jsonb_typeof(q->'options')='array' and jsonb_typeof(q->'answer')='number',false) then return false; end if;
  n:=jsonb_array_length(q->'options');a:=(q->>'answer')::numeric;
  if n not between 2 and 4 or a<>trunc(a) or a<0 or a>=n then return false; end if;
  for opt in select value from jsonb_array_elements(q->'options') loop
   if jsonb_typeof(opt) is distinct from 'string' or char_length(btrim(opt#>>'{}')) not between 1 and 240 then return false; end if;
  end loop;
  if (select count(distinct btrim(value#>>'{}')) from jsonb_array_elements(q->'options'))<>n then return false; end if;
 end loop;
 return true;
end $$;
revoke all on function private.valid_article_quiz(jsonb) from public,anon,authenticated,service_role;
grant execute on function private.valid_article_quiz(jsonb) to authenticated,service_role;

create table if not exists public.lex_article_quiz_drafts(
 article_id uuid primary key references public.articles(id) on delete cascade,
 questions jsonb not null check(private.valid_article_quiz(questions)),
 revision integer not null default 1 check(revision>0),
 updated_at timestamptz not null default now()
);
create table if not exists public.lex_article_quizzes(
 id uuid primary key default gen_random_uuid(),
 article_id uuid not null references public.articles(id) on delete cascade,
 publication_version text not null check(char_length(publication_version) between 1 and 96),
 draft_revision integer not null check(draft_revision>0),
 questions jsonb not null check(private.valid_article_quiz(questions)),
 approved_by uuid references auth.users(id) on delete set null,
 approved_at timestamptz not null default now(),
 active boolean not null default true
);
create unique index if not exists lex_article_quiz_active_idx on public.lex_article_quizzes(article_id,publication_version) where active;
create index if not exists lex_article_quiz_article_idx on public.lex_article_quizzes(article_id,publication_version);
create table if not exists public.lex_article_quiz_attempts(
 user_id uuid not null references auth.users(id) on delete cascade,
 quiz_id uuid not null references public.lex_article_quizzes(id) on delete cascade,
 correct integer not null check(correct>=0),
 total integer not null check(total between 1 and 10 and correct<=total),
 submitted_at timestamptz not null default now(),
 primary key(user_id,quiz_id)
);
create index if not exists lex_article_quiz_attempts_quiz_idx on public.lex_article_quiz_attempts(quiz_id);
alter table public.lex_article_quiz_drafts enable row level security;
alter table public.lex_article_quizzes enable row level security;
alter table public.lex_article_quiz_attempts enable row level security;
revoke all on public.lex_article_quiz_drafts,public.lex_article_quizzes,public.lex_article_quiz_attempts from public,anon,authenticated,service_role;
grant select on public.lex_article_quiz_drafts to authenticated;
grant insert(article_id,questions),update(questions) on public.lex_article_quiz_drafts to authenticated;
grant select on public.lex_article_quizzes to service_role;
grant select,insert on public.lex_article_quiz_attempts to service_role;
drop policy if exists "article quiz draft read" on public.lex_article_quiz_drafts;
create policy "article quiz draft read" on public.lex_article_quiz_drafts for select to authenticated using(
 (select private.can_review_articles()) or ((select private.can_manage_resources()) and exists(select 1 from public.articles a where a.id=article_id and a.author_id=(select auth.uid()))));
drop policy if exists "article quiz draft insert" on public.lex_article_quiz_drafts;
create policy "article quiz draft insert" on public.lex_article_quiz_drafts for insert to authenticated with check(
 (select private.can_review_articles()) or ((select private.can_manage_resources()) and exists(select 1 from public.articles a where a.id=article_id and a.author_id=(select auth.uid()))));
drop policy if exists "article quiz draft update" on public.lex_article_quiz_drafts;
create policy "article quiz draft update" on public.lex_article_quiz_drafts for update to authenticated using(
 (select private.can_review_articles()) or ((select private.can_manage_resources()) and exists(select 1 from public.articles a where a.id=article_id and a.author_id=(select auth.uid()))))
 with check((select private.can_review_articles()) or ((select private.can_manage_resources()) and exists(select 1 from public.articles a where a.id=article_id and a.author_id=(select auth.uid()))));

create or replace function private.bump_article_quiz_draft()
returns trigger language plpgsql security invoker set search_path='' as $$
begin new.revision:=old.revision+1;new.updated_at:=clock_timestamp();return new;end $$;
revoke all on function private.bump_article_quiz_draft() from public,anon,authenticated,service_role;
drop trigger if exists lex_article_quiz_draft_revision on public.lex_article_quiz_drafts;
create trigger lex_article_quiz_draft_revision before update on public.lex_article_quiz_drafts for each row execute function private.bump_article_quiz_draft();

-- Internal privileged write is necessary to copy a reviewed draft into the server-only
-- answer bank. Every invocation checks the real session's role, locks and exact revisions.
create or replace function private.approve_article_quiz(p_article uuid,p_article_revision integer,p_draft_revision integer)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=(select auth.uid()); source public.articles%rowtype; draft public.lex_article_quiz_drafts%rowtype; ver text; quiz uuid;
begin
 if actor is null or not coalesce(private.can_review_articles(),false) then raise insufficient_privilege using message='Editorial approval required'; end if;
 select * into source from public.articles where id=p_article for update;
 if not found or source.status<>'published' or source.revision is distinct from p_article_revision or source.published_snapshot is null then return jsonb_build_object('error','conflict'); end if;
 select snapshot->>'updated_at' into ver from public.article_publications where article_id=p_article;
 if ver is null or ver::timestamptz is distinct from source.updated_at then return jsonb_build_object('error','conflict'); end if;
 select * into draft from public.lex_article_quiz_drafts where article_id=p_article for update;
 if not found or draft.revision is distinct from p_draft_revision or not private.valid_article_quiz(draft.questions) then return jsonb_build_object('error','conflict'); end if;
 select id into quiz from public.lex_article_quizzes where article_id=p_article and publication_version=ver and active and draft_revision=p_draft_revision;
 if found then return jsonb_build_object('ok',true,'quizId',quiz,'draftRevision',draft.revision); end if;
 if (select count(*) from public.lex_article_quizzes where article_id=p_article and publication_version=ver)>=20 then return jsonb_build_object('error','limit'); end if;
 update public.lex_article_quizzes set active=false where article_id=p_article and publication_version=ver and active;
 insert into public.lex_article_quizzes(article_id,publication_version,draft_revision,questions,approved_by)
 values(p_article,ver,draft.revision,draft.questions,actor) returning id into quiz;
 return jsonb_build_object('ok',true,'quizId',quiz,'draftRevision',draft.revision);
end $$;
revoke all on function private.approve_article_quiz(uuid,integer,integer) from public,anon,authenticated,service_role;
grant execute on function private.approve_article_quiz(uuid,integer,integer) to authenticated;
create or replace function public.lex_approve_article_quiz(p_article uuid,p_article_revision integer,p_draft_revision integer)
returns jsonb language sql security invoker set search_path='' as $$
 select private.approve_article_quiz(p_article,p_article_revision,p_draft_revision);
$$;
revoke all on function public.lex_approve_article_quiz(uuid,integer,integer) from public,anon,authenticated,service_role;
grant execute on function public.lex_approve_article_quiz(uuid,integer,integer) to authenticated;

create or replace function public.lex_article_quiz_get(p_user uuid,p_article uuid,p_version text)
returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare q public.lex_article_quizzes%rowtype; a public.lex_article_quiz_attempts%rowtype;
begin
 if not exists(select 1 from public.lex_visible_article_publications p where p.article_id=p_article and p.snapshot->>'updated_at'=p_version) then return jsonb_build_object('error','conflict'); end if;
 select * into q from public.lex_article_quizzes where article_id=p_article and publication_version=p_version and active;
 if not found then return jsonb_build_object('available',false); end if;
 select * into a from public.lex_article_quiz_attempts where user_id=p_user and quiz_id=q.id;
 if found then return jsonb_build_object('available',true,'quizId',q.id,'completed',true,'correct',a.correct,'total',a.total); end if;
 return jsonb_build_object('available',true,'quizId',q.id,'completed',false,'questions',
  (select jsonb_agg(jsonb_build_object('prompt',v->>'prompt','options',v->'options') order by ord)
   from jsonb_array_elements(q.questions) with ordinality as items(v,ord)));
end $$;

create or replace function public.lex_article_quiz_submit(p_user uuid,p_quiz uuid,p_answers jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare q public.lex_article_quizzes%rowtype; a public.lex_article_quiz_attempts%rowtype; n integer; i integer; v jsonb; selected numeric; correct_count integer:=0;
begin
 if p_user is null or p_quiz is null or jsonb_typeof(p_answers) is distinct from 'array' then return jsonb_build_object('error','invalid'); end if;
 if jsonb_array_length(p_answers) not between 1 and 10 then return jsonb_build_object('error','invalid'); end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('lex-article-quiz:'||p_user::text,0));
 select * into q from public.lex_article_quizzes where id=p_quiz and active;
 if not found or not exists(select 1 from public.lex_visible_article_publications p where p.article_id=q.article_id and p.snapshot->>'updated_at'=q.publication_version) then return jsonb_build_object('error','conflict'); end if;
 select * into a from public.lex_article_quiz_attempts where user_id=p_user and quiz_id=p_quiz;
 if found then return jsonb_build_object('completed',true,'correct',a.correct,'total',a.total,'replayed',true); end if;
 n:=jsonb_array_length(q.questions);
 if jsonb_array_length(p_answers)<>n then return jsonb_build_object('error','invalid'); end if;
 if (select count(*) from public.lex_article_quiz_attempts where user_id=p_user)>=2000 then return jsonb_build_object('error','limit'); end if;
 for i in 0..n-1 loop
  v:=p_answers->i;
  if jsonb_typeof(v) is distinct from 'number' then return jsonb_build_object('error','invalid'); end if;
  selected:=(v#>>'{}')::numeric;
  if selected<>trunc(selected) or selected<0 or selected>=jsonb_array_length(q.questions->i->'options') then return jsonb_build_object('error','invalid'); end if;
  if selected=(q.questions->i->>'answer')::numeric then correct_count:=correct_count+1; end if;
 end loop;
 insert into public.lex_article_quiz_attempts(user_id,quiz_id,correct,total) values(p_user,p_quiz,correct_count,n);
 return jsonb_build_object('completed',true,'correct',correct_count,'total',n,'replayed',false);
end $$;
revoke all on function public.lex_article_quiz_get(uuid,uuid,text),public.lex_article_quiz_submit(uuid,uuid,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.lex_article_quiz_get(uuid,uuid,text),public.lex_article_quiz_submit(uuid,uuid,jsonb) to service_role;
commit;
