BEGIN;
CREATE FUNCTION public.digivated_v2_launch_quote()
RETURNS jsonb LANGUAGE sql STABLE SET search_path = '' AS $$
  WITH projected_scores AS (
    SELECT coalesce(sum(pl.points), 0) AS points
    FROM public.listings l
    LEFT JOIN public.point_ledger pl ON pl.listing_id = l.id AND NOT pl.is_revoked
      AND (pl.expires_at IS NULL OR pl.expires_at > now())
    WHERE l.status = 'active'
    GROUP BY l.id
  ), queue AS (
    SELECT coalesce(max(queue_release_date) + 1, (now() AT TIME ZONE 'UTC')::date + 1) AS release_date
    FROM public.listings
    WHERE status = 'queued' AND queue_release_date >= (now() AT TIME ZONE 'UTC')::date + 1
  )
  SELECT jsonb_build_object(
    'date', (SELECT release_date FROM queue),
    'instantRank', 1 + count(*) FILTER (WHERE points >= 10)
  )
  FROM projected_scores;
$$;
REVOKE ALL ON FUNCTION public.digivated_v2_launch_quote() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.digivated_v2_launch_quote() TO service_role;
COMMIT;
