-- Preserve the original confirmation, including records created before kind existed.
create unique index one_automatic_message_per_kind on operations_demo.communications
  (property_id, reference, (coalesce(record->>'kind','confirmation')))
  where record->>'origin' = 'automatic' and record->>'kind' is distinct from 'update';
drop index operations_demo.one_initial_confirmation;

-- Delivery metadata never changes the booking revision or invalidates an open editor.
create function public.record_booking_delivery(p_property_id uuid, p_id text, p_provider_id text,
  p_delivery text, p_at timestamptz)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  message jsonb;
begin
  if p_at is null or p_delivery is null or p_delivery not in ('delayed','delivered','bounced','failed','suppressed')
    then return false; end if;
  select record into message from operations_demo.communications
    where property_id = p_property_id and id = p_id for update;
  if not found then return true; end if;
  if message->>'status' = 'pending' then return false; end if;
  if message->>'status' is distinct from 'accepted' or message->>'providerId' is distinct from p_provider_id
    or p_provider_id is null then return true; end if;
  if message->>'delivery' in ('delivered','bounced','failed','suppressed')
    or (message->>'deliveryAt')::timestamptz >= p_at then return true; end if;
  update operations_demo.communications
    set record = message || jsonb_build_object('delivery',p_delivery,'deliveryAt',p_at)
    where property_id = p_property_id and id = p_id;
  return true;
end;
$$;
revoke all on function public.record_booking_delivery(uuid,text,text,text,timestamptz) from public, anon, authenticated;
grant execute on function public.record_booking_delivery(uuid,text,text,text,timestamptz) to service_role;
