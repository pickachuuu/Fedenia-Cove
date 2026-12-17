-- Keep admin template tests out of guest profiles and booking history.
create table operations_demo.template_tests (
  id uuid primary key,
  property_id uuid not null references operations_demo.revisions,
  kind text not null,
  created_at timestamptz not null default now(),
  result jsonb not null default '{"status":"pending"}'
);
create index template_tests_recent on operations_demo.template_tests(property_id,kind,created_at desc);

create function public.demo_template_test(p_property_id uuid, p_id uuid, p_kind text, p_result jsonb default null)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if p_result is null then
    insert into operations_demo.template_tests(id,property_id,kind) values (p_id,p_property_id,p_kind)
      on conflict do nothing;
  else
    update operations_demo.template_tests set result = p_result
      where id=p_id and property_id=p_property_id and kind=p_kind and result->>'status'='pending';
  end if;
  return found;
end;
$$;

alter table operations_demo.revisions add column paused_emails text[] not null default '{}';
create function public.demo_email_settings(p_property_id uuid, p_kind text default null, p_enabled boolean default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if p_kind is not null and p_enabled is not null then
    update operations_demo.revisions set paused_emails =
      case when p_enabled then array_remove(paused_emails,p_kind)
        when p_kind=any(paused_emails) then paused_emails else array_append(paused_emails,p_kind) end
      where property_id=p_property_id;
  end if;
  return (select jsonb_build_object('paused',paused_emails,'tests',(
    select coalesce(jsonb_object_agg(kind,jsonb_build_object('at',created_at,'status',coalesce(result->>'delivery',result->>'status'))),'{}'::jsonb)
    from (select distinct on (kind) kind,created_at,result from operations_demo.template_tests
          where property_id=p_property_id order by kind,created_at desc) latest))
    from operations_demo.revisions where property_id=p_property_id);
end;
$$;

-- The existing booking event handler still owns all reservation deliveries.
alter function public.record_booking_delivery(uuid,text,text,text,timestamptz) rename to record_reservation_delivery;
create function public.record_booking_delivery(p_property_id uuid, p_id text, p_provider_id text,
  p_delivery text, p_at timestamptz)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  attempt jsonb;
begin
  select result into attempt from operations_demo.template_tests where property_id=p_property_id and id=p_id::uuid for update;
  if not found then
    return public.record_reservation_delivery(p_property_id,p_id,p_provider_id,p_delivery,p_at);
  end if;
  if attempt->>'status'='pending' then return false; end if;
  if p_at is not null and p_delivery in ('delayed','delivered','bounced','failed','suppressed')
     and attempt->>'providerId'=p_provider_id and attempt->>'status'='accepted'
     and coalesce(attempt->>'delivery','delayed')='delayed'
     and (attempt->>'deliveryAt' is null or (attempt->>'deliveryAt')::timestamptz < p_at) then
    update operations_demo.template_tests set result=attempt || jsonb_build_object('delivery',p_delivery,'deliveryAt',p_at)
      where property_id=p_property_id and id=p_id::uuid;
  end if;
  return true;
end;
$$;

create function public.demo_email_candidates(p_property_id uuid)
returns jsonb language sql security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('booking',r.record,'excluded',v.paused_emails || array(
    select c.record->>'kind' from operations_demo.communications c where c.property_id=r.property_id
      and c.reference=r.reference and c.record->>'origin'='automatic' and c.record ? 'kind'
  ))),'[]'::jsonb)
  from operations_demo.reservations r join operations_demo.revisions v using(property_id)
  where r.property_id=p_property_id and r.record ? 'emailScheduleStartedAt'
    and r.record->>'status' in ('pending','expired','confirmed')
    and (r.record->>'checkedOutAt' is null or (r.record->>'checkedOutAt')::timestamptz > now()-interval '48 hours');
$$;

-- Check the current booking again under lock and claim a kind only once before sending.
create function public.claim_demo_email(p_property_id uuid,p_booking jsonb,p_message jsonb)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from operations_demo.revisions where property_id=p_property_id
    and not ((p_message->>'kind')=any(paused_emails)) for update;
  if not found then return false; end if;
  perform 1 from operations_demo.reservations where property_id=p_property_id and reference=p_message->>'reference'
    and guest_id=p_message->>'guestId' and record=p_booking and record ? 'emailScheduleStartedAt' for update;
  if not found then return false; end if;
  insert into operations_demo.communications(property_id,id,record) values(p_property_id,p_message->>'id',p_message)
    on conflict do nothing;
  return found;
end;
$$;

revoke all on function public.demo_template_test(uuid,uuid,text,jsonb),public.demo_email_settings(uuid,text,boolean),
  public.record_booking_delivery(uuid,text,text,text,timestamptz),public.demo_email_candidates(uuid),
  public.claim_demo_email(uuid,jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.demo_template_test(uuid,uuid,text,jsonb),public.demo_email_settings(uuid,text,boolean),
  public.record_booking_delivery(uuid,text,text,text,timestamptz),public.demo_email_candidates(uuid),
  public.claim_demo_email(uuid,jsonb,jsonb) to service_role;
