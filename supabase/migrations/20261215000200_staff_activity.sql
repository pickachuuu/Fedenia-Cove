begin;

alter table public.staff_roles drop constraint staff_roles_permissions_check,
  add constraint staff_roles_permissions_check check (array_position(permissions, null) is null and permissions <@ array[
    'dashboard.view', 'calendar.view', 'accommodations.view', 'team.view',
    'reservations.view', 'reservations.create', 'reservations.edit', 'reservations.cancel',
    'reservations.record_payment', 'reservations.check_in', 'reservations.check_out',
    'reservations.mark_no_show', 'reservations.undo_check_in',
    'activity.view_own', 'activity.view_operations', 'activity.view_financial', 'activity.view_security',
    'team.create_staff', 'team.manage_access', 'team.manage_roles'
  ]::text[]),
  add constraint activity_requires_personal_access check (
    'activity.view_own' = any(permissions) or not permissions && array[
      'activity.view_operations','activity.view_financial','activity.view_security'
    ]::text[]
  );

update public.staff_roles set permissions = permissions || case when role = 'resort_admin'
  then array['activity.view_own','activity.view_operations','activity.view_financial','activity.view_security']
  else array['activity.view_own'] end, version = version + 1;

-- Record the verified session once. Never accept a caller-supplied user, time or event.
create table operations_private.staff_sign_ins (
  property_id uuid not null references public.properties,
  actor_id uuid not null,
  id uuid not null default gen_random_uuid(),
  session_id uuid not null,
  signed_in_at timestamptz not null,
  primary key (property_id, session_id)
);
revoke all on operations_private.staff_sign_ins from public, anon, authenticated, service_role;

create function public.record_staff_sign_in(p_property_id uuid)
returns void language sql security definer set search_path = ''
as $$
  insert into operations_private.staff_sign_ins(property_id,actor_id,session_id,signed_in_at)
  select m.property_id, m.user_id, s.id, s.created_at
  from public.staff_memberships m join auth.sessions s on s.user_id = m.user_id
  where m.property_id = p_property_id and m.user_id = auth.uid() and m.is_active
    and s.id = (auth.jwt()->>'session_id')::uuid
    and s.created_at >= now() - interval '5 minutes'
  on conflict do nothing;
$$;
revoke all on function public.record_staff_sign_in(uuid) from public, anon, authenticated, service_role;
grant execute on function public.record_staff_sign_in(uuid) to authenticated;

-- NULL identifies older writes. An empty array means the command made no changes.
alter table operations_demo.changes add column events jsonb;
create index demo_activity_time on operations_demo.changes(property_id, changed_at desc);
create index staff_activity_time on public.staff_access_audit(property_id, created_at desc);
create index sign_in_time on operations_private.staff_sign_ins(property_id, signed_in_at desc);

-- Append event details in the same transaction as the versioned demo write.
create or replace function public.save_operations_demo(
  p_property_id uuid, p_actor_id uuid, p_version bigint, p_action text, p_changes jsonb
) returns boolean language plpgsql security definer set search_path = ''
as $$
declare
  current_version bigint;
begin
  if p_action = 'seed' then
    insert into operations_demo.revisions(property_id) values (p_property_id) on conflict do nothing;
  end if;
  select version into current_version from operations_demo.revisions
    where property_id = p_property_id for update;
  if current_version is null or current_version is distinct from p_version then return false; end if;

  if p_action = 'read-notifications' then
    insert into operations_demo.receipts(property_id, notification_id, user_id)
      select p_property_id, id, p_actor_id from operations_demo.notifications
      where property_id = p_property_id and (p_changes->>'id' is null or id = p_changes->>'id')
      on conflict do nothing;
    return true;
  end if;

  if p_action = 'policy' then
    update operations_demo.revisions set policy = p_changes->'policy' where property_id = p_property_id;
  end if;

  insert into operations_demo.rooms(property_id, id, record)
    select p_property_id, value->>'id', value from jsonb_array_elements(p_changes->'rooms') with ordinality
    order by ordinality desc
    on conflict (property_id, id) do update set record = excluded.record;

  insert into operations_demo.reservations(property_id, reference, record)
    select p_property_id, value->>'reference', value from jsonb_array_elements(p_changes->'reservations') with ordinality
    order by ordinality desc
    on conflict (property_id, reference) do update set record = excluded.record;

  insert into operations_demo.notifications(property_id, id, record)
    select p_property_id, value->>'id', value - 'read' from jsonb_array_elements(p_changes->'notifications') with ordinality
    order by ordinality desc;

  update operations_demo.revisions set version = version + 1 where property_id = p_property_id;
  insert into operations_demo.changes(property_id, version, actor_id, action, events)
    values (p_property_id, current_version + 1, p_actor_id, p_action, p_changes->'events');
  return true;
end;
$$;

create function public.read_staff_activity(
  p_property_id uuid, p_actor_id uuid, p_modules text[], p_module text, p_search text, p_days integer, p_offset integer, p_limit integer
) returns jsonb language sql stable security definer set search_path = ''
as $$
with viewer as (
  select permissions from public.staff_role_for_member(p_property_id, p_actor_id)
  where 'activity.view_own' = any(permissions)
), events as (
  select 'demo-' || c.version || '-' || e.ordinality as id, c.changed_at as at,
    case when c.action <> 'expire' then c.actor_id end as actor_id,
    e.value->>'module' as module, e.value->>'action' as action,
    coalesce(e.value->>'target','') as target, coalesce(e.value->'details','[]') as details
  from operations_demo.changes c
  cross join lateral jsonb_array_elements(coalesce(c.events, jsonb_build_array(jsonb_build_object(
    'module', case when c.action = 'payment' then 'payments'
      when c.action in ('room','block','release') then 'spaces'
      when c.action in ('policy','category') then 'settings' else 'reservations' end,
    'action', case c.action when 'create' then 'Created reservation' when 'edit' then 'Updated reservation'
      when 'check-in' then 'Checked guest in' when 'check-out' then 'Checked guest out'
      when 'no-show' then 'Marked no-show' when 'undo-check-in' then 'Undid check-in'
      when 'cancel' then 'Cancelled reservation' when 'payment' then 'Recorded payment'
      when 'room' then 'Saved space' when 'block' then 'Closed units' when 'release' then 'Reopened units'
      when 'expire' then 'Hold expired' else 'Updated settings' end
  )))) with ordinality e
  where c.property_id = p_property_id and c.action not in ('seed','read-notifications')
  union all
  select 'team-' || a.id, a.created_at, a.actor_user_id, 'team',
    case a.action when 'save_invitation' then case when a.after_state->>'event' = 'resend_requested'
      then 'Requested invitation resend' else 'Created invitation' end
      when 'accept_invitation' then 'Accepted invitation' when 'cancel_invitation' then 'Revoked invitation'
      when 'save_staff_role' then case when a.before_state is null then 'Created role' else 'Updated role' end
      when 'change_role' then 'Changed employee role' when 'create_staff_account' then 'Created staff account'
      when 'set_access' then case when a.after_state->>'is_active' = 'true' then 'Activated account' else 'Deactivated account' end
      else 'Updated staff access' end,
    coalesce(a.after_state->>'label', i.email, target_user.email, 'Staff record'),
    case when a.action = 'save_staff_role' then
      to_jsonb(array_remove(array[
        case when a.before_state->>'label' <> a.after_state->>'label' then
          (a.before_state->>'label') || ' → ' || (a.after_state->>'label') end,
        (select 'Granted · ' || string_agg(v, ', ') from jsonb_array_elements_text(a.after_state->'permissions') v
          where not coalesce(a.before_state->'permissions','[]') ? v),
        (select 'Removed · ' || string_agg(v, ', ') from jsonb_array_elements_text(a.before_state->'permissions') v
          where not coalesce(a.after_state->'permissions','[]') ? v)
      ], null))
    when next_role.label is not null then jsonb_build_array(
      case when a.action = 'change_role' then coalesce(prev_role.label,'Previous role') || ' → ' else '' end || next_role.label)
    else '[]'::jsonb end
  from public.staff_access_audit a
  left join public.staff_invitations i on i.property_id = a.property_id and i.id = a.target_id
  left join auth.users target_user on target_user.id = a.target_id and a.action in ('change_role','set_access','create_staff_account')
  left join public.staff_roles prev_role on prev_role.property_id = a.property_id and prev_role.role = a.before_state->>'role'
  left join public.staff_roles next_role on next_role.property_id = a.property_id and next_role.role = a.after_state->>'role'
  where a.property_id = p_property_id
  union all
  select 'login-' || id, signed_in_at, actor_id, 'security', 'Signed in', 'Operations', '[]'::jsonb
  from operations_private.staff_sign_ins where property_id = p_property_id
), visible as (
  select e.id, e.at, e.module, e.action, e.target, e.details,
    case when e.actor_id is null then 'System' else coalesce(u.email, 'Former employee') end as actor
  from events e cross join viewer v left join auth.users u on u.id = e.actor_id
  where (e.actor_id = p_actor_id or (e.module = any(p_modules) and
    case e.module when 'payments' then 'activity.view_financial' = any(v.permissions)
      when 'team' then 'activity.view_security' = any(v.permissions)
      when 'security' then 'activity.view_security' = any(v.permissions)
      else 'activity.view_operations' = any(v.permissions) end))
    and (p_days is null or e.at >= ((now() at time zone 'Asia/Manila')::date - (p_days-1))::timestamp at time zone 'Asia/Manila')
), matched as (
  select * from visible where (p_module is null or module = p_module) and strpos(lower(concat_ws(' ', actor, action, target)), lower(p_search)) > 0
), page as (
  select * from matched order by at desc, id desc offset greatest(0,p_offset) limit least(100,p_limit)
)
select jsonb_build_object('total', (select count(*) from matched),
  'rows', coalesce((select jsonb_agg(page order by at desc, id desc) from page),'[]'::jsonb));
$$;
revoke all on function public.read_staff_activity(uuid,uuid,text[],text,text,integer,integer,integer)
  from public, anon, authenticated;
grant execute on function public.read_staff_activity(uuid,uuid,text[],text,text,integer,integer,integer) to service_role;

commit;
