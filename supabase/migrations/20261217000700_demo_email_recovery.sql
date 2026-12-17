-- Keep each rejected attempt visible. Only the current attempt holds the scheduling slot.
alter table operations_demo.communications
  add column attempt_no smallint not null default 1 check (attempt_no between 1 and 3),
  add column claimed_at timestamptz not null default now(),
  add column retry_at timestamptz,
  add column superseded boolean not null default false;

drop index operations_demo.one_automatic_message_per_kind;
create unique index one_automatic_message_per_kind on operations_demo.communications
  (property_id, reference, (coalesce(record->>'kind','confirmation')))
  where record->>'origin' = 'automatic' and record->>'kind' is distinct from 'update' and not superseded;

-- A lost RPC response can be retried without changing the revision twice.
create or replace function public.finish_demo_confirmation(p_property_id uuid, p_id text, p_result jsonb)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  outcome jsonb := jsonb_strip_nulls(jsonb_build_object(
    'status', p_result->>'status', 'providerId', p_result->>'providerId', 'reason', p_result->>'reason'));
begin
  if coalesce(p_result->>'status', '') not in ('accepted','failed','unknown') then return false; end if;
  perform 1 from operations_demo.revisions where property_id = p_property_id for update;
  update operations_demo.communications
  set record = record || outcome,
      retry_at = case when p_result->>'status'='failed' and p_result->'retryable'='true'::jsonb
        and record->>'kind' in ('pending','reminder','expired','upcoming','arrival','thanks','review')
        and attempt_no < 3 then now() + attempt_no * interval '5 minutes' end
  where property_id = p_property_id and id = p_id and record->>'status' = 'pending';
  if not found then
    return exists(select 1 from operations_demo.communications
      where property_id=p_property_id and id=p_id and record @> outcome);
  end if;
  update operations_demo.revisions set version = version + 1 where property_id = p_property_id;
  return true;
end;
$$;

create or replace function public.demo_email_candidates(p_property_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  -- A worker may have crashed after sending. Never reopen this slot without proof of rejection.
  update operations_demo.communications
    set record=record || '{"status":"unknown","reason":"No send result. Check Resend before retrying."}'::jsonb
    where property_id=p_property_id and record->>'status'='pending' and claimed_at < now()-interval '10 minutes';

  return (select coalesce(jsonb_agg(jsonb_build_object('booking',r.record,'excluded',v.paused_emails || array(
    select c.record->>'kind' from operations_demo.communications c where c.property_id=r.property_id
      and c.reference=r.reference and c.record->>'origin'='automatic' and c.record ? 'kind'
      and not c.superseded and (c.retry_at is null or c.retry_at > now())
      and not (c.record->>'status'='skipped' and c.record->>'recipient' is distinct from trim(r.record#>>'{guest,email}'))
  ))),'[]'::jsonb)
  from operations_demo.reservations r join operations_demo.revisions v using(property_id)
  where r.property_id=p_property_id and r.record ? 'emailScheduleStartedAt'
    and r.record->>'status' in ('pending','expired','confirmed')
    and (r.record->>'checkedOutAt' is null or (r.record->>'checkedOutAt')::timestamptz > now()-interval '48 hours'));
end;
$$;

create or replace function public.claim_demo_email(p_property_id uuid,p_booking jsonb,p_message jsonb)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  next_attempt smallint;
begin
  perform 1 from operations_demo.revisions where property_id=p_property_id
    and not ((p_message->>'kind')=any(paused_emails)) for update;
  if not found then return false; end if;
  perform 1 from operations_demo.reservations where property_id=p_property_id and reference=p_message->>'reference'
    and guest_id=p_message->>'guestId' and record=p_booking and record ? 'emailScheduleStartedAt' for update;
  if not found then return false; end if;
  if p_message->>'status'='pending' then
    update operations_demo.communications set superseded=true
    where property_id=p_property_id and reference=p_message->>'reference'
      and record->>'origin'='automatic' and record->>'kind'=p_message->>'kind' and not superseded
      and ((record->>'status'='failed' and retry_at <= now() and attempt_no < 3)
        or (record->>'status'='skipped' and record->>'recipient' is distinct from p_message->>'recipient'))
    returning case when record->>'status'='skipped' then 1 else attempt_no+1 end into next_attempt;
  end if;
  insert into operations_demo.communications(property_id,id,record,attempt_no)
    values(p_property_id,p_message->>'id',p_message,coalesce(next_attempt,1));
  return true;
exception when unique_violation then
  -- Roll back the superseded flag too if the claim collided.
  return false;
end;
$$;

-- The verified webhook has both the random attempt tag and the provider ID. It may
-- arrive before the send response is saved, or be the only proof of acceptance.
create or replace function public.record_reservation_delivery(p_property_id uuid, p_id text, p_provider_id text,
  p_delivery text, p_at timestamptz)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  message jsonb;
begin
  if p_at is null or p_delivery is null or p_delivery not in ('delayed','delivered','bounced','failed','suppressed')
    or nullif(p_provider_id,'') is null then return false; end if;
  -- Use the normal finish path for an early event so the sender and the
  -- dashboard still agree on the revision after a concurrent callback.
  if exists(select 1 from operations_demo.communications where property_id=p_property_id and id=p_id
            and record->>'status'='pending' and record->>'testRecipient' is not null) then
    perform public.finish_demo_confirmation(p_property_id,p_id,
      jsonb_build_object('status','accepted','providerId',p_provider_id));
  end if;
  select record into message from operations_demo.communications
    where property_id = p_property_id and id = p_id for update;
  if not found then return true; end if;
  if message->>'status'='unknown' and message->>'testRecipient' is not null
     and message->>'providerId' is null then
    message := (message - 'reason') || jsonb_build_object('status','accepted','providerId',p_provider_id);
  end if;
  if message->>'status' = 'pending' then return false; end if;
  if message->>'status' is distinct from 'accepted' or message->>'providerId' is distinct from p_provider_id
    then return true; end if;
  if message->>'delivery' in ('delivered','bounced','failed','suppressed')
    or (message->>'deliveryAt')::timestamptz >= p_at then return true; end if;
  update operations_demo.communications
    set record = message || jsonb_build_object('delivery',p_delivery,'deliveryAt',p_at)
    where property_id = p_property_id and id = p_id;
  return true;
end;
$$;
