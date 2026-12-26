BEGIN;
CREATE FUNCTION public.digivated_v2_board(mode text, category text, product_slug text, page_offset integer)
RETURNS jsonb LANGUAGE sql STABLE SET search_path = '' AS $$
  WITH scores AS (
    SELECT l.id, l.slug, l.name, l.tagline, l.logo_url, l.category_slug, l.created_at,
      l.outbound_clicks, l.rating_avg, l.rating_count, u.is_founding_maker, l.is_dofollow,
      sums.*,
      l.user_id
    FROM public.listings l JOIN public.digivated_v2_users u ON u.id = l.user_id
    CROSS JOIN LATERAL (
      SELECT coalesce(sum(points),0) AS total_points,
        coalesce(sum(points) FILTER (WHERE created_at >= date_trunc('day', now(), 'UTC')),0) AS today_points,
        coalesce(sum(points) FILTER (WHERE bucket IN ('base','bought','wallet_spend')),0) AS purchased,
        coalesce(sum(points) FILTER (WHERE bucket = 'daily_sub'),0) AS subscription,
        coalesce(sum(points) FILTER (WHERE bucket = 'badge_bonus'),0) AS badge,
        coalesce(sum(points) FILTER (WHERE expires_at IS NOT NULL),0) AS earned,
        coalesce(sum(points) FILTER (WHERE expires_at <= now() + interval '7 days'),0) AS expiring_7d_points
      FROM public.point_ledger
      WHERE listing_id = l.id AND NOT is_revoked AND (expires_at IS NULL OR expires_at > now())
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
REVOKE ALL ON FUNCTION public.digivated_v2_board(text,text,text,integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.digivated_v2_board(text,text,text,integer) TO service_role;
COMMIT;
