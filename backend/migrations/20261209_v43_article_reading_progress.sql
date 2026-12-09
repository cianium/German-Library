-- Explicit private bookmarks; no automated pageview collection or XP.
begin;
create table if not exists public.lex_article_reading (
 user_id uuid not null references auth.users(id) on delete cascade,
 article_id uuid not null references public.articles(id) on delete cascade,
 publication_version text not null check(char_length(publication_version) between 1 and 96),
 position integer not null check(position between 0 and 100),
 completed boolean not null default false,
 updated_at timestamptz not null default now(),
 primary key(user_id,article_id)
);
create index if not exists lex_article_reading_recent_idx on public.lex_article_reading(user_id,updated_at desc);
alter table public.lex_article_reading enable row level security;
revoke all on public.lex_article_reading from public,anon,authenticated,service_role;
grant select,insert,update,delete on public.lex_article_reading to service_role;
grant select on public.article_publications to service_role;

create or replace function public.lex_article_read_get(p_user uuid,p_article uuid,p_version text)
returns jsonb language sql stable security invoker set search_path='' as $$
 select coalesce((select case
   when pub.snapshot->>'updated_at' is distinct from p_version then jsonb_build_object('error','conflict')
   when r.article_id is null or r.publication_version is distinct from p_version then
     jsonb_build_object('saved',false,'stale',r.article_id is not null,'position',0,'completed',false)
   else jsonb_build_object('saved',true,'stale',false,'position',r.position,'completed',r.completed,'updatedAt',r.updated_at)
   end
 from public.article_publications pub left join public.lex_article_reading r
 on r.article_id=pub.article_id and r.user_id=p_user where pub.article_id=p_article),
 jsonb_build_object('error','not-found'));
$$;

create or replace function public.lex_article_read_save(p_user uuid,p_article uuid,p_version text,p_position integer,p_completed boolean)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare current_version text; rec public.lex_article_reading%rowtype;
begin
 if p_user is null or p_article is null or p_version is null or char_length(p_version) not between 1 and 96 or p_position is null or p_position not between 0 and 100 or p_completed is null then
  return jsonb_build_object('error','invalid');
 end if;
 select snapshot->>'updated_at' into current_version from public.article_publications where article_id=p_article;
 if not found then return jsonb_build_object('error','not-found'); end if;
 if current_version is distinct from p_version then return jsonb_build_object('error','conflict'); end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('lex-article-reading:'||p_user::text,0));
 if not exists(select 1 from public.lex_article_reading where user_id=p_user and article_id=p_article)
 and (select count(*) from public.lex_article_reading where user_id=p_user)>=1000 then return jsonb_build_object('error','limit'); end if;
 insert into public.lex_article_reading(user_id,article_id,publication_version,position,completed)
 values(p_user,p_article,p_version,case when p_completed then 100 else p_position end,p_completed)
 on conflict(user_id,article_id) do update set
 publication_version=excluded.publication_version,
 position=excluded.position,
 completed=excluded.completed or (lex_article_reading.publication_version=excluded.publication_version and lex_article_reading.completed),
 updated_at=clock_timestamp()
 returning * into rec;
 return jsonb_build_object('saved',true,'stale',false,'position',rec.position,'completed',rec.completed,'updatedAt',rec.updated_at);
end $$;

create or replace function public.lex_article_read_recent(p_user uuid)
returns jsonb language sql stable security invoker set search_path='' as $$
 select coalesce(jsonb_agg(to_jsonb(q) order by q.updated_at desc,q.article_id),'[]'::jsonb) from (
 select r.article_id,p.snapshot->>'slug' as slug,p.snapshot->>'title' as title,
 case when r.publication_version=p.snapshot->>'updated_at' then r.position else 0 end as position,
 r.completed and r.publication_version=p.snapshot->>'updated_at' as completed,
 r.publication_version is distinct from p.snapshot->>'updated_at' as stale,r.updated_at
 from public.lex_article_reading r join public.article_publications p on p.article_id=r.article_id
 where r.user_id=p_user order by r.updated_at desc,r.article_id limit 40
 ) q;
$$;

create or replace function public.lex_article_read_clear(p_user uuid,p_article uuid)
returns jsonb language plpgsql security invoker set search_path='' as $$
begin
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('lex-article-reading:'||p_user::text,0));
 delete from public.lex_article_reading where user_id=p_user and article_id=p_article;
 return jsonb_build_object('deleted',found);
end $$;
revoke all on function public.lex_article_read_get(uuid,uuid,text),
 public.lex_article_read_save(uuid,uuid,text,integer,boolean),public.lex_article_read_recent(uuid),
 public.lex_article_read_clear(uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.lex_article_read_get(uuid,uuid,text),
 public.lex_article_read_save(uuid,uuid,text,integer,boolean),public.lex_article_read_recent(uuid),
 public.lex_article_read_clear(uuid,uuid) to service_role;
commit;
