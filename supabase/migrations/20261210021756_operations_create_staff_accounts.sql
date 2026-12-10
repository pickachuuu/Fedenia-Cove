begin;

alter table public.staff_access_audit
  drop constraint staff_access_audit_action_check,
  add constraint staff_access_audit_action_check
    check (action in ('save_invitation', 'cancel_invitation', 'change_role', 'set_access', 'create_staff_account'));

create function public.authorize_staff_account_creation(p_property_id uuid, p_actor_id uuid)
returns void
language plpgsql security invoker set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.staff_memberships
    where property_id = p_property_id and user_id = p_actor_id
      and role = 'resort_admin' and is_active
  ) then
    raise sqlstate 'PT403' using message = 'Resort Admin access is required.';
  end if;
end;
$$;

revoke all on function public.authorize_staff_account_creation(uuid, uuid)
  from public, anon, authenticated;
grant execute on function public.authorize_staff_account_creation(uuid, uuid) to service_role;

create schema operations_private;
revoke all on schema operations_private from public, anon, authenticated, service_role;

create function operations_private.create_staff_membership()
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
  -- Auth writes admin app metadata and confirms the email after inserting the user.
  select raw_app_meta_data -> 'operations_staff_creation', email_confirmed_at
    into request, confirmed_at from auth.users where id = new.id;

  if request is null then
    return null;
  end if;

  target_property_id := (request ->> 'property_id')::uuid;
  actor_id := (request ->> 'actor_id')::uuid;
  staff_role := request ->> 'role';
  if target_property_id is null or actor_id is null or confirmed_at is null
    or staff_role is null or staff_role not in ('resort_admin', 'reservations_staff') then
    raise sqlstate 'PT400' using message = 'Invalid staff account request.';
  end if;

  -- Use the same property lock as update_team so access changes and creation serialize.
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

revoke all on function operations_private.create_staff_membership()
  from public, anon, authenticated, service_role;

create constraint trigger create_operations_staff_membership
  after insert on auth.users
  deferrable initially deferred
  for each row execute function operations_private.create_staff_membership();

commit;
