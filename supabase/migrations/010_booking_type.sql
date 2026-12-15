-- =============================================================================
-- Migration 010: booking type (Paid / Sponsored), for the admin's reports
-- Run ONCE in the Supabase SQL Editor, after 009_bundle_up_to_30.sql.
-- Adds only. reserve_seats, approve_booking, reject_booking, check-in and the
-- emails are NOT changed.
-- - bookings.booking_type: 'paid' (default), 'sponsored_partner' (Sponsored –
--   Partner/VIP) or 'sponsored_other' (Sponsored – Other). Every existing booking
--   becomes 'paid'; every new booking starts as 'paid' (reserve_seats has no
--   input for it, so guests can't choose it).
-- - bookings.booking_type_set_by / booking_type_set_at: who changed the type last
--   and when (only the last change is kept). Empty until someone changes it.
-- - set_booking_type(booking, type): admins only (not_admin otherwise). Works on
--   waiting and confirmed bookings, not on not-approved ones (booking_rejected).
--   Changes only those three columns: never seats, tickets, status or amounts.
-- - booking_types(): admins only. Every booking's type, with when and by whom it
--   was last changed (admins.label, or their login email when the label is empty).
-- - The Corporate Bundle stays automatic (from the price); this is separate.
-- - Guests can't read or change bookings at all (no grants for anon), as before.
-- - Safe to run twice.
-- =============================================================================

begin;

-- 1. New booking columns (existing rows become 'paid')
alter table public.bookings
  add column if not exists booking_type text not null default 'paid',
  add column if not exists booking_type_set_by uuid,
  add column if not exists booking_type_set_at timestamptz;

alter table public.bookings drop constraint if exists bookings_booking_type_check;
alter table public.bookings add constraint bookings_booking_type_check
  check (booking_type in ('paid', 'sponsored_partner', 'sponsored_other'));

-- 2. Change a booking's type (admins only; one booking, three columns)
create or replace function public.set_booking_type(p_booking_id uuid, p_type text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_status text;
begin
  if not public.is_admin() then
    raise exception using message = 'not_admin';
  end if;
  if p_type is null or p_type not in ('paid', 'sponsored_partner', 'sponsored_other') then
    raise exception using message = 'invalid_type';
  end if;

  select status into v_status from public.bookings where id = p_booking_id for update;
  if not found then
    raise exception using message = 'booking_not_found';
  end if;
  if v_status = 'rejected' then
    raise exception using message = 'booking_rejected';
  end if;

  update public.bookings
     set booking_type = p_type, booking_type_set_by = auth.uid(), booking_type_set_at = now()
   where id = p_booking_id;
end;
$$;

-- 3. Every booking's type, for the admin screens (admins only)
create or replace function public.booking_types()
returns table (
  booking_id    uuid,
  booking_type  text,
  set_at        timestamptz,
  set_by_name   text
)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception using message = 'not_admin';
  end if;
  return query
    select b.id, b.booking_type, b.booking_type_set_at,
           case when b.booking_type_set_by is null then null
                else coalesce(nullif(btrim(a.label), ''), u.email::text, 'another admin') end
      from public.bookings b
      left join public.admins a on a.user_id = b.booking_type_set_by
      left join auth.users u on u.id = b.booking_type_set_by;
end;
$$;

-- 4. Permissions. Supabase lets anon and authenticated run new functions by default
--    (see 007), so revoke anon explicitly. Signed-in users only; the admin check is inside.
revoke all on function public.set_booking_type(uuid, text) from public, anon;
revoke all on function public.booking_types() from public, anon;
grant execute on function public.set_booking_type(uuid, text) to authenticated;
grant execute on function public.booking_types() to authenticated;

commit;

-- check: every booking has a type (all 'paid' right after the first run), and only
-- signed-in users can run the two functions
select booking_type, count(*) as bookings
from public.bookings
group by booking_type;
select p.proname,
       has_function_privilege('anon', p.oid, 'execute') as anon_can_run,
       has_function_privilege('authenticated', p.oid, 'execute') as signed_in_can_run
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public' and p.proname in ('set_booking_type', 'booking_types');
