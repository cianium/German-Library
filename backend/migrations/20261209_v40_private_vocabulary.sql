-- Additive vocabulary/FSRS storage. No existing table or local-browser data is replaced.
-- Server-only API. The service role receives explicit access; browser roles receive none.
begin;
create table if not exists public.lex_vocab_entries (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references auth.users(id) on delete cascade,
 word text not null check(char_length(word) between 1 and 240),
 meaning text not null check(char_length(meaning) between 1 and 500),
 context text not null default '' check(char_length(context)<=480),
 example text not null default '' check(char_length(example)<=480),
 category text not null default '' check(char_length(category)<=80),
 level text not null default '' check(level in ('','A1','A2','B1','B2','C1','C2')),
 article text not null default '' check(article in ('','der','die','das')),
 plural text not null default '' check(char_length(plural)<=120),
 created_at timestamptz not null default now(),
 unique(user_id,id)
);
-- Case is significant in German (Morgen/morgen); normalize whitespace/NFC at the API boundary.
create unique index if not exists lex_vocab_sense_idx on public.lex_vocab_entries(user_id,word,meaning);
create index if not exists lex_vocab_owner_created_idx on public.lex_vocab_entries(user_id,created_at desc,id);
create table if not exists public.lex_vocab_cards (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null,
 entry_id uuid not null,
 direction text not null check(direction in ('de-fa','fa-de')),
 due_at timestamptz not null default now(),
 version integer not null default 0 check(version>=0),
 state jsonb check(state is null or (jsonb_typeof(state)='object' and pg_column_size(state)<8192)),
 foreign key(user_id,entry_id) references public.lex_vocab_entries(user_id,id) on delete cascade,
 unique(user_id,id),
 unique(user_id,entry_id,direction)
);
create index if not exists lex_vocab_cards_due_idx on public.lex_vocab_cards(user_id,due_at,id);
create table if not exists public.lex_vocab_reviews (
 user_id uuid not null,
 request_id uuid not null,
 card_id uuid not null,
 rating smallint not null check(rating between 1 and 4),
 card_version integer not null check(card_version>0),
 reviewed_at timestamptz not null default now(),
 due_at timestamptz not null,
 algorithm text not null check(algorithm='ts-fsrs@5.4.2/FSRS-6'),
 review_log jsonb not null check(jsonb_typeof(review_log)='object' and pg_column_size(review_log)<8192),
 primary key(user_id,request_id),
 foreign key(user_id,card_id) references public.lex_vocab_cards(user_id,id) on delete cascade,
 unique(user_id,card_id,card_version)
);
create index if not exists lex_vocab_review_owner_time_idx on public.lex_vocab_reviews(user_id,reviewed_at desc);
alter table public.lex_vocab_entries enable row level security;
alter table public.lex_vocab_cards enable row level security;
alter table public.lex_vocab_reviews enable row level security;
revoke all on public.lex_vocab_entries,public.lex_vocab_cards,public.lex_vocab_reviews from public,anon,authenticated,service_role;
grant select,insert,delete on public.lex_vocab_entries to service_role;
grant select,insert,update on public.lex_vocab_cards to service_role;
grant select,insert on public.lex_vocab_reviews to service_role;

create or replace function public.lex_vocab_save(p_user uuid,p_word text,p_meaning text,p_context text,p_example text,p_category text,p_level text,p_article text,p_plural text)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare item uuid;
begin
 -- Serialize additions per account, including first insert. Bound storage and write amplification.
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('lex-vocab:'||p_user::text,0));
 select id into item from public.lex_vocab_entries where user_id=p_user and word=p_word and meaning=p_meaning;
 if found then return jsonb_build_object('id',item,'created',false); end if;
 if (select count(*) from public.lex_vocab_entries where user_id=p_user)>=2000 then
   return jsonb_build_object('error','limit');
 end if;
 insert into public.lex_vocab_entries(user_id,word,meaning,context,example,category,level,article,plural)
 values(p_user,p_word,p_meaning,p_context,p_example,p_category,p_level,p_article,p_plural) returning id into item;
 insert into public.lex_vocab_cards(user_id,entry_id,direction) values(p_user,item,'de-fa'),(p_user,item,'fa-de');
 return jsonb_build_object('id',item,'created',true);
end $$;

create or replace function public.lex_vocab_snapshot(p_user uuid,p_search text,p_level text,p_category text,p_offset integer)
returns jsonb language sql stable security invoker set search_path='' as $$
 select jsonb_build_object(
 'entries',coalesce((select jsonb_agg(to_jsonb(e)-'user_id' order by e.created_at desc,e.id) from
 (select * from public.lex_vocab_entries where user_id=p_user
 and (p_search='' or strpos(lower(word),lower(p_search))>0 or strpos(lower(meaning),lower(p_search))>0)
 and (p_level='' or level=p_level) and (p_category='' or category=p_category)
 order by created_at desc,id limit 40 offset greatest(0,least(p_offset,2000))) e),'[]'::jsonb),
 'total',(select count(*) from public.lex_vocab_entries where user_id=p_user),
 'due',(select count(*) from public.lex_vocab_cards where user_id=p_user and due_at<=now()),
 'new',(select count(*) from public.lex_vocab_cards where user_id=p_user and version=0),
 'reviewedToday',(select count(*) from public.lex_vocab_reviews where user_id=p_user and reviewed_at>=date_trunc('day',now() at time zone 'UTC') at time zone 'UTC')
 );
$$;

create or replace function public.lex_vocab_due(p_user uuid)
returns jsonb language sql stable security invoker set search_path='' as $$
 select coalesce(jsonb_agg(to_jsonb(q) order by q.due_at,q.id),'[]'::jsonb) from (
 select c.id,c.version,c.direction,c.due_at,e.word,e.meaning,e.context,e.example,e.article,e.plural,e.level
 from public.lex_vocab_cards c join public.lex_vocab_entries e on e.id=c.entry_id and e.user_id=c.user_id
 where c.user_id=p_user and c.due_at<=now() order by c.due_at,c.id limit 20
 ) q;
$$;

create or replace function public.lex_vocab_review_context(p_user uuid,p_card uuid,p_request uuid,p_rating integer)
returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare prior public.lex_vocab_reviews%rowtype; item public.lex_vocab_cards%rowtype;
begin
 select * into prior from public.lex_vocab_reviews where user_id=p_user and request_id=p_request;
 if found then
  if prior.card_id<>p_card or prior.rating<>p_rating then return jsonb_build_object('error','conflict'); end if;
  return jsonb_build_object('replayed',true,'due',prior.due_at,'version',prior.card_version);
 end if;
 select * into item from public.lex_vocab_cards where user_id=p_user and id=p_card;
 if not found then return jsonb_build_object('error','not-found'); end if;
 return jsonb_build_object('state',item.state,'due',item.due_at,'version',item.version);
end $$;

create or replace function public.lex_vocab_apply_review(p_user uuid,p_card uuid,p_request uuid,p_rating integer,p_version integer,p_state jsonb,p_due timestamptz,p_log jsonb,p_algorithm text)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare item public.lex_vocab_cards%rowtype; prior public.lex_vocab_reviews%rowtype; stamp timestamptz:=clock_timestamp();
begin
 -- Per-user lock keeps request IDs unique across cards as well as serializing duplicate retries.
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('lex-vocab:'||p_user::text,0));
 select * into prior from public.lex_vocab_reviews where user_id=p_user and request_id=p_request;
 if found then
  if prior.card_id<>p_card or prior.rating<>p_rating then return jsonb_build_object('error','conflict'); end if;
  return jsonb_build_object('replayed',true,'due',prior.due_at,'version',prior.card_version);
 end if;
 select * into item from public.lex_vocab_cards where user_id=p_user and id=p_card for update;
 if not found then return jsonb_build_object('error','not-found'); end if;
 if item.version<>p_version or item.due_at>stamp then return jsonb_build_object('error','conflict'); end if;
 if p_rating is null or p_rating not between 1 and 4 or p_due is null or p_due<=stamp
  or p_due>stamp+interval '36501 days' or p_state is null or p_log is null
  or p_algorithm is distinct from 'ts-fsrs@5.4.2/FSRS-6'
  or (p_state->>'due')::timestamptz is distinct from p_due
  or (p_state->>'reps')::integer is distinct from p_version+1
  or (p_log->>'rating')::integer is distinct from p_rating then
   return jsonb_build_object('error','invalid');
 end if;
 update public.lex_vocab_cards set state=p_state,due_at=p_due,version=version+1 where user_id=p_user and id=p_card;
 insert into public.lex_vocab_reviews(user_id,request_id,card_id,rating,card_version,reviewed_at,due_at,algorithm,review_log)
 values(p_user,p_request,p_card,p_rating,p_version+1,stamp,p_due,p_algorithm,p_log);
 return jsonb_build_object('replayed',false,'due',p_due,'version',p_version+1);
end $$;

create or replace function public.lex_vocab_history(p_user uuid)
returns jsonb language sql stable security invoker set search_path='' as $$
 select coalesce(jsonb_agg(to_jsonb(q) order by q.reviewed_at desc,q.request_id),'[]'::jsonb) from (
 select r.request_id,r.rating,r.reviewed_at,r.due_at,c.direction,e.word
 from public.lex_vocab_reviews r join public.lex_vocab_cards c on c.user_id=r.user_id and c.id=r.card_id
 join public.lex_vocab_entries e on e.user_id=c.user_id and e.id=c.entry_id
 where r.user_id=p_user order by r.reviewed_at desc,r.request_id limit 40
 ) q;
$$;

create or replace function public.lex_vocab_delete(p_user uuid,p_entry uuid)
returns jsonb language plpgsql security invoker set search_path='' as $$
begin
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('lex-vocab:'||p_user::text,0));
 delete from public.lex_vocab_entries where user_id=p_user and id=p_entry;
 return jsonb_build_object('deleted',found);
end $$;

revoke all on function public.lex_vocab_save(uuid,text,text,text,text,text,text,text,text),
 public.lex_vocab_snapshot(uuid,text,text,text,integer),public.lex_vocab_due(uuid),
 public.lex_vocab_review_context(uuid,uuid,uuid,integer),public.lex_vocab_apply_review(uuid,uuid,uuid,integer,integer,jsonb,timestamptz,jsonb,text),
 public.lex_vocab_history(uuid),public.lex_vocab_delete(uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.lex_vocab_save(uuid,text,text,text,text,text,text,text,text),
 public.lex_vocab_snapshot(uuid,text,text,text,integer),public.lex_vocab_due(uuid),
 public.lex_vocab_review_context(uuid,uuid,uuid,integer),public.lex_vocab_apply_review(uuid,uuid,uuid,integer,integer,jsonb,timestamptz,jsonb,text),
 public.lex_vocab_history(uuid),public.lex_vocab_delete(uuid,uuid) to service_role;
commit;
