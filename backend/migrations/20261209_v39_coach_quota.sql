-- UTC-day unit limits for the optional, authenticated education coach.
-- A quota record contains only its bucket, count, and (for per-user limits) user ID.
begin;

create table if not exists private.coach_daily_user_quota (
  quota_day date not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  used_units integer not null check(used_units between 1 and 8),
  primary key(quota_day,user_id)
);
create index if not exists coach_daily_user_quota_user_idx on private.coach_daily_user_quota(user_id);
create table if not exists private.coach_daily_global_quota (
  quota_day date primary key,
  used_units integer not null check(used_units between 1 and 120)
);
alter table private.coach_daily_user_quota enable row level security;
alter table private.coach_daily_global_quota enable row level security;
revoke all on private.coach_daily_user_quota,private.coach_daily_global_quota
  from public,anon,authenticated,service_role;

create or replace function public.lexipfad_consume_coach_quota(user_id uuid,units integer)
returns boolean language plpgsql security definer set search_path='' as $$
declare
  bucket date := (pg_catalog.statement_timestamp() at time zone 'UTC')::date;
  prior_global integer; prior_user integer;
begin
  if $1 is null or $2 is null or $2 not in (1,2) then return false; end if;
  -- Keep the account valid for the duration of this transaction without exposing
  -- the user table. Key-share locks on the same user are mutually compatible.
  perform 1 from auth.users as u where u.id=$1 for key share;
  if not found then return false; end if;

  -- Fixed app namespace + UTC day. Always lock the bucket before counters even
  -- if its rows don't exist yet. Different days never share a bucket lock.
  perform pg_catalog.pg_advisory_xact_lock(1280856912,bucket-date '2000-01-01');
  select q.used_units into prior_global from private.coach_daily_global_quota q where q.quota_day=bucket;
  if coalesce(prior_global,0)+$2>120 then return false; end if;
  select q.used_units into prior_user from private.coach_daily_user_quota q where q.quota_day=bucket and q.user_id=$1;
  if coalesce(prior_user,0)+$2>8 then return false; end if;

  insert into private.coach_daily_global_quota(quota_day,used_units)
    values(bucket,$2) on conflict on constraint coach_daily_global_quota_pkey
    do update set used_units=private.coach_daily_global_quota.used_units+excluded.used_units;
  insert into private.coach_daily_user_quota(quota_day,user_id,used_units)
    values(bucket,$1,$2) on conflict on constraint coach_daily_user_quota_pkey
    do update set used_units=private.coach_daily_user_quota.used_units+excluded.used_units;

  -- Keep a week of counters. Opportunistic deletes are capped per call and
  -- skip rows that are being cleaned by another session.
  with expired as (
    select q.quota_day,q.user_id from private.coach_daily_user_quota q
    where q.quota_day<bucket-7 order by q.quota_day,q.user_id limit 128 for update skip locked
  )
  delete from private.coach_daily_user_quota q using expired e
    where q.quota_day=e.quota_day and q.user_id=e.user_id;
  with expired as (
    select q.quota_day from private.coach_daily_global_quota q
    where q.quota_day<bucket-7 order by q.quota_day limit 32 for update skip locked
  )
  delete from private.coach_daily_global_quota q using expired e where q.quota_day=e.quota_day;
  return true;
end $$;

revoke all on function public.lexipfad_consume_coach_quota(uuid,integer) from public,anon,authenticated,service_role;
grant execute on function public.lexipfad_consume_coach_quota(uuid,integer) to service_role;
comment on function public.lexipfad_consume_coach_quota(uuid,integer) is
  'Server-only atomic quota, UTC daily: 8 units per account and 120 units globally.';

commit;
