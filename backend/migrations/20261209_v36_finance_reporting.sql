-- Optional admin-only cash reporting; no payments, seeded finance records or browser writes.
begin;

create table if not exists private.finance_coverage (
  currency text primary key check (currency in ('IRR','EUR','USD')),
  covered_from date not null,
  covered_through date not null check (covered_through >= covered_from)
);

create table if not exists private.finance_settlement_events (
  currency text not null check (currency in ('IRR','EUR','USD')),
  source text not null check (source ~ '^[a-z0-9_-]{1,32}$'),
  event_key text not null check (event_key ~ '^[a-zA-Z0-9_.:-]{1,150}$'),
  kind text not null check (kind in ('receipt','refund')),
  settled_on date not null,
  amount_minor bigint not null check (amount_minor > 0),
  primary key (currency, source, event_key, kind)
);

alter table private.finance_coverage enable row level security;
alter table private.finance_settlement_events enable row level security;
revoke all on private.finance_coverage,private.finance_settlement_events from public,anon,authenticated,service_role;
create index if not exists finance_settlement_currency_date on private.finance_settlement_events(currency,settled_on);

-- Aggregate in a non-exposed schema. The wrapper does not run elevated.
create or replace function private.finance_summary(p_currency text,p_months integer)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  today date := (now() at time zone 'Asia/Tehran')::date;
  month_start date := date_trunc('month',today::timestamp)::date;
  coverage private.finance_coverage%rowtype;
  chart jsonb;
begin
  if (select auth.uid()) is null or not (select private.is_admin()) then
    raise exception 'Administrator required' using errcode='42501';
  end if;
  if p_currency is null or p_currency not in ('IRR','EUR','USD') or p_months is null or p_months not in (3,6,12) then
    raise exception 'Invalid finance report filters' using errcode='22023';
  end if;

  select * into coverage from private.finance_coverage c where c.currency=p_currency;
  if not found or coverage.covered_from>today then return jsonb_build_object('status','not_connected'); end if;
  with periods as (
    select m::date as first_day,
           (m + interval '1 month')::date-1 as last_day
    from generate_series(month_start-(p_months-1)*interval '1 month',month_start,interval '1 month') m
  ), scope as (
    select first_day,last_day,
           first_day>=coverage.covered_from and last_day<today and last_day<=coverage.covered_through as complete,
           first_day>=coverage.covered_from and first_day<=least(today,coverage.covered_through) as available,
           least(last_day,today,coverage.covered_through) as observed_through
    from periods
  ), totals as (
    select s.first_day,s.complete,s.available,s.observed_through,
           coalesce(sum(e.amount_minor) filter(where e.kind='receipt'),0) as gross,
           coalesce(sum(e.amount_minor) filter(where e.kind='refund'),0) as refunds,
           count(e.kind) filter(where e.kind='receipt') as receipts
    from scope s left join private.finance_settlement_events e
      on s.available and e.currency=p_currency and e.settled_on between s.first_day and s.observed_through
    group by s.first_day,s.complete,s.available,s.observed_through
  )
  select jsonb_agg(jsonb_build_object('month',first_day,'complete',complete,
    'through',case when available then observed_through end,
    'gross',case when available then gross::text end,
    'refunds',case when available then refunds::text end,
    'net',case when available then (gross-refunds)::text end,
    'receipts',case when available then receipts::text end
  ) order by first_day) into chart from totals;

  return jsonb_build_object('status','ready','currency',p_currency,'timezone','Asia/Tehran',
    'coverageFrom',coverage.covered_from,'coverageThrough',least(today,coverage.covered_through),'periods',chart);
end $$;

create or replace function public.lexipfad_finance_summary(p_currency text,p_months integer)
returns jsonb language sql stable security invoker set search_path='' as $$
  select private.finance_summary(p_currency,p_months);
$$;
revoke all on function private.finance_summary(text,integer),public.lexipfad_finance_summary(text,integer) from public,anon,authenticated,service_role;
grant execute on function private.finance_summary(text,integer),public.lexipfad_finance_summary(text,integer) to authenticated;
comment on table private.finance_coverage is 'A trusted reconciler marks the contiguous complete days for each currency. Absent coverage is not zero revenue.';
comment on table private.finance_settlement_events is 'Verified settled events only; amount is minor units (IRR=whole rial, EUR/USD=cents). Contains no customer or payment credential fields.';
commit;
