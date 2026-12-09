-- Foundation only: no prices, provider callbacks, plan purchases or seeded grants.
begin;

create table if not exists private.learning_entitlement_grants (
  source text not null check(source ~ '^[a-z0-9_-]{1,32}$'),
  event_key text not null check(event_key ~ '^[a-zA-Z0-9_.:-]{1,150}$'),
  learner_id uuid not null references auth.users(id) on delete cascade,
  feature text not null check(feature in ('extended_catalog','interactive_media','voice_tutor')),
  starts_at timestamptz not null,
  ends_at timestamptz not null check(ends_at>starts_at),
  revoked_at timestamptz,
  primary key(source,event_key,feature)
);
alter table private.learning_entitlement_grants enable row level security;
revoke all on private.learning_entitlement_grants from public,anon,authenticated,service_role;
create index if not exists learning_entitlement_learner_feature_idx
  on private.learning_entitlement_grants(learner_id,feature,ends_at) where revoked_at is null;

-- Resolves own grants only; authenticated cannot choose a learner ID or read the ledger.
create or replace function private.current_learning_entitlements()
returns jsonb language sql stable security definer set search_path='' as $$
  with learner as (select id from auth.users where id=(select auth.uid())),
  active as (
    select g.feature,max(g.ends_at) as ends_at
    from private.learning_entitlement_grants g join learner l on l.id=g.learner_id
    where g.revoked_at is null and g.starts_at<=now() and g.ends_at>now()
    group by g.feature
  )
  select jsonb_build_object(
    'signedIn',exists(select 1 from learner),
    'personalReview',exists(select 1 from learner),
    'premium',coalesce((select jsonb_object_agg(feature,ends_at) from active),'{}'::jsonb)
  );
$$;

create or replace function public.lexipfad_my_entitlements()
returns jsonb language sql stable security invoker set search_path='' as $$
  select private.current_learning_entitlements();
$$;
revoke all on function private.current_learning_entitlements(),public.lexipfad_my_entitlements() from public,anon,authenticated,service_role;
grant execute on function private.current_learning_entitlements(),public.lexipfad_my_entitlements() to authenticated;
comment on table private.learning_entitlement_grants is 'Trusted source-neutral grants, bounded by validity dates. No payment or provider information beyond an opaque stable event key.';
comment on function public.lexipfad_my_entitlements() is 'Own account access summary. Client presentation only until protected server/resource gates independently enforce feature access.';
commit;
