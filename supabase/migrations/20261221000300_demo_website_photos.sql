begin;

-- Keep legacy allowlist checks in the function handler. Explicit publication is checked here.
create or replace function public.demo_guest_photo_room(p_property_id uuid, p_id uuid)
returns text language sql stable security definer set search_path = '' as $$
  select case when r.record->'website'->>'published' = 'true' then 'published:' || r.id
              when r.record->'website' is null then r.id end
  from operations_demo.space_photos p
  join operations_demo.rooms r on r.property_id = p.property_id and r.id = p.room_id
  where p.property_id = p_property_id and p.id = p_id and p.ready
    and r.record->'photoIds' @> jsonb_build_array(p.id::text)
    and jsonb_typeof(r.record->'physical') = 'array'
    and coalesce(r.record->>'facility', 'false') = 'false'
    -- Legacy rooms without explicit rates use the standard overnight rate.
    and (r.record->>'rates' is null or r.record->'rates' @> '[{"kind":"overnight"}]'::jsonb)
$$;

revoke execute on function public.demo_guest_photo_room(uuid,uuid) from public, anon, authenticated;
grant execute on function public.demo_guest_photo_room(uuid,uuid) to service_role;
commit;
