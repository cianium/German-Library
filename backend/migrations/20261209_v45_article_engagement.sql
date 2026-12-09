-- Explicit reader signals; no IP/device fingerprint, no private bookmark mining.
begin;
create table if not exists public.lex_article_signals(
 article_id uuid not null references public.articles(id) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade,
 kind text not null check(kind in ('helpful','read')),
 created_at timestamptz not null default now(),
 primary key(article_id,user_id,kind)
);
create index if not exists lex_article_signals_user_idx on public.lex_article_signals(user_id,article_id);
create table if not exists public.lex_article_signal_totals(
 article_id uuid primary key references public.articles(id) on delete cascade,
 helpful_count bigint not null default 0 check(helpful_count>=0),
 read_count bigint not null default 0 check(read_count>=0)
);
alter table public.lex_article_signals enable row level security;
alter table public.lex_article_signal_totals enable row level security;
revoke all on public.lex_article_signals,public.lex_article_signal_totals from public,anon,authenticated,service_role;
grant select,insert,delete on public.lex_article_signals to service_role;
grant select on public.lex_article_signal_totals to anon,authenticated,service_role;
grant select(id,role) on public.profiles to service_role;
grant select(id,author_id) on public.articles to service_role;
drop policy if exists "public totals for published articles" on public.lex_article_signal_totals;
create policy "public totals for published articles" on public.lex_article_signal_totals for select to anon,authenticated
 using(exists(select 1 from public.article_publications p where p.article_id=lex_article_signal_totals.article_id));

-- Trigger is internal and bounded to the inserted/deleted signal; never accepts a caller identity.
create or replace function private.sync_lex_article_signal_total()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 if tg_op='INSERT' then
  insert into public.lex_article_signal_totals(article_id,helpful_count,read_count)
   values(new.article_id,(new.kind='helpful')::integer,(new.kind='read')::integer)
  on conflict(article_id) do update set
   helpful_count=lex_article_signal_totals.helpful_count+excluded.helpful_count,
   read_count=lex_article_signal_totals.read_count+excluded.read_count;
  return new;
 end if;
 update public.lex_article_signal_totals set
   helpful_count=greatest(0,helpful_count-(old.kind='helpful')::integer),
   read_count=greatest(0,read_count-(old.kind='read')::integer)
 where article_id=old.article_id;
 return old;
end $$;
revoke all on function private.sync_lex_article_signal_total() from public,anon,authenticated,service_role;
drop trigger if exists lex_article_signal_counter on public.lex_article_signals;
create trigger lex_article_signal_counter after insert or delete on public.lex_article_signals
 for each row execute function private.sync_lex_article_signal_total();

create or replace view public.lex_popular_articles with (security_invoker=true,security_barrier=true) as
 select p.article_id as id,p.snapshot->>'slug' as slug,p.snapshot->>'title' as title,p.snapshot->>'excerpt' as excerpt,
 p.snapshot->>'locale' as locale,p.snapshot->'levels' as levels,p.snapshot->>'published_at' as published_at,
 s.helpful_count
 from public.article_publications p join public.lex_article_signal_totals s on s.article_id=p.article_id
 where s.helpful_count>0;
revoke all on public.lex_popular_articles from public,anon,authenticated,service_role;
grant select on public.lex_popular_articles to anon,authenticated,service_role;

create or replace function public.lex_article_signal_get(p_user uuid,p_article uuid)
returns jsonb language sql stable security invoker set search_path='' as $$
 select coalesce((select jsonb_build_object(
 'helpful',exists(select 1 from public.lex_article_signals s where s.article_id=p_article and s.user_id=p_user and s.kind='helpful'),
 'read',exists(select 1 from public.lex_article_signals s where s.article_id=p_article and s.user_id=p_user and s.kind='read'),
 'helpfulCount',coalesce(t.helpful_count,0),'readCount',coalesce(t.read_count,0))
 from public.article_publications p left join public.lex_article_signal_totals t on t.article_id=p.article_id where p.article_id=p_article),
 jsonb_build_object('error','not-found'));
$$;

create or replace function public.lex_article_signal_set(p_user uuid,p_article uuid,p_kind text,p_value boolean)
returns jsonb language plpgsql security invoker set search_path='' as $$
begin
 if p_user is null or p_article is null or p_kind is null or p_kind not in ('helpful','read') or p_value is null
 then return jsonb_build_object('error','invalid'); end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('lex-article-signals:'||p_user::text,0));
 if not p_value then
  delete from public.lex_article_signals where user_id=p_user and article_id=p_article and kind=p_kind;
  return public.lex_article_signal_get(p_user,p_article);
 end if;
 if not exists(select 1 from public.article_publications where article_id=p_article) then return jsonb_build_object('error','not-found'); end if;
 if exists(select 1 from public.articles where id=p_article and author_id=p_user) then return jsonb_build_object('error','forbidden'); end if;
 if not exists(select 1 from public.lex_article_signals where user_id=p_user and article_id=p_article and kind=p_kind)
 and (select count(*) from public.lex_article_signals where user_id=p_user)>=2000 then return jsonb_build_object('error','limit'); end if;
 insert into public.lex_article_signals(article_id,user_id,kind) values(p_article,p_user,p_kind) on conflict do nothing;
 return public.lex_article_signal_get(p_user,p_article);
end $$;

create or replace function public.lex_writer_article_stats(p_user uuid)
returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare actor_role text;
begin
 select role into actor_role from public.profiles where id=p_user;
 if actor_role is null or actor_role not in ('author','editor','admin') then return jsonb_build_object('error','forbidden'); end if;
 return jsonb_build_object('articles',coalesce((select jsonb_agg(to_jsonb(x) order by x.helpful_count desc,x.read_count desc,x.slug) from(
  select p.article_id,p.snapshot->>'slug' as slug,p.snapshot->>'title' as title,
   coalesce(t.helpful_count,0) as helpful_count,coalesce(t.read_count,0) as read_count
  from public.article_publications p join public.articles a on a.id=p.article_id
  left join public.lex_article_signal_totals t on t.article_id=p.article_id
  where actor_role in ('editor','admin') or a.author_id=p_user
  order by coalesce(t.helpful_count,0) desc,coalesce(t.read_count,0) desc,p.snapshot->>'slug' limit 100
 ) x),'[]'::jsonb));
end $$;
revoke all on function public.lex_article_signal_get(uuid,uuid),public.lex_article_signal_set(uuid,uuid,text,boolean),
 public.lex_writer_article_stats(uuid) from public,anon,authenticated,service_role;
grant execute on function public.lex_article_signal_get(uuid,uuid),public.lex_article_signal_set(uuid,uuid,text,boolean),
 public.lex_writer_article_stats(uuid) to service_role;
commit;
