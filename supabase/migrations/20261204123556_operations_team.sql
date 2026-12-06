begin;

create table public.staff_invitations (
  id uuid primary key default gen_random_uuid(),
  property_id uuid not null references public.properties (id),
  email text not null check (email = lower(btrim(email)) and length(email) between 3 and 254),
  role text not null check (role in ('resort_admin', 'reservations_staff')),
  status text not null default 'unsent' check (status in ('unsent', 'cancelled')),
  created_at timestamptz not null default now()
);

create unique index staff_invitations_unsent_email_idx
  on public.staff_invitations (property_id, email) where status = 'unsent';
create index staff_invitations_property_date_idx
  on public.staff_invitations (property_id, created_at desc, id);

create table public.staff_access_audit (
  id uuid primary key default gen_random_uuid(),
  property_id uuid not null references public.properties (id),
  actor_user_id uuid not null,
  action text not null check (action in ('save_invitation', 'cancel_invitation', 'change_role', 'set_access')),
  target_id uuid not null,
  before_state jsonb,
  after_state jsonb not null,
  created_at timestamptz not null default now()
);

alter table public.staff_invitations enable row level security;
alter table public.staff_access_audit enable row level security;
revoke all on table public.staff_invitations, public.staff_access_audit from public, anon, authenticated, service_role;
grant select, insert, update (status) on table public.staff_invitations to service_role;
grant select, insert on table public.staff_access_audit to service_role;
grant select, update (role, is_active) on table public.staff_memberships to service_role;

create function public.update_team(
  p_property_id uuid,
  p_actor_id uuid,
  p_action text,
  p_target_id uuid default null,
  p_email text default null,
  p_role text default null,
  p_active boolean default null
) returns void
language plpgsql security invoker set search_path = ''
as $$
declare
  member public.staff_memberships%rowtype;
  invitation public.staff_invitations%rowtype;
  target uuid := p_target_id;
  before_change jsonb;
  after_change jsonb;
  next_role text;
  next_active boolean;
begin
  -- Serialize access changes for this property, including the last-admin check.
  perform pg_advisory_xact_lock(hashtextextended(p_property_id::text, 0));
  if not exists (
    select 1 from public.staff_memberships
    where property_id = p_property_id and user_id = p_actor_id
      and role = 'resort_admin' and is_active
  ) then
    raise sqlstate 'PT403' using message = 'Resort Admin access is required.';
  end if;

  if p_action = 'save_invitation' then
    insert into public.staff_invitations (property_id, email, role)
    values (p_property_id, lower(btrim(p_email)), p_role)
    on conflict (property_id, email) where status = 'unsent' do nothing
    returning * into invitation;

    if not found then
      raise sqlstate 'PT409' using message = 'An unsent invitation already exists for this email.';
    end if;
    target := invitation.id;
    after_change := jsonb_build_object('role', invitation.role, 'status', invitation.status);

  elsif p_action = 'cancel_invitation' then
    select * into invitation from public.staff_invitations
    where property_id = p_property_id and id = p_target_id;
    if not found then
      raise sqlstate 'PT404' using message = 'Invitation not found.';
    end if;
    if invitation.status = 'cancelled' then
      return;
    end if;
    update public.staff_invitations set status = 'cancelled'
    where property_id = p_property_id and id = p_target_id;
    before_change := jsonb_build_object('status', invitation.status);
    after_change := jsonb_build_object('status', 'cancelled');

  elsif p_action in ('change_role', 'set_access') then
    select * into member from public.staff_memberships
    where property_id = p_property_id and user_id = p_target_id for update;
    if not found then
      raise sqlstate 'PT404' using message = 'Team member not found.';
    end if;
    next_role := case when p_action = 'change_role' then p_role else member.role end;
    next_active := case when p_action = 'set_access' then p_active else member.is_active end;

    if next_role = member.role and next_active = member.is_active then
      return;
    end if;
    if member.is_active and member.role = 'resort_admin'
      and (not next_active or next_role <> 'resort_admin')
      and not exists (
        select 1 from public.staff_memberships
        where property_id = p_property_id and user_id <> p_target_id
          and role = 'resort_admin' and is_active
      ) then
      raise sqlstate 'PT409' using message = 'The last active Resort Admin must keep admin access.';
    end if;

    update public.staff_memberships set role = next_role, is_active = next_active
    where property_id = p_property_id and user_id = p_target_id;
    before_change := jsonb_build_object('role', member.role, 'is_active', member.is_active);
    after_change := jsonb_build_object('role', next_role, 'is_active', next_active);

  else
    raise sqlstate 'PT400' using message = 'Unknown team action.';
  end if;

  insert into public.staff_access_audit (property_id, actor_user_id, action, target_id, before_state, after_state)
  values (p_property_id, p_actor_id, p_action, target, before_change, after_change);
end;
$$;

revoke all on function public.update_team(uuid, uuid, text, uuid, text, text, boolean)
  from public, anon, authenticated;
grant execute on function public.update_team(uuid, uuid, text, uuid, text, text, boolean) to service_role;

commit;
