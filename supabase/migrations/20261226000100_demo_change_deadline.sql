begin;

-- save_operations_demo serializes inventory writes on the property revision.
-- A checkout can wait for that lock until its hold is no longer valid.
create function operations_demo.guard_change_deadline() returns trigger
language plpgsql set search_path = '' as $$
begin
  if exists (
    select 1
    from jsonb_array_elements(old.record->'requests') q
    join jsonb_array_elements(new.record->'requests') n on n->>'id' = q->>'id'
    where q->>'status' = 'paying' and n->>'status' = 'approved'
      and (coalesce((q #>> '{payment,until}')::timestamptz, '-infinity') <= clock_timestamp()
        or n #>> '{payment,id}' is distinct from q #>> '{payment,id}')
  ) then
    raise exception 'Modification hold expired' using errcode = '40001';
  end if;
  return new;
end;
$$;
revoke all on function operations_demo.guard_change_deadline() from public, anon, authenticated;
create trigger guard_change_deadline before update of record on operations_demo.reservations
for each row execute function operations_demo.guard_change_deadline();
commit;
