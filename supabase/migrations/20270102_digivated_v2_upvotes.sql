BEGIN;

-- One upvote per account and product. Each active upvote is one earned point that lasts
-- as long as the upvote does. Taking it back revokes the ledger row; it is never deleted.
CREATE TABLE public.digivated_v2_upvotes (
  listing_id uuid NOT NULL REFERENCES public.listings(id) ON DELETE RESTRICT,
  user_id uuid NOT NULL,
  visitor_hash text,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (listing_id, user_id)
);
CREATE INDEX ON public.digivated_v2_upvotes (user_id, created_at);
ALTER TABLE public.digivated_v2_upvotes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.digivated_v2_upvotes FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.digivated_v2_upvotes TO service_role;

CREATE FUNCTION public.digivated_v2_upvote(actor uuid, target uuid, wanted boolean, visitor text)
RETURNS jsonb LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  product public.listings%ROWTYPE;
  known boolean;
  reference text := 'upvote:' || target || ':' || actor;
BEGIN
  PERFORM pg_advisory_xact_lock(27181216);
  SELECT * INTO product FROM public.listings WHERE id = target;
  IF actor IS NULL OR wanted IS NULL OR product.id IS NULL OR product.status <> 'active' THEN
    RAISE EXCEPTION 'That product isn’t open for upvotes.' USING ERRCODE = 'P0001';
  END IF;
  SELECT is_active INTO known FROM public.digivated_v2_upvotes WHERE listing_id = target AND user_id = actor;

  IF wanted AND known IS DISTINCT FROM true THEN
    IF product.user_id = actor OR (visitor IS NOT NULL AND EXISTS (
      SELECT 1 FROM public.digivated_v2_user_visitors WHERE user_id = product.user_id AND visitor_hash = visitor
    )) THEN
      RAISE EXCEPTION 'You can’t upvote your own product.' USING ERRCODE = 'P0001';
    END IF;
    IF known IS NULL THEN
      IF (SELECT count(*) FROM public.digivated_v2_upvotes
          WHERE user_id = actor AND created_at >= date_trunc('day', now(), 'UTC')) >= 30 THEN
        RAISE EXCEPTION 'That’s 30 upvotes today. Come back tomorrow for more.' USING ERRCODE = 'P0001';
      END IF;
      IF visitor IS NOT NULL AND (SELECT count(*) FROM public.digivated_v2_upvotes
          WHERE listing_id = target AND visitor_hash = visitor) >= 2 THEN
        RAISE EXCEPTION 'This product already has upvotes from your network.' USING ERRCODE = 'P0001';
      END IF;
      INSERT INTO public.digivated_v2_upvotes(listing_id, user_id, visitor_hash) VALUES (target, actor, visitor);
      PERFORM public.digivated_v2_points(target, 'upvote', 1, 0, reference);
    ELSE
      -- The original date stays, so toggling never adds a second point to Today.
      UPDATE public.digivated_v2_upvotes SET is_active = true WHERE listing_id = target AND user_id = actor;
      UPDATE public.point_ledger SET is_revoked = false WHERE source_ref = reference;
      PERFORM public.recalculate_listing_scores(target);
    END IF;
  ELSIF NOT wanted AND known THEN
    UPDATE public.digivated_v2_upvotes SET is_active = false WHERE listing_id = target AND user_id = actor;
    UPDATE public.point_ledger SET is_revoked = true WHERE source_ref = reference;
    PERFORM public.recalculate_listing_scores(target);
  END IF;

  RETURN (
    SELECT jsonb_build_object('upvoted', wanted, 'total_points', l.total_points, 'today_points', l.today_points,
      'upvotes', (SELECT coalesce(sum(p.points), 0) FROM public.point_ledger p
        WHERE p.listing_id = target AND p.bucket = 'upvote' AND NOT p.is_revoked))
    FROM public.listings l WHERE l.id = target
  );
END;
$$;
REVOKE ALL ON FUNCTION public.digivated_v2_upvote(uuid, uuid, boolean, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.digivated_v2_upvote(uuid, uuid, boolean, text) TO service_role;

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
        coalesce(sum(points) FILTER (WHERE in_play AND (expires_at IS NOT NULL OR bucket = 'upvote')),0) AS earned,
        coalesce(sum(points) FILTER (WHERE in_play AND bucket = 'upvote'),0) AS upvotes,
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

COMMIT;
