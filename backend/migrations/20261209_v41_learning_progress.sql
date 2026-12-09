-- Progress derives from actual FSRS review events. No client-supplied XP, scores or streaks.
begin;
create table if not exists public.lex_learning_preferences(
 user_id uuid primary key references auth.users(id) on delete cascade,
 daily_goal integer not null default 5 check(daily_goal in (3,5,10,20))
);
alter table public.lex_learning_preferences enable row level security;
revoke all on public.lex_learning_preferences from public,anon,authenticated,service_role;
grant select,insert,update on public.lex_learning_preferences to service_role;
create or replace function public.lex_learning_goal(p_user uuid,p_goal integer)
returns jsonb language plpgsql security invoker set search_path='' as $$
begin
 if p_goal is null or p_goal not in (3,5,10,20) then return jsonb_build_object('error','invalid'); end if;
 insert into public.lex_learning_preferences(user_id,daily_goal) values(p_user,p_goal)
 on conflict(user_id) do update set daily_goal=excluded.daily_goal;
 return jsonb_build_object('goal',p_goal);
end $$;

create or replace function public.lex_learning_progress(p_user uuid)
returns jsonb language sql stable security invoker set search_path='' as $$
 with params as (
  select (now() at time zone 'UTC')::date as today,coalesce((select daily_goal from public.lex_learning_preferences where user_id=p_user),5) as goal
 ), daily as (
  -- A word/meaning counts once on each day regardless of direction, grade, or number of repetitions.
  select (r.reviewed_at at time zone 'UTC')::date as day,count(distinct c.entry_id)::integer as words
  from public.lex_vocab_reviews r join public.lex_vocab_cards c on c.user_id=r.user_id and c.id=r.card_id
  where r.user_id=p_user and (r.reviewed_at at time zone 'UTC')::date<=(select today from params) group by 1
 ), totals as (
  select coalesce(sum(least(words,20)*5),0)::bigint as xp,count(*)::integer as active_days from daily
 ), numbered as (
  select day,(select today from params)-day as age,(row_number() over(order by day desc)-1)::integer as index
  from daily
 ), streak as (
  select count(*)::integer as days from numbered
  where age-index=(select min(age) from numbered)
  and (select min(age) from numbered)<=1
 ), week as (
  select count(*)::integer as active_days,coalesce(sum(words),0)::integer as words
  from daily,params where day>=today-6
 ), recent as (
  select coalesce(jsonb_agg(jsonb_build_object('day',g.day::date,'words',coalesce(d.words,0)) order by g.day),'[]'::jsonb) as days
  from params cross join lateral generate_series(params.today-27,params.today,interval '1 day') g(day)
  left join daily d on d.day=g.day::date
 )
 select jsonb_build_object(
  'goal',params.goal,'today',coalesce((select words from daily where day=params.today),0),
  'xp',totals.xp,'level',1+floor(totals.xp/100.0)::integer,'activeDays',totals.active_days,
  'streak',streak.days,'weekDays',week.active_days,'weekWords',week.words,'calendar',recent.days,
  'achievements',to_jsonb(array_remove(array[
    case when totals.active_days>=1 then 'first-review' end,
    case when totals.active_days>=7 then 'seven-days' end,
    case when totals.xp>=100 then 'hundred-xp' end
  ],null))
 ) from params,totals,streak,week,recent;
$$;
revoke all on function public.lex_learning_goal(uuid,integer),public.lex_learning_progress(uuid) from public,anon,authenticated,service_role;
grant execute on function public.lex_learning_goal(uuid,integer),public.lex_learning_progress(uuid) to service_role;
commit;
