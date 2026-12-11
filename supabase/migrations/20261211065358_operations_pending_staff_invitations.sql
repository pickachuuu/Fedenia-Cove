begin;

-- The Team Edge Function checks property membership and team.view before reading.
-- Use the view owner's access to Auth and grant reads only to the service role.
create view public.pending_staff_invitations as
select
  invitation.id,
  invitation.property_id,
  invitation.email,
  invitation.role,
  invitation.created_at,
  invited_user.invited_at as sent_at,
  case
    when invited_user.email_confirmed_at is not null then 'setup_started'
    when invited_user.invited_at is not null then 'email_sent'
    else 'not_sent'
  end as status
from public.staff_invitations invitation
left join lateral (
  select account.invited_at, account.email_confirmed_at
  from auth.users account
  where lower(btrim(account.email)) = invitation.email
    and account.invited_at >= invitation.created_at
    and not account.is_anonymous
    and not account.is_sso_user
    and account.deleted_at is null
  order by account.invited_at desc, account.id
  limit 1
) invited_user on true
where invitation.status = 'unsent';

revoke all on public.pending_staff_invitations from public, anon, authenticated, service_role;
grant select on public.pending_staff_invitations to service_role;

commit;
