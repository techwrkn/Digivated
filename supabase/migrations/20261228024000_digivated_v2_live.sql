BEGIN;

-- The live dock: six short lists and the totals under them, read in one trip.
-- Every number follows the same rules as the board: active listings, points that still count, UTC days.
CREATE FUNCTION public.digivated_v2_live()
RETURNS jsonb LANGUAGE sql STABLE SET search_path = '' AS $$
  WITH live AS (
    SELECT id, slug, name, logo_url, launched_at, created_at
    FROM public.listings WHERE status = 'active'
  ), ledger AS (
    SELECT live.*, p.bucket, p.points, p.expires_at, p.created_at AS landed_at
    FROM live JOIN public.point_ledger p ON p.listing_id = live.id
    WHERE NOT p.is_revoked AND (p.expires_at IS NULL OR p.expires_at > now())
  ), activity AS (
    -- The same kind of point for the same product on one day is one line, not many.
    SELECT slug, name, logo_url, bucket, sum(points) AS value, max(landed_at) AS at
    FROM ledger GROUP BY id, slug, name, logo_url, bucket, date_trunc('day', landed_at, 'UTC')
    ORDER BY at DESC, slug LIMIT 6
  ), today AS (
    SELECT slug, name, logo_url, sum(points) AS value, created_at, id
    FROM ledger WHERE landed_at >= date_trunc('day', now(), 'UTC')
    GROUP BY id, slug, name, logo_url, created_at
    ORDER BY value DESC, created_at, id LIMIT 6
  ), fresh AS (
    SELECT slug, name, logo_url, launched_at AS at
    FROM live WHERE launched_at IS NOT NULL
    ORDER BY launched_at DESC, slug LIMIT 6
  ), upvoted AS (
    SELECT slug, name, logo_url, sum(points) AS value, created_at, id
    FROM ledger WHERE bucket = 'upvote'
    GROUP BY id, slug, name, logo_url, created_at
    ORDER BY value DESC, created_at, id LIMIT 6
  ), clicked AS (
    SELECT live.slug, live.name, live.logo_url, sum(c.clicks) AS value, live.created_at, live.id
    FROM live JOIN public.digivated_v2_daily_clicks c ON c.listing_id = live.id
    WHERE c.clicks > 0 AND c.click_date > (now() AT TIME ZONE 'UTC')::date - 30
    GROUP BY live.id, live.slug, live.name, live.logo_url, live.created_at
    ORDER BY value DESC, live.created_at, live.id LIMIT 6
  ), expiring AS (
    -- Each product's next expiry day, and how many points go on that day.
    SELECT slug, name, logo_url, value, at FROM (
      SELECT slug, name, logo_url, sum(points) AS value, min(expires_at) AS at,
        row_number() OVER (PARTITION BY id ORDER BY min(expires_at)) AS nth
      FROM ledger WHERE expires_at <= now() + interval '30 days'
      GROUP BY id, slug, name, logo_url, date_trunc('day', expires_at, 'UTC')
    ) days WHERE nth = 1
    ORDER BY at, value DESC, slug LIMIT 6
  )
  SELECT jsonb_build_object(
    'activity', coalesce((SELECT jsonb_agg(to_jsonb(activity) ORDER BY at DESC, slug) FROM activity), '[]'),
    'today', coalesce((SELECT jsonb_agg(to_jsonb(today) - 'id' - 'created_at' ORDER BY value DESC, created_at, id) FROM today), '[]'),
    'fresh', coalesce((SELECT jsonb_agg(to_jsonb(fresh) ORDER BY at DESC, slug) FROM fresh), '[]'),
    'fresh_today', (SELECT count(*) FROM live WHERE launched_at >= date_trunc('day', now(), 'UTC')),
    'upvoted', coalesce((SELECT jsonb_agg(to_jsonb(upvoted) - 'id' - 'created_at' ORDER BY value DESC, created_at, id) FROM upvoted), '[]'),
    'clicked', coalesce((SELECT jsonb_agg(to_jsonb(clicked) - 'id' - 'created_at' ORDER BY value DESC, created_at, id) FROM clicked), '[]'),
    'expiring', coalesce((SELECT jsonb_agg(to_jsonb(expiring) ORDER BY at, value DESC, slug) FROM expiring), '[]'),
    'products', (SELECT count(*) FROM live),
    'clicks', (SELECT coalesce(sum(outbound_clicks), 0) FROM public.listings WHERE status = 'active')
  );
$$;

REVOKE ALL ON FUNCTION public.digivated_v2_live() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.digivated_v2_live() TO service_role;

COMMIT;
