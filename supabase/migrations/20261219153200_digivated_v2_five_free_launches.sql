BEGIN;

CREATE FUNCTION public.digivated_v2_free_queue()
RETURNS TABLE(release_date date, capacity integer, booked integer)
LANGUAGE sql STABLE SET search_path = '' AS $$
  WITH last_day AS (
    SELECT greatest(max(queue_release_date), (now() AT TIME ZONE 'UTC')::date + 1) AS date
    FROM public.listings
    WHERE status = 'queued'
  ), daily AS (
    SELECT last_day.date, count(listing.id)::integer AS booked
    FROM last_day LEFT JOIN public.listings listing
      ON listing.status = 'queued' AND listing.queue_release_date = last_day.date
    GROUP BY last_day.date
  )
  SELECT CASE WHEN booked >= 5 THEN date + 1 ELSE date END,
    5, CASE WHEN booked >= 5 THEN 0 ELSE booked END
  FROM daily;
$$;

CREATE FUNCTION public.digivated_v2_assign_free_date()
RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NEW.status = 'queued' THEN
    PERFORM pg_advisory_xact_lock(27181216);
    SELECT release_date INTO NEW.queue_release_date FROM public.digivated_v2_free_queue();
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER assign_free_date BEFORE INSERT ON public.listings
FOR EACH ROW EXECUTE FUNCTION public.digivated_v2_assign_free_date();

CREATE OR REPLACE FUNCTION public.digivated_v2_launch_quote()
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
    'date', (SELECT release_date FROM public.digivated_v2_free_queue()),
    'capacity', (SELECT capacity FROM public.digivated_v2_free_queue()),
    'booked', (SELECT booked FROM public.digivated_v2_free_queue()),
    'instantRank', 1 + count(*) FILTER (WHERE points >= 10)
  )
  FROM projected_scores;
$$;

CREATE FUNCTION public.digivated_v2_release_free_queue()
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
    LIMIT greatest(0, 5 - used)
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

-- Keep the existing action entry point working through deployment and retries.
ALTER FUNCTION public.digivated_v2_action(text, uuid, jsonb) RENAME TO digivated_v2_transaction;
CREATE FUNCTION public.digivated_v2_action(operation text, actor uuid, input jsonb)
RETURNS jsonb LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF operation = 'release-queue' THEN
    RETURN public.digivated_v2_release_free_queue();
  END IF;
  RETURN public.digivated_v2_transaction(operation, actor, input);
END;
$$;

REVOKE ALL ON FUNCTION public.digivated_v2_free_queue(), public.digivated_v2_assign_free_date(),
  public.digivated_v2_release_free_queue(), public.digivated_v2_action(text, uuid, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.digivated_v2_free_queue(), public.digivated_v2_assign_free_date(),
  public.digivated_v2_release_free_queue(), public.digivated_v2_action(text, uuid, jsonb) TO service_role;

COMMIT;
