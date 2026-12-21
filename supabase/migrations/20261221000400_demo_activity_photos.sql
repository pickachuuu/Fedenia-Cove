begin;

-- A private photo belongs to one space, one activity, or an expiring draft.
alter table operations_demo.space_photos
  drop constraint space_photos_check,
  add column activity_id uuid,
  add constraint photo_owner check (num_nonnulls(room_id, activity_id, expires_at) = 1);

create or replace function public.demo_space_photo(p_property_id uuid, p_actor_id uuid, p_action text, p_id uuid default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare result uuid;
begin
  if p_action = 'begin' then
    insert into operations_demo.space_photos(property_id, actor_id)
      values (p_property_id, p_actor_id) returning id into result;
  elsif p_action = 'ready' then
    update operations_demo.space_photos set ready = true
      where property_id = p_property_id and actor_id = p_actor_id and id = p_id
        and room_id is null and expires_at > now() returning id into result;
  elsif p_action = 'read' then
    select id into result from operations_demo.space_photos
      where property_id = p_property_id and id = p_id and ready and (room_id is not null or activity_id is not null);
  elsif p_action = 'discard' then
    update operations_demo.space_photos set expires_at = now()
      where property_id = p_property_id and id = p_id and actor_id = p_actor_id
        and room_id is null and activity_id is null returning id into result;
  end if;
  return result;
end $$;

-- Save the catalog and claim its uploads under the same property revision lock.
create function public.save_demo_activity_photos(p_property_id uuid, p_actor_id uuid,
  p_version bigint, p_action text, p_changes jsonb)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  items jsonb := p_changes #> '{policy,catalog,addons}';
  claimed integer;
begin
  if p_action is distinct from 'policy' or jsonb_typeof(items) is distinct from 'array' then
    raise exception 'Invalid activity catalog' using errcode = '22023';
  end if;
  if not public.save_operations_demo(p_property_id, p_actor_id, p_version, p_action, p_changes)
    then return false; end if;

  update operations_demo.space_photos p set activity_id = (a->>'id')::uuid, expires_at = null
    from jsonb_array_elements(items) a
    where a->>'category' = 'activity' and p.id = (a->>'photoId')::uuid
      and p.property_id = p_property_id and p.ready and p.room_id is null
      and (p.activity_id = (a->>'id')::uuid or
        (p.activity_id is null and p.actor_id = p_actor_id and p.expires_at > now()));
  get diagnostics claimed = row_count;
  if claimed <> (select count(*) from jsonb_array_elements(items) a where a->>'photoId' is not null) then
    raise exception 'Invalid activity photo selection' using errcode = '22023';
  end if;
  update operations_demo.space_photos p set activity_id = null, expires_at = now(), ready = false
    where p.property_id = p_property_id and p.activity_id is not null
      and not exists (select 1 from jsonb_array_elements(items) a where a->>'photoId' = p.id::text);
  return true;
end $$;

revoke execute on function public.save_demo_activity_photos(uuid,uuid,bigint,text,jsonb) from public, anon, authenticated;
grant execute on function public.save_demo_activity_photos(uuid,uuid,bigint,text,jsonb) to service_role;
commit;
