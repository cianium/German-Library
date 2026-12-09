-- First-publication scheduling using a reviewed snapshot and time-gated visibility.
begin;
alter table public.articles add column if not exists scheduled_publish_at timestamptz;
alter table public.article_publications add column if not exists release_at timestamptz;
create or replace function private.guard_article_schedule()
returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if tg_op='INSERT' then
  if new.scheduled_publish_at is not null then raise insufficient_privilege using message='Schedule an existing reviewed draft'; end if;
  return new;
 end if;
 if new.scheduled_publish_at is not distinct from old.scheduled_publish_at then
  if old.scheduled_publish_at>clock_timestamp() and new.status='published' and old.status<>'published'
   then raise check_violation using message='Cancel pending approval before approving a replacement'; end if;
  return new;
 end if;
 if not coalesce(private.can_review_articles(),false) then raise insufficient_privilege using message='Editorial approval required'; end if;
 if new.scheduled_publish_at is null then
  if old.scheduled_publish_at is null or old.scheduled_publish_at<=clock_timestamp()
   or new.status<>'needs_changes' or new.published_snapshot is not null or new.published_at is not null
   then raise check_violation using message='Only pending first publication can be cancelled'; end if;
 else
  if old.published_snapshot is not null or old.published_at is not null or old.status<>'in_review' or new.status<>'published'
   or new.scheduled_publish_at<clock_timestamp()+interval '30 seconds'
   or new.scheduled_publish_at>clock_timestamp()+interval '365 days'
   then raise check_violation using message='Only reviewed first publication can be scheduled'; end if;
  new.published_at:=new.scheduled_publish_at;
 end if;
 return new;
end $$;
revoke all on function private.guard_article_schedule() from public,anon,authenticated,service_role;
drop trigger if exists articles_approval_schedule_guard on public.articles;
create trigger articles_approval_schedule_guard before insert or update on public.articles
 for each row execute function private.guard_article_schedule();
drop policy if exists "public reads article publications" on public.article_publications;
create policy "public reads article publications" on public.article_publications for select to anon,authenticated
 using(release_at is null or release_at<=statement_timestamp());
drop policy if exists "public reads article redirects" on public.article_public_redirects;
create policy "public reads article redirects" on public.article_public_redirects for select to anon,authenticated
 using(exists(select 1 from public.article_publications p where p.article_id=article_public_redirects.article_id));

-- Service-role RPCs must enforce the same visibility boundary independently of RLS.
create or replace view public.lex_visible_article_publications with(security_invoker=true,security_barrier=true) as
 select article_id,snapshot,synced_at from public.article_publications where release_at is null or release_at<=statement_timestamp();
revoke all on public.lex_visible_article_publications from public,anon,authenticated,service_role;
grant select on public.lex_visible_article_publications to service_role;
create or replace function public.lex_schedule_article(p_article uuid,p_revision integer,p_at timestamptz)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare row_data public.articles%rowtype;
begin
 if (select auth.uid()) is null or not coalesce(private.can_review_articles(),false) then raise insufficient_privilege using message='Editorial approval required'; end if;
 if p_at is null or p_at<clock_timestamp()+interval '60 seconds' or p_at>clock_timestamp()+interval '365 days' then return jsonb_build_object('error','invalid-time'); end if;
 select * into row_data from public.articles where id=p_article for update;
 if not found or row_data.revision is distinct from p_revision or row_data.status<>'in_review'
 or row_data.published_snapshot is not null or row_data.published_at is not null then return jsonb_build_object('error','conflict'); end if;
 if char_length(btrim(row_data.title))<8 or char_length(btrim(row_data.excerpt))=0 or char_length(btrim(row_data.meta_description))=0 or char_length(btrim(row_data.body_html))<20 then
  return jsonb_build_object('error','incomplete'); end if;
 update public.articles set scheduled_publish_at=p_at,status='published' where id=p_article returning * into row_data;
 return jsonb_build_object('ok',true,'revision',row_data.revision,'releaseAt',row_data.scheduled_publish_at);
end $$;
create or replace function public.lex_cancel_article_schedule(p_article uuid,p_revision integer)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare row_data public.articles%rowtype;
begin
 if (select auth.uid()) is null or not coalesce(private.can_review_articles(),false) then raise insufficient_privilege using message='Editorial approval required'; end if;
 select * into row_data from public.articles where id=p_article for update;
 if not found or row_data.revision is distinct from p_revision or row_data.scheduled_publish_at is null
 or row_data.scheduled_publish_at<=clock_timestamp() then return jsonb_build_object('error','conflict'); end if;
 update public.articles set scheduled_publish_at=null,published_at=null,published_snapshot=null,status='needs_changes'
 where id=p_article returning * into row_data;
 return jsonb_build_object('ok',true,'revision',row_data.revision);
end $$;
revoke all on function public.lex_schedule_article(uuid,integer,timestamptz),public.lex_cancel_article_schedule(uuid,integer) from public,anon,authenticated,service_role;
grant execute on function public.lex_schedule_article(uuid,integer,timestamptz),public.lex_cancel_article_schedule(uuid,integer) to authenticated;
create or replace function private.sync_article_publication()
returns trigger
language plpgsql
security definer
set search_path=''
as $$
declare
  public_slug text;
begin
  if new.published_snapshot is not null and new.status<>'archived' then
    public_slug := new.published_snapshot->>'slug';
    if public_slug is null or public_slug !~ '^[a-z0-9]+(?:-[a-z0-9]+)*$' then
      raise exception 'Published article snapshot has an invalid slug';
    end if;

    insert into public.article_publications(article_id,snapshot,synced_at,release_at)
    values(new.id,new.published_snapshot,now(),new.scheduled_publish_at)
    on conflict(article_id) do update
      set snapshot=excluded.snapshot,synced_at=excluded.synced_at,release_at=excluded.release_at;

    delete from public.article_public_redirects where article_id=new.id;
    insert into public.article_public_redirects(old_slug,article_id,slug,synced_at)
    select h.old_slug,new.id,public_slug,now()
    from public.article_slug_history h
    where h.article_id=new.id and h.old_slug<>public_slug
    on conflict(old_slug) do update
      set article_id=excluded.article_id,
          slug=excluded.slug,
          synced_at=excluded.synced_at;
  else
    delete from public.article_publications where article_id=new.id;
  end if;
  return new;
end
$$;

revoke all on function private.sync_article_publication()
  from public,anon,authenticated;

drop trigger if exists articles_sync_publication on public.articles;
create trigger articles_sync_publication
after insert or update of published_snapshot,status,scheduled_publish_at on public.articles
for each row execute function private.sync_article_publication();

create or replace view public.published_articles
with (security_barrier=true,security_invoker=true)
as
select article_id as id,
  snapshot->>'slug' as slug,
  snapshot->>'title' as title,
  snapshot->>'excerpt' as excerpt,
  snapshot->>'body_html' as body_html,
  snapshot->>'category' as category,
  snapshot->'tags' as tags,
  snapshot->>'locale' as locale,
  snapshot->'levels' as levels,
  snapshot->'skills' as skills,
  snapshot->'related_resource_ids' as related_resource_ids,
  snapshot->>'author_name' as author_name,
  snapshot->>'seo_title' as seo_title,
  snapshot->>'focus_query' as focus_query,
  snapshot->>'meta_description' as meta_description,
  snapshot->>'canonical_url' as canonical_url,
  snapshot->>'og_image_url' as og_image_url,
  snapshot->>'cover_url' as cover_url,
  snapshot->>'mobile_cover_url' as mobile_cover_url,
  snapshot->>'cover_alt' as cover_alt,
  coalesce((snapshot->>'featured')::boolean,false) as featured,
  snapshot->>'published_at' as published_at,
  snapshot->>'updated_at' as updated_at
from public.article_publications where release_at is null or release_at<=statement_timestamp();

create or replace view public.article_redirects
with (security_barrier=true,security_invoker=true)
as
select r.old_slug,r.slug from public.article_public_redirects r join public.article_publications p on p.article_id=r.article_id where p.release_at is null or p.release_at<=statement_timestamp();

revoke all on public.published_articles,public.article_redirects
  from public,anon,authenticated;
grant select on public.published_articles,public.article_redirects
  to anon,authenticated;

create or replace view public.lex_popular_articles with (security_invoker=true,security_barrier=true) as
 select p.article_id as id,p.snapshot->>'slug' as slug,p.snapshot->>'title' as title,p.snapshot->>'excerpt' as excerpt,
 p.snapshot->>'locale' as locale,p.snapshot->'levels' as levels,p.snapshot->>'published_at' as published_at,
 s.helpful_count
 from public.article_publications p join public.lex_article_signal_totals s on s.article_id=p.article_id
 where s.helpful_count>0 and (p.release_at is null or p.release_at<=statement_timestamp());
revoke all on public.lex_popular_articles from public,anon,authenticated,service_role;
grant select on public.lex_popular_articles to anon,authenticated,service_role;

create or replace function public.lex_article_read_get(p_user uuid,p_article uuid,p_version text)
returns jsonb language sql stable security invoker set search_path='' as $$
 select coalesce((select case
   when pub.snapshot->>'updated_at' is distinct from p_version then jsonb_build_object('error','conflict')
   when r.article_id is null or r.publication_version is distinct from p_version then
     jsonb_build_object('saved',false,'stale',r.article_id is not null,'position',0,'completed',false)
   else jsonb_build_object('saved',true,'stale',false,'position',r.position,'completed',r.completed,'updatedAt',r.updated_at)
   end
 from public.lex_visible_article_publications pub left join public.lex_article_reading r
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
 select snapshot->>'updated_at' into current_version from public.lex_visible_article_publications where article_id=p_article;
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
 from public.lex_article_reading r join public.lex_visible_article_publications p on p.article_id=r.article_id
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
create or replace function public.lex_article_signal_get(p_user uuid,p_article uuid)
returns jsonb language sql stable security invoker set search_path='' as $$
 select coalesce((select jsonb_build_object(
 'helpful',exists(select 1 from public.lex_article_signals s where s.article_id=p_article and s.user_id=p_user and s.kind='helpful'),
 'read',exists(select 1 from public.lex_article_signals s where s.article_id=p_article and s.user_id=p_user and s.kind='read'),
 'helpfulCount',coalesce(t.helpful_count,0),'readCount',coalesce(t.read_count,0))
 from public.lex_visible_article_publications p left join public.lex_article_signal_totals t on t.article_id=p.article_id where p.article_id=p_article),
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
 if not exists(select 1 from public.lex_visible_article_publications where article_id=p_article) then return jsonb_build_object('error','not-found'); end if;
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
  from public.lex_visible_article_publications p join public.articles a on a.id=p.article_id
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
