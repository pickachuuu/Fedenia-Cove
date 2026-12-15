begin;

alter table operations_demo.revisions add column policy jsonb not null
  default '{"start":840,"end":720,"cleaning":0}'::jsonb;

create or replace function public.read_operations_demo(p_property_id uuid, p_actor_id uuid)
returns jsonb language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'version', v.version, 'policy', v.policy,
    'rooms', (select jsonb_agg(record order by position desc) from operations_demo.rooms where property_id = v.property_id),
    'reservations', coalesce((select jsonb_agg(record order by position desc) from operations_demo.reservations
      where property_id = v.property_id), '[]'::jsonb),
    'notifications', coalesce((select jsonb_agg(n.record || jsonb_build_object('read', r.user_id is not null)
      order by n.position desc) from operations_demo.notifications n left join operations_demo.receipts r
      on r.property_id = n.property_id and r.notification_id = n.id and r.user_id = p_actor_id
      where n.property_id = v.property_id), '[]'::jsonb)
  ) from operations_demo.revisions v where v.property_id = p_property_id;
$$;

-- The Edge Function quotes against one version of the entire property. Lock it
-- before committing so room edits, blocks and bookings cannot race each other.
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
  insert into operations_demo.changes(property_id, version, actor_id, action)
    values (p_property_id, current_version + 1, p_actor_id, p_action);
  return true;
end;
$$;

commit;
