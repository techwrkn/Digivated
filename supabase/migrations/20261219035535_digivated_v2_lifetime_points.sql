BEGIN;

CREATE OR REPLACE FUNCTION public.digivated_v2_board(mode text, category text, product_slug text, page_offset integer)
RETURNS jsonb LANGUAGE sql STABLE SET search_path = '' AS $$
  WITH scores AS (
    SELECT l.id, l.slug, l.name, l.tagline, l.logo_url, l.category_slug, l.created_at,
      l.outbound_clicks, l.rating_avg, l.rating_count, u.is_founding_maker, l.is_dofollow,
      sums.*,
      l.user_id
    FROM public.listings l JOIN public.digivated_v2_users u ON u.id = l.user_id
    CROSS JOIN LATERAL (
      SELECT coalesce(sum(points),0) AS lifetime_points,
        coalesce(sum(points) FILTER (WHERE in_play),0) AS total_points,
        coalesce(sum(points) FILTER (WHERE in_play AND created_at >= date_trunc('day', now(), 'UTC')),0) AS today_points,
        coalesce(sum(points) FILTER (WHERE in_play AND bucket IN ('base','bought','wallet_spend')),0) AS purchased,
        coalesce(sum(points) FILTER (WHERE in_play AND bucket = 'daily_sub'),0) AS subscription,
        coalesce(sum(points) FILTER (WHERE in_play AND bucket = 'badge_bonus'),0) AS badge,
        coalesce(sum(points) FILTER (WHERE in_play AND expires_at IS NOT NULL),0) AS earned,
        coalesce(sum(points) FILTER (WHERE in_play AND expires_at <= now() + interval '7 days'),0) AS expiring_7d_points
      FROM (
        SELECT points, created_at, bucket, expires_at,
          expires_at IS NULL OR expires_at > now() AS in_play
        FROM public.point_ledger
        WHERE listing_id = l.id AND NOT is_revoked
      ) ledger
    ) sums
    WHERE l.status = 'active' AND (category IS NULL OR l.category_slug = category)
  ), ranked AS (
    SELECT *, row_number() OVER (
      ORDER BY CASE WHEN mode = 'today' THEN today_points ELSE total_points END DESC, created_at, id
    ) AS rank
    FROM scores WHERE mode <> 'today' OR today_points > 0
  ), page AS (
    SELECT * FROM ranked WHERE product_slug IS NULL OR slug = product_slug ORDER BY rank LIMIT 60 OFFSET page_offset
  )
  SELECT coalesce(jsonb_agg(to_jsonb(page) ORDER BY rank), '[]'::jsonb) FROM page;
$$;
CREATE OR REPLACE FUNCTION public.digivated_v2_floor_stats()
RETURNS jsonb LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT jsonb_build_object(
    'products', count(*),
    'makers', count(DISTINCT listing.user_id),
    'points', coalesce(sum(score.points), 0),
    'lifetime_points', coalesce(sum(score.lifetime_points), 0),
    'clicks', coalesce(sum(listing.outbound_clicks), 0)
  )
  FROM public.listings listing
  JOIN public.digivated_v2_users maker ON maker.id = listing.user_id
  CROSS JOIN LATERAL (
    SELECT sum(points) AS lifetime_points,
      sum(points) FILTER (WHERE expires_at IS NULL OR expires_at > now()) AS points
    FROM public.point_ledger
    WHERE listing_id = listing.id AND NOT is_revoked
  ) score
  WHERE listing.status = 'active';
$$;

COMMIT;
