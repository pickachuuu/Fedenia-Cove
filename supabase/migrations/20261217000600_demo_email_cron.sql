create extension if not exists pg_cron;
create extension if not exists pg_net;

-- Configure the two Vault entries before enabling delivery. Without them the job does nothing.
select cron.schedule('fedenia-demo-booking-mail','*/5 * * * *',$job$
  select net.http_post(
    url := endpoint.decrypted_secret || '/functions/v1/booking-schedule',
    headers := jsonb_build_object('Authorization','Bearer ' || token.decrypted_secret, 'Content-Type','application/json'),
    body := '{}'::jsonb, timeout_milliseconds := 95000)
  from vault.decrypted_secrets endpoint, vault.decrypted_secrets token
  where endpoint.name='fedenia_booking_url' and token.name='fedenia_booking_schedule_key'
    and exists (select 1 from operations_demo.reservations where record ? 'emailScheduleStartedAt'
      and record->>'status' in ('pending','confirmed','expired'));
$job$);
