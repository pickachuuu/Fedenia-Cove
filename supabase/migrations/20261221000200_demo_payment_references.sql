begin;

-- Existing demo data can contain repeated sample receipts. Reserve those keys
-- once without overwriting, removing or reassigning any historical transactions.
lock table operations_demo.reservations in share row exclusive mode;
create table operations_demo.payment_references (
  property_id uuid not null references operations_demo.revisions(property_id),
  receipt text not null check (receipt <> ''),
  primary key (property_id, receipt)
);
revoke all on operations_demo.payment_references from public, anon, authenticated;
insert into operations_demo.payment_references(property_id, receipt)
select distinct r.property_id, lower(btrim(p->>'paymentReference'))
from operations_demo.reservations r
cross join lateral jsonb_array_elements(r.record->'deposits') p
where nullif(btrim(p->>'paymentReference'), '') is not null;

-- AFTER INSERT/UPDATE runs only for the final path of an upsert. Claim new
-- receipts in the same transaction as the booking, including checkout and refunds.
create function operations_demo.claim_payment_references() returns trigger
language plpgsql set search_path = '' as $$
declare
  previous jsonb := '[]';
  payments jsonb := coalesce(new.record->'deposits', '[]');
begin
  if tg_op = 'UPDATE' then
    previous := coalesce(old.record->'deposits', '[]');
    if payments = previous then return new; end if;
    if exists (select value from jsonb_array_elements(previous)
               except all select value from jsonb_array_elements(payments)) then
      raise exception 'Recorded payments cannot be changed or removed' using errcode = '23514';
    end if;
  end if;
  insert into operations_demo.payment_references(property_id, receipt)
  select new.property_id, lower(btrim(value->>'paymentReference'))
  from (select value from jsonb_array_elements(payments)
        except all select value from jsonb_array_elements(previous)) additions;
  return new;
end;
$$;
revoke all on function operations_demo.claim_payment_references() from public, anon, authenticated;
create trigger claim_payment_references after insert or update of record on operations_demo.reservations
for each row execute function operations_demo.claim_payment_references();

commit;
