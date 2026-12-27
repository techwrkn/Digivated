-- A maker with several queued projects gets one free launch per UTC day. The next
-- project takes the earliest later day with room, so other makers keep their places.
-- Dates already assigned stay as they are, and the owner desk can still pick any open day.
BEGIN;

DROP FUNCTION public.digivated_v2_free_queue();
-- Without a maker this is the public quote: the first day with an open spot.
CREATE FUNCTION public.digivated_v2_free_queue(maker uuid DEFAULT NULL)
RETURNS TABLE(release_date date, capacity integer, booked integer)
LANGUAGE sql STABLE SET search_path = '' AS $$
  WITH RECURSIVE schedule AS (
    SELECT (now() AT TIME ZONE 'UTC')::date + 1 AS first_day, 10 AS capacity
  ), reservations AS (
    -- Listings still queued after their release date use the next day's capacity.
    SELECT greatest(listing.queue_release_date, schedule.first_day) AS day, count(*)::integer AS booked,
      coalesce(bool_or(listing.user_id = maker), false) AS taken
    FROM public.listings listing CROSS JOIN schedule
    WHERE listing.status = 'queued' AND listing.queue_release_date IS NOT NULL
    GROUP BY 1
  ), days AS (
    SELECT schedule.first_day AS day, schedule.capacity, coalesce(reservations.booked, 0) AS booked,
      coalesce(reservations.taken, false) AS taken
    FROM schedule LEFT JOIN reservations ON reservations.day = schedule.first_day
    UNION ALL
    SELECT days.day + 1, days.capacity, greatest(days.booked - days.capacity, 0) + coalesce(reservations.booked, 0),
      coalesce(reservations.taken, false)
    FROM days LEFT JOIN reservations ON reservations.day = days.day + 1
    WHERE days.booked >= days.capacity OR days.taken
  )
  SELECT days.day, days.capacity, days.booked
  FROM days WHERE days.booked < days.capacity AND NOT days.taken;
$$;

DROP FUNCTION public.digivated_v2_launch_quote();
CREATE FUNCTION public.digivated_v2_launch_quote(maker uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE sql STABLE SET search_path = '' AS $$
  WITH projected_scores AS (
    SELECT coalesce(sum(pl.points), 0) AS points
    FROM public.listings l
    LEFT JOIN public.point_ledger pl ON pl.listing_id = l.id AND NOT pl.is_revoked
      AND (pl.expires_at IS NULL OR pl.expires_at > now())
    WHERE l.status = 'active'
    GROUP BY l.id
  )
  SELECT jsonb_build_object(
    'date', (SELECT release_date FROM public.digivated_v2_free_queue(maker)),
    'capacity', (SELECT capacity FROM public.digivated_v2_free_queue(maker)),
    'booked', (SELECT booked FROM public.digivated_v2_free_queue(maker)),
    'instantRank', 1 + count(*) FILTER (WHERE points >= 10)
  )
  FROM projected_scores;
$$;

REVOKE ALL ON FUNCTION public.digivated_v2_free_queue(uuid), public.digivated_v2_launch_quote(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.digivated_v2_free_queue(uuid), public.digivated_v2_launch_quote(uuid) TO service_role;

-- New submissions and owner restores both ask for that maker's own next day.
DO $migration$
DECLARE
  f record;
  src text;
  old_call text := 'public.digivated_v2_free_queue()';
BEGIN
  FOR f IN SELECT * FROM (VALUES
    ('public.digivated_v2_assign_free_date()'::regprocedure, 'public.digivated_v2_free_queue(NEW.user_id)'),
    ('public.owner_listing_change(uuid,jsonb,text,date)'::regprocedure, 'public.digivated_v2_free_queue(l.user_id)')
  ) v(fn, new_call) LOOP
    src := pg_get_functiondef(f.fn);
    IF length(src) - length(replace(src, old_call, '')) <> length(old_call) THEN RAISE EXCEPTION 'Check %', f.fn; END IF;
    EXECUTE replace(src, old_call, f.new_call);
  END LOOP;
END $migration$;

COMMIT;
