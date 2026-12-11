begin;

alter table public.staff_invitations
  drop constraint staff_invitations_status_check,
  add constraint staff_invitations_status_check check (status in ('unsent', 'accepted', 'cancelled'));

alter table public.staff_access_audit
  drop constraint staff_access_audit_action_check,
  add constraint staff_access_audit_action_check check (action in (
    'save_invitation', 'cancel_invitation', 'change_role', 'set_access', 'create_staff_account',
    'save_staff_role', 'accept_invitation'
  ));

create function operations_private.keep_accepted_staff_invitation()
returns trigger
language plpgsql security invoker set search_path = ''
as $$
begin
  raise sqlstate 'PT409' using message = 'This invitation has already been accepted. Manage access on the employee account.';
end;
$$;

create trigger keep_accepted_staff_invitation before update of status on public.staff_invitations
for each row when (old.status = 'accepted' and new.status <> old.status)
execute function operations_private.keep_accepted_staff_invitation();

create function operations_private.pending_staff_invitation(p_property_id uuid)
returns uuid
language sql stable security invoker set search_path = ''
as $$
  select i.id
  from auth.users u
  join public.staff_invitations i on i.email = lower(btrim(u.email))
  where u.id = (select auth.uid())
    and not u.is_anonymous
    and u.email_confirmed_at is not null
    and u.invited_at >= i.created_at
    and i.property_id = p_property_id
    and i.status = 'unsent'
    and not exists (
      select 1 from public.staff_memberships m
      where m.user_id = u.id and m.property_id = p_property_id
    );
$$;

create function public.can_complete_staff_onboarding(p_property_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select operations_private.pending_staff_invitation(p_property_id) is not null;
$$;

create function public.complete_staff_onboarding(p_property_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  invited_user_id uuid := auth.uid();
  invitation public.staff_invitations%rowtype;
begin
  -- Serialize with the Team RPC so cancellation and activation cannot cross.
  perform pg_advisory_xact_lock(hashtextextended(p_property_id::text, 0));

  select * into invitation from public.staff_invitations
  where id = operations_private.pending_staff_invitation(p_property_id);
  if not found then
    raise sqlstate 'PT403' using message = 'A pending staff invitation is required.';
  end if;

  if not exists (
    select 1 from auth.users
    where id = invited_user_id
      and coalesce(encrypted_password, '') <> ''
      and jsonb_typeof(raw_user_meta_data -> 'full_name') = 'string'
      and char_length(btrim(raw_user_meta_data ->> 'full_name')) between 1 and 120
  ) then
    raise sqlstate 'PT400' using message = 'Set your full name and password before activating staff access.';
  end if;

  insert into public.staff_memberships (user_id, property_id, role, is_active)
  values (invited_user_id, p_property_id, invitation.role, true);

  update public.staff_invitations set status = 'accepted' where id = invitation.id;
  insert into public.staff_access_audit (property_id, actor_user_id, action, target_id, after_state)
  values (p_property_id, invited_user_id, 'accept_invitation', invitation.id,
    jsonb_build_object('role', invitation.role, 'status', 'accepted'));
end;
$$;

revoke all on function operations_private.pending_staff_invitation(uuid) from public, anon, authenticated, service_role;
revoke all on function operations_private.keep_accepted_staff_invitation() from public, anon, authenticated, service_role;
revoke all on function public.can_complete_staff_onboarding(uuid), public.complete_staff_onboarding(uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.can_complete_staff_onboarding(uuid), public.complete_staff_onboarding(uuid) to authenticated;

commit;
