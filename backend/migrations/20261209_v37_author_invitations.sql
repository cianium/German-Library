-- In-app invitation for an existing account. No reusable code, email or secret is stored.
begin;

create table if not exists public.author_invitations(
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now()+interval '7 days'),
  status text not null default 'pending' check(status in ('pending','accepted','revoked','expired')),
  decided_at timestamptz,
  check(expires_at > created_at),
  check((status='pending') = (decided_at is null))
);
create unique index if not exists author_invitations_one_pending_per_user
  on public.author_invitations(user_id) where status='pending';
create index if not exists author_invitations_user_history
  on public.author_invitations(user_id,created_at desc);
alter table public.author_invitations enable row level security;
revoke all on public.author_invitations from public,anon,authenticated;
grant select on public.author_invitations to authenticated;
drop policy if exists "recipient and admins read author invitations" on public.author_invitations;
create policy "recipient and admins read author invitations" on public.author_invitations for select to authenticated
  using(user_id=(select auth.uid()) or (select private.can_manage_roles()));

-- Only the guarded workflow may modify role and review history. Profile owners
-- retain column-scoped display-name updates and their existing RLS.
revoke update(role) on public.profiles from authenticated;
revoke update(status,reviewed_at,reviewed_by,review_note) on public.author_requests from authenticated;
revoke insert(actor_id,subject_id,old_role,new_role) on public.role_audit_events from authenticated;
create or replace function private.guard_profile_role_update()
returns trigger language plpgsql security invoker set search_path='' as $$
begin
  if new.role is distinct from old.role and current_user in ('authenticated','anon') then
    raise exception 'Author workflow required for role changes';
  end if;
  return new;
end $$;

-- Keep old clients' column-limited INSERT working, but serialize it with role
-- changes too, so no pending application can appear after becoming an author.
create or replace function private.guard_author_application_insert()
returns trigger language plpgsql security definer set search_path='' as $$
declare applicant_role text;
begin
  select role into applicant_role from public.profiles where id=new.user_id for update;
  if applicant_role is distinct from 'learner' then
    raise insufficient_privilege using message='Learner account required';
  end if;
  return new;
end $$;
revoke all on function private.guard_author_application_insert() from public,anon,authenticated;
drop trigger if exists author_application_learner_guard on public.author_requests;
create trigger author_application_learner_guard before insert on public.author_requests
  for each row execute function private.guard_author_application_insert();

create or replace function private.submit_author_application(desired_name text, request_message text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid := (select auth.uid()); old_role text; created_id uuid;
begin
  if actor is null then raise insufficient_privilege using message='Sign in required'; end if;
  if desired_name is null or char_length(btrim(desired_name)) not between 2 and 80
    or request_message is null or char_length(btrim(request_message)) not between 30 and 1600
  then raise invalid_parameter_value using message='Invalid author application'; end if;
  select role into old_role from public.profiles where id=actor for update;
  if old_role is distinct from 'learner' then raise insufficient_privilege using message='Learner account required'; end if;
  insert into public.author_requests(user_id,message)
    values(actor,btrim(request_message)) returning id into created_id;
  update public.profiles set display_name=btrim(desired_name) where id=actor;
  return jsonb_build_object('ok',true,'id',created_id,'status','pending');
end $$;

create or replace function private.admin_set_author_v37(target_user_id uuid, make_author boolean)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid := (select auth.uid()); old_value text; next_value text;
begin
  if actor is null or not private.can_manage_roles() then raise insufficient_privilege using message='Admin authorization required'; end if;
  if actor=target_user_id or make_author is null then raise invalid_parameter_value using message='Invalid author assignment'; end if;
  select role into old_value from public.profiles where id=target_user_id for update;
  if old_value is null then raise exception 'User profile not found'; end if;
  if old_value not in ('author','learner') then raise exception 'This operation only assigns or revokes Author'; end if;
  next_value := case when make_author then 'author' else 'learner' end;
  if old_value is distinct from next_value then
    update public.profiles set role=next_value where id=target_user_id;
    insert into public.role_audit_events(actor_id,subject_id,old_role,new_role) values(actor,target_user_id,old_value,next_value);
    update public.author_invitations set status='revoked',decided_at=now() where user_id=target_user_id and status='pending';
    if make_author then
      update public.author_requests set status='approved',reviewed_at=now(),reviewed_by=actor,review_note=''
        where user_id=target_user_id and status='pending';
    end if;
  end if;
  return jsonb_build_object('ok',true,'role',next_value,'message',case when make_author then 'نقش نویسنده اعطا شد.' else 'نقش نویسنده لغو شد.' end);
end $$;

create or replace function private.admin_review_author_request_v37(request_id uuid, approve boolean, response text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid := (select auth.uid()); subject uuid; old_role text; old_status text; next_status text;
begin
  if actor is null or not private.can_manage_roles() then raise insufficient_privilege using message='Admin authorization required'; end if;
  if approve is null then raise invalid_parameter_value using message='Invalid author application decision'; end if;
  select user_id into subject from public.author_requests where id=request_id;
  if subject is null or subject=actor then raise exception 'Author request not found'; end if;
  select role into old_role from public.profiles where id=subject for update;
  select status into old_status from public.author_requests where id=request_id and user_id=subject for update;
  if old_status is distinct from 'pending' then raise exception 'Author request is no longer pending'; end if;
  if approve then
    if old_role is distinct from 'learner' then raise exception 'Applicant is no longer eligible for Author role'; end if;
    update public.profiles set role='author' where id=subject;
    insert into public.role_audit_events(actor_id,subject_id,old_role,new_role) values(actor,subject,old_role,'author');
    update public.author_invitations set status='revoked',decided_at=now() where user_id=subject and status='pending';
  end if;
  next_status:=case when approve then 'approved' else 'rejected' end;
  update public.author_requests set status=next_status,reviewed_at=now(),reviewed_by=actor,review_note=left(coalesce(response,''),1000)
    where id=request_id;
  return jsonb_build_object('ok',true,'status',next_status,'message',case when approve then 'درخواست و نقش نویسنده تأیید شد.' else 'درخواست رد شد.' end);
end $$;

create or replace function private.admin_create_author_invitation(target_user_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid := (select auth.uid()); old_role text; invitation public.author_invitations%rowtype;
begin
  if actor is null or not private.can_manage_roles() then raise insufficient_privilege using message='Admin authorization required'; end if;
  if actor=target_user_id then raise invalid_parameter_value using message='Invalid invitation target'; end if;
  select role into old_role from public.profiles where id=target_user_id for update;
  if old_role is distinct from 'learner' then raise exception 'Invitation requires an existing learner'; end if;
  update public.author_invitations set status='expired',decided_at=now()
    where user_id=target_user_id and status='pending' and expires_at<=now();
  select * into invitation from public.author_invitations where user_id=target_user_id and status='pending';
  if not found then
    insert into public.author_invitations(user_id,created_by) values(target_user_id,actor) returning * into invitation;
  end if;
  return jsonb_build_object('ok',true,'id',invitation.id,'status','pending','expires_at',invitation.expires_at);
end $$;

create or replace function private.admin_revoke_author_invitation(invitation_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid := (select auth.uid()); subject uuid;
begin
  if actor is null or not private.can_manage_roles() then raise insufficient_privilege using message='Admin authorization required'; end if;
  select user_id into subject from public.author_invitations where id=invitation_id;
  if subject is null then raise exception 'Invitation is not pending'; end if;
  perform 1 from public.profiles where id=subject for update;
  update public.author_invitations set status='revoked',decided_at=now()
    where id=invitation_id and status='pending' and expires_at>now();
  if not found then raise exception 'Invitation is not pending'; end if;
  return jsonb_build_object('ok',true,'status','revoked');
end $$;

create or replace function private.accept_author_invitation(invitation_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid := (select auth.uid()); old_role text; invitation public.author_invitations%rowtype;
begin
  if actor is null then raise insufficient_privilege using message='Sign in required'; end if;
  select role into old_role from public.profiles where id=actor for update;
  if old_role is distinct from 'learner' then raise insufficient_privilege using message='Learner account required'; end if;
  select * into invitation from public.author_invitations where id=invitation_id and user_id=actor for update;
  if not found or invitation.status<>'pending' or invitation.expires_at<=now()
    or invitation.created_by is null or not exists(select 1 from public.profiles where id=invitation.created_by and role='admin')
  then raise exception 'Invitation is not available'; end if;
  update public.author_invitations set status='accepted',decided_at=now() where id=invitation.id;
  update public.profiles set role='author' where id=actor;
  insert into public.role_audit_events(actor_id,subject_id,old_role,new_role) values(actor,actor,'learner','author');
  update public.author_requests set status='approved',reviewed_at=now(),reviewed_by=invitation.created_by,review_note=''
    where user_id=actor and status='pending';
  return jsonb_build_object('ok',true,'status','accepted','role','author');
end $$;

-- Only these invoker entrypoints reside in the exposed public schema.
create or replace function public.submit_author_application(display_name text,application_message text)
returns jsonb language sql security invoker set search_path='' as $$select private.submit_author_application($1,$2)$$;
create or replace function public.admin_set_author(target_user_id uuid,make_author boolean)
returns jsonb language sql security invoker set search_path='' as $$select private.admin_set_author_v37($1,$2)$$;
create or replace function public.admin_review_author_request(request_id uuid,approve boolean,response text default '')
returns jsonb language sql security invoker set search_path='' as $$select private.admin_review_author_request_v37($1,$2,$3)$$;
create or replace function public.admin_create_author_invitation(target_user_id uuid)
returns jsonb language sql security invoker set search_path='' as $$select private.admin_create_author_invitation($1)$$;
create or replace function public.admin_revoke_author_invitation(invitation_id uuid)
returns jsonb language sql security invoker set search_path='' as $$select private.admin_revoke_author_invitation($1)$$;
create or replace function public.accept_author_invitation(invitation_id uuid)
returns jsonb language sql security invoker set search_path='' as $$select private.accept_author_invitation($1)$$;

revoke all on function private.submit_author_application(text,text),private.admin_set_author_v37(uuid,boolean),
  private.admin_review_author_request_v37(uuid,boolean,text),private.admin_create_author_invitation(uuid),
  private.admin_revoke_author_invitation(uuid),private.accept_author_invitation(uuid) from public,anon,authenticated;
grant execute on function private.submit_author_application(text,text),private.admin_set_author_v37(uuid,boolean),
  private.admin_review_author_request_v37(uuid,boolean,text),private.admin_create_author_invitation(uuid),
  private.admin_revoke_author_invitation(uuid),private.accept_author_invitation(uuid) to authenticated;
revoke all on function public.submit_author_application(text,text),public.admin_set_author(uuid,boolean),
  public.admin_review_author_request(uuid,boolean,text),public.admin_create_author_invitation(uuid),
  public.admin_revoke_author_invitation(uuid),public.accept_author_invitation(uuid) from public,anon,authenticated;
grant execute on function public.submit_author_application(text,text),public.admin_set_author(uuid,boolean),
  public.admin_review_author_request(uuid,boolean,text),public.admin_create_author_invitation(uuid),
  public.admin_revoke_author_invitation(uuid),public.accept_author_invitation(uuid) to authenticated;

commit;
