-- Raise the free queue from five to ten launches per UTC day. The quote, the daily
-- release and the owner desk each enforce this cap, so change all three together.
BEGIN;

CREATE OR REPLACE FUNCTION public.digivated_v2_free_queue()
RETURNS TABLE(release_date date, capacity integer, booked integer)
LANGUAGE sql STABLE SET search_path = '' AS $$
  WITH RECURSIVE schedule AS (
    SELECT (now() AT TIME ZONE 'UTC')::date + 1 AS first_day, 10 AS capacity
  ), reservations AS (
    -- Listings still queued after their release date use the next day's capacity.
    SELECT greatest(listing.queue_release_date, schedule.first_day) AS day, count(*)::integer AS booked
    FROM public.listings listing CROSS JOIN schedule
    WHERE listing.status = 'queued' AND listing.queue_release_date IS NOT NULL
    GROUP BY 1
  ), days AS (
    SELECT schedule.first_day AS day, schedule.capacity, coalesce(reservations.booked, 0) AS booked
    FROM schedule LEFT JOIN reservations ON reservations.day = schedule.first_day
    UNION ALL
    SELECT days.day + 1, days.capacity, days.booked - days.capacity + coalesce(reservations.booked, 0)
    FROM days LEFT JOIN reservations ON reservations.day = days.day + 1
    WHERE days.booked >= days.capacity
  )
  SELECT days.day, days.capacity, days.booked
  FROM days WHERE days.booked < days.capacity;
$$;

CREATE OR REPLACE FUNCTION public.digivated_v2_release_free_queue()
RETURNS jsonb LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  today date := (now() AT TIME ZONE 'UTC')::date;
  marker text := 'queue:' || today;
  used integer;
  released integer;
BEGIN
  PERFORM pg_advisory_xact_lock(27181216);
  SELECT count(*) INTO used FROM public.digivated_v2_payments
  WHERE source_ref = marker OR starts_with(source_ref, marker || ':');

  WITH ready AS (
    SELECT id FROM public.listings
    WHERE status = 'queued' AND queue_release_date <= today
      AND NOT EXISTS (
        SELECT 1 FROM public.digivated_v2_checkout checkout
        WHERE checkout.listing_id = listings.id AND checkout.kind = 'instant_launch' AND checkout.expires_at > now()
      )
    ORDER BY queue_release_date, created_at, id
    LIMIT greatest(0, 10 - used)
  ), launched AS (
    UPDATE public.listings listing
    SET status = 'active', launched_at = now(), queue_release_date = NULL,
      free_expires_at = now() + interval '30 days'
    FROM ready WHERE listing.id = ready.id
    RETURNING listing.id
  )
  INSERT INTO public.digivated_v2_payments(source_ref)
  SELECT marker || ':' || id FROM launched;
  GET DIAGNOSTICS released = ROW_COUNT;
  RETURN jsonb_build_object('ok', true, 'released', released);
END;
$$;

create or replace function public.owner_listing_change(target uuid, expected jsonb, command_name text, desired date default null) returns jsonb language plpgsql security definer set search_path='' as $$
declare
 l public.listings;
 h public.owner_listing_history;
 next_state public.listing_status;
 next_day date;
 today date:=(now() at time zone 'UTC')::date;
begin
 perform pg_advisory_xact_lock(27181216);
 select * into l from public.listings where id=target for update;
 if not found or expected is null or not (to_jsonb(l) @> expected) then raise exception 'Listing changed. Refresh and try again.'; end if;
 if exists(select from public.digivated_v2_checkout c where c.listing_id=target and c.expires_at>now() and not exists(select from public.digivated_v2_payments p where p.checkout_id=c.id)) then raise exception 'An open checkout must finish or expire first.'; end if;
 if command_name='remove' and l.status<>'deleted' then next_state:='deleted';
 elsif command_name='pause' and l.status in ('active','queued') then next_state:='paused';
 elsif command_name='schedule' and l.status='queued' then
   if desired is null or desired<=today or desired>today+365 or (select count(*) from public.listings where status='queued' and queue_release_date=desired and id<>target)>=10 then raise exception 'Choose a future UTC day with an open spot.'; end if;
   next_state:='queued'; next_day:=desired;
 elsif command_name='restore' then
   select * into h from public.owner_listing_history where listing_id=target order by id desc limit 1;
   if not found or not ((l.status='deleted' and h.command='remove') or (l.status='paused' and h.command='pause')) then raise exception 'Only owner removals and pauses can be restored.'; end if;
   next_state:=h.previous_status;
   if next_state in ('active','queued') and not l.is_paid then
     if l.extra_project or (select count(*) from public.listings where user_id=l.user_id and status in ('queued','active'))>=3 then raise exception 'The maker has no free spots available.'; end if;
     if l.free_expires_at<=now() then raise exception 'The free listing has expired.'; end if;
   end if;
   if next_state='queued' then select release_date into next_day from public.digivated_v2_free_queue(); end if;
 else raise exception 'Action unavailable for this listing.'; end if;
 insert into public.owner_listing_history(listing_id,command,previous_status,previous_date) values(target,command_name,l.status,l.queue_release_date);
 if next_state='paused' and command_name='restore' then
   insert into public.owner_listing_history(listing_id,command,previous_status,previous_date)
   select listing_id,command,previous_status,previous_date from public.owner_listing_history where listing_id=target and id<h.id and command='pause' order by id desc limit 1;
 end if;
 update public.listings set status=next_state,queue_release_date=next_day where id=target;
 return jsonb_build_object('status',next_state,'date',next_day);
end $$;

COMMIT;
