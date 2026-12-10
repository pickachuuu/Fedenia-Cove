begin;

create table public.staff_roles (
  id uuid primary key default gen_random_uuid(),
  property_id uuid not null references public.properties (id) on delete cascade,
  role text not null,
  label text not null check (label = btrim(label) and char_length(label) between 1 and 60),
  permissions text[] not null default '{}',
  version integer not null default 1,
  unique (property_id, role),
  check (array_position(permissions, null) is null and permissions <@ array[
    'dashboard.view', 'calendar.view', 'accommodations.view', 'team.view',
    'reservations.view', 'reservations.create', 'reservations.edit', 'reservations.cancel',
    'reservations.record_payment', 'reservations.check_in', 'reservations.check_out',
    'reservations.mark_no_show', 'reservations.undo_check_in',
    'team.create_staff', 'team.manage_access', 'team.manage_roles'
  ]::text[]),
  check (role = 'resort_admin' or not (permissions && array['team.create_staff', 'team.manage_access', 'team.manage_roles']::text[]))
);

create unique index staff_roles_property_label_idx on public.staff_roles (property_id, lower(label));

with defaults as (
  select array[
    'dashboard.view', 'calendar.view', 'reservations.view', 'reservations.create', 'reservations.edit',
    'reservations.cancel', 'reservations.record_payment', 'reservations.check_in', 'reservations.check_out',
    'reservations.mark_no_show', 'reservations.undo_check_in'
  ]::text[] as reservations_permissions
)
insert into public.staff_roles (property_id, role, label, permissions)
select p.id, preset.role, preset.label, preset.permissions
from public.properties p cross join defaults
cross join lateral (values
  ('resort_admin', 'Resort Admin', reservations_permissions || array[
    'accommodations.view', 'team.view', 'team.create_staff', 'team.manage_access', 'team.manage_roles'
  ]::text[]),
  ('reservations_staff', 'Reservations Staff', reservations_permissions)
) as preset(role, label, permissions);

alter table public.staff_memberships drop constraint staff_memberships_role_check,
  add constraint staff_memberships_property_role_fkey foreign key (property_id, role)
    references public.staff_roles (property_id, role);
alter table public.staff_invitations drop constraint staff_invitations_role_check,
  add constraint staff_invitations_property_role_fkey foreign key (property_id, role)
    references public.staff_roles (property_id, role);

alter table public.staff_roles enable row level security;
revoke all on table public.staff_roles from public, anon, authenticated, service_role;
grant select on table public.staff_roles to authenticated, service_role;
grant insert (property_id, role, label, permissions), update (label, permissions, version) on table public.staff_roles to service_role;

create policy "Staff can read their own role"
  on public.staff_roles for select to authenticated
  using (exists (
    select 1 from public.staff_memberships m
    where m.property_id = staff_roles.property_id and m.role = staff_roles.role
      and m.user_id = (select auth.uid()) and m.is_active
  ));

create function public.staff_role_for_member(p_property_id uuid, p_user_id uuid)
returns table(role text, label text, permissions text[])
language sql stable security invoker set search_path = ''
as $$
  select r.role, r.label, r.permissions
  from public.staff_memberships m
  join public.staff_roles r on r.property_id = m.property_id and r.role = m.role
  where m.property_id = p_property_id and m.user_id = p_user_id and m.is_active;
$$;

revoke all on function public.staff_role_for_member(uuid, uuid) from public, anon, authenticated;
grant execute on function public.staff_role_for_member(uuid, uuid) to authenticated, service_role;

alter table public.staff_access_audit
  drop constraint staff_access_audit_action_check,
  add constraint staff_access_audit_action_check
    check (action in ('save_invitation', 'cancel_invitation', 'change_role', 'set_access', 'create_staff_account', 'save_staff_role'));

create function public.save_staff_role(
  p_property_id uuid, p_actor_id uuid, p_role text, p_label text, p_permissions text[], p_version integer
) returns table(role text, label text, permissions text[], version integer)
language plpgsql security invoker set search_path = ''
as $$
declare
  previous public.staff_roles%rowtype;
  saved public.staff_roles%rowtype;
  next_label text := btrim(p_label);
  next_permissions text[];
begin
  perform pg_advisory_xact_lock(hashtextextended(p_property_id::text, 0));
  perform public.authorize_staff_account_creation(p_property_id, p_actor_id);

  if p_role = 'resort_admin' then
    raise sqlstate 'PT403' using message = 'The Resort Admin role has fixed permissions.';
  end if;
  if next_label is null or char_length(next_label) not between 1 and 60 or p_permissions is null then
    raise sqlstate 'PT400' using message = 'Enter a role name and choose its permissions.';
  end if;
  if not ('reservations.view' = any(p_permissions)) and exists (
    select 1 from unnest(p_permissions) as permission where permission like 'reservations.%'
  ) then
    raise sqlstate 'PT400' using message = 'Enable View reservations before granting reservation actions.';
  end if;

  select coalesce(array_agg(distinct permission order by permission), '{}') into next_permissions
    from unnest(p_permissions) as permission;

  if p_role is null then
    insert into public.staff_roles (property_id, role, label, permissions)
    values (p_property_id, gen_random_uuid()::text, next_label, next_permissions) returning * into saved;
  else
    select * into previous from public.staff_roles r where r.property_id = p_property_id and r.role = p_role;
    if not found then
      raise sqlstate 'PT404' using message = 'Role not found.';
    end if;
    if previous.version is distinct from p_version then
      raise sqlstate 'PT409' using message = 'This role was updated. Reload Team and try again.';
    end if;
    update public.staff_roles r set label = next_label, permissions = next_permissions, version = r.version + 1
    where r.id = previous.id returning * into saved;
  end if;

  insert into public.staff_access_audit (property_id, actor_user_id, action, target_id, before_state, after_state)
  values (p_property_id, p_actor_id, 'save_staff_role', saved.id,
    case when previous.id is not null then jsonb_build_object('label', previous.label, 'permissions', previous.permissions) end,
    jsonb_build_object('label', saved.label, 'permissions', saved.permissions));

  return query select saved.role, saved.label, saved.permissions, saved.version;
exception
  when unique_violation then
    raise sqlstate 'PT409' using message = 'A role already uses that name.';
  when check_violation then
    raise sqlstate 'PT400' using message = 'Choose valid permissions for this role.';
end;
$$;

revoke all on function public.save_staff_role(uuid, uuid, text, text, text[], integer)
  from public, anon, authenticated;
grant execute on function public.save_staff_role(uuid, uuid, text, text, text[], integer) to service_role;

create or replace function operations_private.create_staff_membership()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  request jsonb;
  confirmed_at timestamptz;
  target_property_id uuid;
  actor_id uuid;
  staff_role text;
begin
  select raw_app_meta_data -> 'operations_staff_creation', email_confirmed_at
    into request, confirmed_at from auth.users where id = new.id;
  if request is null then
    return null;
  end if;

  target_property_id := (request ->> 'property_id')::uuid;
  actor_id := (request ->> 'actor_id')::uuid;
  staff_role := request ->> 'role';
  if target_property_id is null or actor_id is null or confirmed_at is null or staff_role is null then
    raise sqlstate 'PT400' using message = 'Invalid staff account request.';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(target_property_id::text, 0));
  perform public.authorize_staff_account_creation(target_property_id, actor_id);

  insert into public.staff_memberships (user_id, property_id, role, is_active)
  values (new.id, target_property_id, staff_role, true);

  insert into public.staff_access_audit (property_id, actor_user_id, action, target_id, after_state)
  values (target_property_id, actor_id, 'create_staff_account', new.id,
    jsonb_build_object('role', staff_role, 'is_active', true));

  update auth.users set raw_app_meta_data = raw_app_meta_data - 'operations_staff_creation'
  where id = new.id;
  return null;
end;
$$;

commit;
