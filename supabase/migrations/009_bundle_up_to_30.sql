-- =============================================================================
-- Migration 009: Corporate Bundle, a discount for every full group of seats
-- Run ONCE in the Supabase SQL Editor, after 008_checkin_history.sql.
-- Changes ONLY reserve_seats. No tables, columns, settings or other functions.
-- - While the bundle is on, every FULL group of group_size seats gets
--   (price_per_seat - group_price_per_seat) x group_size off; seats beyond a
--   full group pay the regular price. 006 discounted exactly group_size seats.
--   With 1000 / 10 / 950 that is 500 off every 10 seats:
--   9 = 9,000 · 10 = 9,500 · 11 = 10,500 · 15 = 14,500 · 20 = 19,000 · 30 = 28,500.
-- - bookings.price_per_seat now always stores the regular price, and amount
--   the discounted total (006 stored 950 for a bundle). The site shows the
--   difference as the bundle discount.
-- - A booking without the discount may have at most 10 seats
--   (v_regular_max). So with the bundle off (group_size empty), 11+ seats
--   are refused even if max_seats is higher. Same 'invalid_seat_count' error.
--   The site uses the same 10 (MAX_SEATS in lib/event-config.ts); change both
--   together.
-- - max_seats stays the overall limit. 009 does NOT change it.
-- - Same 10 inputs, same result and same error messages as 006, so it is
--   replaced in place (no drop) and its grants stay; they are restated below.
-- - Existing bookings are not touched (their amount and price_per_seat stay).
-- - Safe to run twice.
-- Order: deploy the site FIRST (its emails show both the old 10 x 950 and the
-- new discount), then run 009, then raise max_seats to 30 with the UPDATE at
-- the bottom (this migration does not run it).
-- =============================================================================

begin;

create or replace function public.reserve_seats(
  p_seat_ids        text[],
  p_full_name       text,
  p_contact         text,
  p_email           text,
  p_organization    text,
  p_notes           text,
  p_screenshot_path text,
  p_payment_ref     text,
  p_payer_name      text,
  p_food_allergies  text default null
)
returns table (reference_code text, seat_ids text[], amount numeric)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_settings   public.event_settings;
  v_seats      text[];
  v_found      int;
  v_unavail    text[];
  v_code       text;
  v_alphabet   constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v_booking_id uuid;
  v_price      numeric;
  v_amount     numeric;
  v_ref        text;
  v_allergies  text;
  v_bundle     boolean;
  v_discount   numeric;
  v_regular_max constant int := 10;  -- same as MAX_SEATS in lib/event-config.ts
  i            int;
begin
  select * into v_settings from public.event_settings where id = 1;
  if not v_settings.bookings_open then
    raise exception using message = 'bookings_closed';
  end if;

  select coalesce(array_agg(distinct s order by s), '{}')
    into v_seats
    from unnest(p_seat_ids) as s;

  if cardinality(v_seats) < 1 or cardinality(v_seats) > v_settings.max_seats then
    raise exception using message = 'invalid_seat_count';
  end if;

  -- Corporate Bundle: at least one full group of group_size seats, while the bundle is on
  v_bundle := coalesce(v_settings.group_size is not null
                       and v_settings.group_price_per_seat is not null
                       and cardinality(v_seats) >= v_settings.group_size, false);

  -- A booking without the bundle discount has at most v_regular_max seats
  -- (so with the bundle off, 11+ seats are refused whatever max_seats says)
  if not v_bundle and cardinality(v_seats) > v_regular_max then
    raise exception using message = 'invalid_seat_count';
  end if;

  if coalesce(btrim(p_full_name), '') = ''
     or coalesce(btrim(p_contact), '') = ''
     or coalesce(btrim(p_email), '') = '' then
    raise exception using message = 'missing_details';
  end if;

  if btrim(p_email) !~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception using message = 'invalid_email';
  end if;

  -- food allergies: spaces, tabs and line breaks trimmed; empty means none (null)
  v_allergies := nullif(btrim(coalesce(p_food_allergies, ''), E' \t\r\n'), '');

  if length(p_full_name) > 120 or length(p_contact) > 120 or length(p_email) > 200
     or length(coalesce(p_organization, '')) > 200 or length(coalesce(p_notes, '')) > 1000
     or length(coalesce(p_payer_name, '')) > 120
     or char_length(coalesce(v_allergies, '')) > 200 then
    raise exception using message = 'missing_details', detail = 'too_long';
  end if;

  -- payment reference: letters, digits and dashes; spaces removed; 6–40 chars
  v_ref := upper(regexp_replace(coalesce(p_payment_ref, ''), '\s', '', 'g'));
  if v_ref !~ '^[A-Z0-9-]{6,40}$' then
    raise exception using message = 'invalid_payment_ref';
  end if;
  if exists (select 1 from public.bookings b where b.payment_ref = v_ref) then
    raise exception using message = 'payment_ref_used';
  end if;

  if p_screenshot_path is null
     or p_screenshot_path not like 'pending/%'
     or not exists (
       select 1 from storage.objects
       where bucket_id = 'payment-screenshots' and name = p_screenshot_path)
     or exists (
       select 1 from public.bookings where screenshot_path = p_screenshot_path) then
    raise exception using message = 'missing_screenshot';
  end if;

  perform 1 from public.seats where id = any (v_seats) for update;

  select count(*) into v_found from public.seats where id = any (v_seats);
  if v_found <> cardinality(v_seats) then
    raise exception using message = 'invalid_seats';
  end if;

  select coalesce(array_agg(id order by id), '{}') into v_unavail
    from public.seats
   where id = any (v_seats) and status <> 'available';
  if cardinality(v_unavail) > 0 then
    raise exception using message = 'seats_unavailable',
                          detail  = array_to_string(v_unavail, ',');
  end if;

  loop
    v_code := 'W4W-DD-';
    for i in 1..4 loop
      v_code := v_code || substr(v_alphabet, 1 + floor(random() * length(v_alphabet))::int, 1);
    end loop;
    exit when not exists (select 1 from public.bookings b where b.reference_code = v_code);
  end loop;

  -- price_per_seat is always the regular price. Corporate Bundle (see v_bundle):
  -- (price_per_seat - group_price_per_seat) x group_size off every full group.
  v_price := v_settings.price_per_seat;
  v_discount := case when v_bundle
                     then (v_settings.price_per_seat - v_settings.group_price_per_seat)
                          * v_settings.group_size
                          * (cardinality(v_seats) / v_settings.group_size)
                     else 0 end;
  v_amount := case when v_price is null then null
                   else v_price * cardinality(v_seats) - v_discount end;

  begin
    insert into public.bookings (
      reference_code, full_name, contact, email, organization, notes,
      seat_ids, seat_count, price_per_seat, amount, screenshot_path,
      payment_ref, payer_name, food_allergies)
    values (
      v_code, btrim(p_full_name), btrim(p_contact), lower(btrim(p_email)),
      nullif(btrim(p_organization), ''), nullif(btrim(p_notes), ''),
      v_seats, cardinality(v_seats), v_price, v_amount,
      p_screenshot_path, v_ref, nullif(btrim(p_payer_name), ''), v_allergies)
    returning id into v_booking_id;
  exception when unique_violation then
    -- two people submitted the same reference at the same moment
    raise exception using message = 'payment_ref_used';
  end;

  update public.seats
     set status = 'reserved', updated_at = now()
   where id = any (v_seats);

  return query select v_code, v_seats, v_amount;
end;
$$;

revoke all on function public.reserve_seats(text[], text, text, text, text, text, text, text, text, text) from public;
grant execute on function public.reserve_seats(text[], text, text, text, text, text, text, text, text, text) to anon, authenticated;

commit;

-- check: should show reserve_seats with 10 inputs, the discount per full
-- group, and the regular cap
select 'reserve_seats inputs: ' || pronargs
       || ' · discount per full group: ' || (prosrc like '%v_discount%')::text
       || ' · regular cap: ' || (prosrc like '%v_regular_max%')::text as result
from pg_proc
where proname = 'reserve_seats' and pronamespace = 'public'::regnamespace;

-- -----------------------------------------------------------------------------
-- AFTER the new site is live AND 009 has been run (NOT run by this migration):
-- allow bundle bookings of up to 30 seats.
--   update public.event_settings set max_seats = 30, updated_at = now() where id = 1;
-- Back to 10 (before reverting the site, or when the bundle is switched off):
--   update public.event_settings set max_seats = 10, updated_at = now() where id = 1;
-- -----------------------------------------------------------------------------
