-- Only the Edge Function can complete a committed, pending test message.
create function public.finish_demo_confirmation(p_property_id uuid, p_id text, p_result jsonb)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(p_result->>'status', '') not in ('accepted','failed','unknown') then return false; end if;
  perform 1 from operations_demo.revisions where property_id = p_property_id for update;
  update operations_demo.communications
  set record = record || jsonb_strip_nulls(jsonb_build_object(
    'status', p_result->>'status', 'providerId', p_result->>'providerId', 'reason', p_result->>'reason'))
  where property_id = p_property_id and id = p_id and record->>'status' = 'pending';
  if not found then return false; end if;
  update operations_demo.revisions set version = version + 1 where property_id = p_property_id;
  return true;
end;
$$;
revoke all on function public.finish_demo_confirmation(uuid,text,jsonb) from public, anon, authenticated;
grant execute on function public.finish_demo_confirmation(uuid,text,jsonb) to service_role;
