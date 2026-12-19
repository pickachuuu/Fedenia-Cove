begin;

-- The private resort-media bucket is provisioned separately. No browser grants.
create table operations_demo.space_photos (
  id uuid primary key default gen_random_uuid(),
  property_id uuid not null references operations_demo.revisions,
  actor_id uuid not null,
  room_id text,
  ready boolean not null default false,
  expires_at timestamptz default now() + interval '24 hours',
  foreign key (property_id, room_id) references operations_demo.rooms(property_id, id),
  check ((room_id is null) = (expires_at is not null))
);
create index on operations_demo.space_photos(property_id, expires_at);
create index on operations_demo.space_photos(property_id, room_id);
revoke all on operations_demo.space_photos from public, anon, authenticated;

-- A draft becomes claimable only after all three immutable objects were stored.
create function public.demo_space_photo(p_property_id uuid, p_actor_id uuid, p_action text, p_id uuid default null)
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
      where property_id = p_property_id and id = p_id and ready and room_id is not null;
  elsif p_action = 'discard' then
    update operations_demo.space_photos set expires_at = now()
      where property_id = p_property_id and id = p_id and actor_id = p_actor_id
        and room_id is null returning id into result;
  end if;
  return result;
end $$;

-- Lock and invalidate expired drafts before deleting objects via the Storage API.
-- A failed deletion remains eligible for a later sweep.
create function public.demo_photo_cleanup(p_property_id uuid, p_removed uuid[] default '{}')
returns setof uuid language plpgsql security definer set search_path = '' as $$
begin
  delete from operations_demo.space_photos where property_id = p_property_id
    and expires_at <= now() and id = any(p_removed) and not ready;
  return query update operations_demo.space_photos p set ready = false
    where p.id in (select q.id from operations_demo.space_photos q
      where q.property_id = p_property_id and q.expires_at <= now()
      order by q.expires_at limit 30 for update skip locked)
    returning p.id;
end $$;

-- The existing version lock also covers claims and retirement. Rejecting a
-- missing, foreign, expired or already-used draft rolls back the entire edit.
create function public.save_demo_space(p_property_id uuid, p_actor_id uuid,
  p_version bigint, p_action text, p_changes jsonb)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  space jsonb := p_changes->'rooms'->0;
  photos uuid[] := array(select jsonb_array_elements_text(space->'photoIds')::uuid);
  claimed int;
begin
  if not public.save_operations_demo(p_property_id, p_actor_id, p_version, p_action, p_changes)
    then return false; end if;
  update operations_demo.space_photos set room_id = space->>'id', expires_at = null
    where property_id = p_property_id and id = any(photos) and ready
      and (room_id = space->>'id' or (room_id is null and actor_id = p_actor_id and expires_at > now()));
  get diagnostics claimed = row_count;
  if claimed <> cardinality(photos) or claimed > 10 then
    raise exception 'Invalid space photo selection' using errcode = '22023';
  end if;
  update operations_demo.space_photos set room_id = null, expires_at = now(), ready = false
    where property_id = p_property_id and room_id = space->>'id' and not (id = any(photos));
  return true;
end $$;

revoke execute on function public.demo_space_photo(uuid,uuid,text,uuid),
  public.demo_photo_cleanup(uuid,uuid[]), public.save_demo_space(uuid,uuid,bigint,text,jsonb)
  from public, anon, authenticated;
grant execute on function public.demo_space_photo(uuid,uuid,text,uuid),
  public.demo_photo_cleanup(uuid,uuid[]), public.save_demo_space(uuid,uuid,bigint,text,jsonb)
  to service_role;
commit;
