begin;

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

  -- A request can wait for this lock past its deadline without any version
  -- change. Use wall time after locking, even if confirmation clears holdUntil.
  -- Return the usual conflict so callers reload before sending any email.
  if exists (
    select 1 from jsonb_array_elements(p_changes->'reservations') as incoming(item)
    left join operations_demo.reservations prior
      on prior.property_id = p_property_id and prior.reference = item->>'reference'
    where (item->>'status' = 'pending' and (item->>'holdUntil')::timestamptz <= clock_timestamp())
       or (prior.record->>'status' = 'pending'
           and (prior.record->>'holdUntil')::timestamptz <= clock_timestamp()
           and item->>'status' in ('pending', 'confirmed'))
  ) then return false; end if;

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

  insert into operations_demo.guests(property_id, id, record)
    select p_property_id, value->>'id', value from jsonb_array_elements(p_changes->'guests') with ordinality
    order by ordinality desc
    on conflict (property_id, id) do update set record = excluded.record;

  insert into operations_demo.rooms(property_id, id, record)
    select p_property_id, value->>'id', value from jsonb_array_elements(p_changes->'rooms') with ordinality
    order by ordinality desc
    on conflict (property_id, id) do update set record = excluded.record;

  insert into operations_demo.reservations(property_id, reference, record)
    select p_property_id, value->>'reference', value from jsonb_array_elements(p_changes->'reservations') with ordinality
    order by ordinality desc
    on conflict (property_id, reference) do update set record = excluded.record;

  insert into operations_demo.notes(property_id, id, record)
    select p_property_id, value->>'id', value from jsonb_array_elements(p_changes->'notes') with ordinality
    order by ordinality desc;

  insert into operations_demo.communications(property_id, id, record)
    select p_property_id, value->>'id', value from jsonb_array_elements(p_changes->'communications') with ordinality
    order by ordinality desc;

  insert into operations_demo.notifications(property_id, id, record)
    select p_property_id, value->>'id', value - 'read' from jsonb_array_elements(p_changes->'notifications') with ordinality
    order by ordinality desc;

  update operations_demo.revisions set version = version + 1 where property_id = p_property_id;
  insert into operations_demo.changes(property_id, version, actor_id, action, events)
    values (p_property_id, current_version + 1, p_actor_id, p_action, p_changes->'events');
  return true;
end;
$$;

commit;
