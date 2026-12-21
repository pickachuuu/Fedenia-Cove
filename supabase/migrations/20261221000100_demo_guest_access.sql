begin;
create table operations_demo.guest_access (
  property_id uuid not null,
  reference text not null,
  email text not null,
  digest text primary key,
  issued_at timestamptz not null default clock_timestamp(),
  expires_at timestamptz not null,
  redeemed boolean not null default false
);
create index guest_access_lookup on operations_demo.guest_access(property_id,reference,issued_at);
alter table operations_demo.guest_access enable row level security;
revoke all on operations_demo.guest_access from public,anon,authenticated;

-- Only the demo server handles credentials. No tokens in staff snapshots or mail logs.
create function public.demo_guest_access(p_property_id uuid, p_action text, p_digest text,
  p_reference text default '', p_email text default '', p_session text default '')
returns text language plpgsql security definer set search_path='' as $$
declare
  t timestamptz := clock_timestamp();
  result text;
begin
  if p_action='issue' then
    perform pg_advisory_xact_lock(hashtext(p_property_id::text));
    delete from operations_demo.guest_access where expires_at < t;
    if (select count(*) from operations_demo.guest_access where property_id=p_property_id
      and issued_at>t-interval '15 minutes' and reference=p_reference)>=3 or
      (select count(*) from operations_demo.guest_access where property_id=p_property_id and issued_at>t-interval '15 minutes')>=100
      then return null; end if;
    insert into operations_demo.guest_access(property_id,reference,email,digest,expires_at)
      values(p_property_id,p_reference,lower(trim(p_email)),p_digest,t+interval '15 minutes');
    select reference into result from operations_demo.reservations where property_id=p_property_id and reference=p_reference
      and record->>'source'='website' and lower(trim(record#>>'{guest,email}'))=lower(trim(p_email));
  elsif p_action='redeem' then
    update operations_demo.guest_access a set redeemed=true,digest=p_session,expires_at=t+interval '30 minutes'
      from operations_demo.reservations r where a.property_id=p_property_id and a.digest=p_digest
      and not a.redeemed and a.expires_at>t and a.reference=r.reference and a.property_id=r.property_id
      and r.record->>'source'='website' and lower(trim(r.record#>>'{guest,email}'))=a.email returning a.reference into result;
  elsif p_action='read' then
    select a.reference into result from operations_demo.guest_access a join operations_demo.reservations r
      using(property_id,reference) where a.property_id=p_property_id and a.digest=p_digest and a.redeemed
      and a.expires_at>t and r.record->>'source'='website' and lower(trim(r.record#>>'{guest,email}'))=a.email;
  end if;
  return result;
end $$;
revoke all on function public.demo_guest_access(uuid,text,text,text,text,text) from public,anon,authenticated;
grant execute on function public.demo_guest_access(uuid,text,text,text,text,text) to service_role;

create function operations_demo.revoke_guest_access() returns trigger language plpgsql security definer set search_path='' as $$
begin
  delete from operations_demo.guest_access where property_id=old.property_id and reference=old.reference;
  return new;
end $$;
create trigger revoke_guest_access after update on operations_demo.reservations for each row
  when (old.record#>>'{guest,email}' is distinct from new.record#>>'{guest,email}')
  execute function operations_demo.revoke_guest_access();
commit;
