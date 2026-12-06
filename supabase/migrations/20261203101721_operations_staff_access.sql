begin;

create table public.properties (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  time_zone text not null
);

alter table public.properties enable row level security;
revoke all on table public.properties from public, anon, authenticated;

insert into public.properties (id, name, time_zone)
values ('2bed3d85-16d0-4f2c-a05f-ac03f094f493', 'Fedenia Cove', 'Asia/Manila');

create table public.staff_memberships (
  user_id uuid not null references auth.users (id) on delete cascade,
  property_id uuid not null references public.properties (id),
  role text not null check (role in ('resort_admin', 'reservations_staff')),
  is_active boolean not null default false,
  primary key (user_id, property_id)
);

create index staff_memberships_property_id_idx on public.staff_memberships (property_id);

alter table public.staff_memberships enable row level security;
revoke all on table public.staff_memberships from public, anon, authenticated;
grant select on table public.staff_memberships to authenticated;

create policy "Staff can read their own active memberships"
  on public.staff_memberships
  for select
  to authenticated
  using (
    is_active
    and user_id = (select auth.uid())
    and (select auth.jwt() ->> 'is_anonymous') is distinct from 'true'
  );

commit;
