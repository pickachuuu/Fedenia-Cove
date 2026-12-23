-- Run with psql -v property_id=<property UUID> -f scripts/preview-cottage-relocations.sql
-- Read-only preview. One row per reservation, including mixed bookings.
select r.reference, r.record->>'status' as status,
       r.record->>'arrival' as arrival, r.record->>'departure' as departure,
       string_agg(s.record->>'name', ', ' order by s.id) as spaces_to_relocate
from operations_demo.reservations r
cross join lateral jsonb_array_elements(r.record->'units') u
join operations_demo.rooms s on s.property_id = r.property_id and s.id = u->>'type'
where r.property_id = :'property_id'::uuid
  and r.record->>'status' in ('confirmed','pending')
  and (r.record->>'status' <> 'pending' or r.record->>'holdUntil' is null
       or (r.record->>'holdUntil')::timestamptz > now())
  and r.record->>'checkedOutAt' is null
  and coalesce(r.record->>'wholeResort','false') <> 'true'
  and r.record->>'departure' > r.record->>'arrival'
  and (r.record->>'checkedInAt' is not null or
       (r.record->>'departure')::date >= (now() at time zone 'Asia/Manila')::date)
  and (coalesce(s.record->>'category', case when s.id = '11bac785-fbb8-4bf9-b6f2-024bc2334876' or s.id ~ '^cottage(-|$)' then 'cottage' end) = 'cottage'
       or s.record->>'bookingType' = 'day')
group by r.reference, r.record->>'status', r.record->>'arrival', r.record->>'departure'
order by arrival, r.reference;
