BEGIN;

CREATE OR REPLACE FUNCTION public.digivated_v2_free_queue()
RETURNS TABLE(release_date date, capacity integer, booked integer)
LANGUAGE sql STABLE SET search_path = '' AS $$
  WITH RECURSIVE schedule AS (
    SELECT (now() AT TIME ZONE 'UTC')::date + 1 AS first_day, 5 AS capacity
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

COMMIT;
