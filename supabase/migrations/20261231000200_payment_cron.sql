-- Standalone PostgreSQL tests have no hosted scheduler or Vault.
do $$
begin
  if to_regnamespace('cron') is not null then
    perform cron.schedule('fedenia-payment-reconciliation','* * * * *',$job$
      select net.http_post(
        url:=endpoint.decrypted_secret||'/functions/v1/payment-reconciliation',
        headers:=jsonb_build_object('Authorization','Bearer '||token.decrypted_secret,'Content-Type','application/json'),
        body:='{}'::jsonb,timeout_milliseconds:=55000)
      from vault.decrypted_secrets endpoint,vault.decrypted_secrets token
      where endpoint.name='fedenia_booking_url' and token.name='fedenia_payment_schedule_key';
    $job$);
  end if;
end $$;
