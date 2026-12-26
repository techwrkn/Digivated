BEGIN;

-- Use the same active listings and current ledger entries as the all-time board.
CREATE FUNCTION public.digivated_v2_floor_stats()
RETURNS jsonb LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT jsonb_build_object(
    'products', count(*),
    'makers', count(DISTINCT listing.user_id),
    'points', coalesce(sum(score.points), 0),
    'clicks', coalesce(sum(listing.outbound_clicks), 0)
  )
  FROM public.listings listing
  JOIN public.digivated_v2_users maker ON maker.id = listing.user_id
  CROSS JOIN LATERAL (
    SELECT sum(points) AS points
    FROM public.point_ledger
    WHERE listing_id = listing.id AND NOT is_revoked
      AND (expires_at IS NULL OR expires_at > now())
  ) score
  WHERE listing.status = 'active';
$$;

REVOKE ALL ON FUNCTION public.digivated_v2_floor_stats() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.digivated_v2_floor_stats() TO service_role;

COMMIT;
