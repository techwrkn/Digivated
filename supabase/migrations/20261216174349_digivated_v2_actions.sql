BEGIN;

CREATE INDEX idx_ledger_expiry ON public.point_ledger (expires_at, listing_id) WHERE NOT is_revoked;
CREATE INDEX idx_checkout_slot ON public.digivated_v2_checkout (slot_position, expires_at);
CREATE INDEX idx_snapshot_listing_click ON public.listings (launched_at);

CREATE FUNCTION public.digivated_v2_points(
  target uuid, entry_bucket public.point_bucket, quantity integer, amount integer,
  reference text, expiry timestamptz DEFAULT NULL, credited_at timestamptz DEFAULT now()
) RETURNS void LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  PERFORM 1 FROM public.listings WHERE id = target FOR UPDATE;
  INSERT INTO public.point_ledger (listing_id, bucket, points, amount_cents, source_ref, expires_at, created_at)
  VALUES (target, entry_bucket, quantity, amount, reference, expiry, credited_at)
  ON CONFLICT (source_ref) DO NOTHING;
  PERFORM public.recalculate_listing_scores(target);
END;
$$;

CREATE FUNCTION public.digivated_v2_action(operation text, actor uuid, input jsonb)
RETURNS jsonb LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  product public.listings%ROWTYPE;
  opponent public.listings%ROWTYPE;
  checkout public.digivated_v2_checkout%ROWTYPE;
  streak public.discovery_streaks%ROWTYPE;
  today date := (now() AT TIME ZONE 'UTC')::date;
  midnight timestamptz := date_trunc('day', now(), 'UTC');
  target uuid := nullif(input->>'listing','')::uuid;
  retry_id uuid := nullif(input->>'requestId','')::uuid;
  reference text := input->>'source';
  mode text := input->>'mode';
  slug_value text := input->>'slug';
  amount int := coalesce((input->>'amount')::int, 0);
  quantity int := coalesce((input->>'points')::int, 0);
  live boolean := coalesce((input->>'today')::boolean, false);
  follow boolean := coalesce((input->>'dofollow')::boolean, false);
  provider text := input->>'subscription';
  version bigint := coalesce((input->>'version')::bigint, 0);
  period_end timestamptz := (input->>'periodEnd')::timestamptz;
  slot integer;
  launch_date date;
  hit uuid;
  delta int;
  ref_listing uuid;
  visitor text;

  new_badge boolean;
  founding_launch boolean := false;
  release_id uuid;

  sponsor_start timestamptz;
  legacy_time timestamptz;
BEGIN
  -- Serialize the short state transitions. Fetches and provider calls happen outside SQL.
  PERFORM pg_advisory_xact_lock(27181216);
  IF actor IS NOT NULL THEN
    INSERT INTO public.digivated_v2_users(id) VALUES (actor) ON CONFLICT DO NOTHING;
  END IF;
  IF target IS NOT NULL THEN
    SELECT * INTO product FROM public.listings WHERE id = target FOR UPDATE;
  END IF;

  CASE operation
  WHEN 'grandfather' THEN
    UPDATE public.digivated_v2_users SET is_founding_maker = true WHERE id = actor;

  WHEN 'submit', 'import' THEN
    IF operation = 'submit' THEN
      SELECT is_founding_maker AND NOT EXISTS (SELECT 1 FROM public.listings WHERE user_id = actor)
        INTO founding_launch FROM public.digivated_v2_users WHERE id = actor;
      IF founding_launch THEN
        follow := true;
        legacy_time := now();
      ELSE
        SELECT coalesce(max(queue_release_date) + 1, today + 1) INTO launch_date
          FROM public.listings WHERE status = 'queued' AND queue_release_date >= today + 1;
      END IF;
    ELSE
      SELECT * INTO product FROM public.listings WHERE legacy_ref = input->>'legacyRef';
      IF product.id IS NOT NULL THEN
        IF follow AND NOT product.is_paid THEN
          UPDATE public.listings SET is_paid = true, is_dofollow = true, free_expires_at = NULL WHERE id = product.id;
          UPDATE public.digivated_v2_users SET is_founding_maker = true WHERE id = actor;
          PERFORM public.digivated_v2_points(product.id, 'base', 15, 0, 'founding:' || product.id, NULL, product.created_at);
        END IF;
        RETURN to_jsonb(product);
      END IF;
      legacy_time := (input->>'createdAt')::timestamptz;
      IF EXISTS (SELECT 1 FROM public.listings WHERE slug = slug_value) THEN
        slug_value := left(slug_value, 64) || '-' || left(md5(input->>'legacyRef'), 12);
      END IF;
    END IF;
    INSERT INTO public.listings (
      user_id, slug, name, tagline, description, url, logo_url, category_slug,
      queue_release_date, status, is_paid, is_dofollow, launched_at, legacy_ref, created_at
    ) VALUES (
      actor, slug_value, input->>'name', input->>'tagline', input->>'description', input->>'url',
      input->>'logo', input->>'category', launch_date,
      CASE WHEN launch_date IS NULL THEN 'active' ELSE 'queued' END::public.listing_status,
      follow, follow, legacy_time,
      input->>'legacyRef', coalesce(legacy_time, now())
    ) RETURNING * INTO product;
    IF follow THEN
      UPDATE public.digivated_v2_users SET is_founding_maker = true WHERE id = actor;
      PERFORM public.digivated_v2_points(product.id, 'base', 15, 0, 'founding:' || product.id, NULL, product.created_at);
    END IF;
    RETURN to_jsonb(product);

  WHEN 'checkout' THEN
    SELECT c.* INTO checkout FROM public.digivated_v2_checkout c WHERE c.user_id = actor AND c.request_id = retry_id;
    IF checkout.id IS NOT NULL THEN
      IF checkout.kind <> mode OR checkout.listing_id IS DISTINCT FROM target
        OR checkout.amount_cents <> amount OR checkout.points <> quantity OR checkout.dofollow <> follow
        OR checkout.expires_at < now() THEN
        RAISE EXCEPTION 'Start a new checkout.' USING ERRCODE = 'P0001';
      END IF;
      RETURN to_jsonb(checkout);
    END IF;
    IF mode IN ('instant_launch','boost','always_on_today','sponsor_slot') AND product.user_id IS DISTINCT FROM actor THEN
      RAISE EXCEPTION 'Choose a listing you own.' USING ERRCODE = 'P0001';
    END IF;
    IF (mode = 'instant_launch' AND (product.is_paid OR product.status NOT IN ('queued','active')))
      OR (mode IN ('boost','always_on_today','sponsor_slot') AND product.status <> 'active')
      OR (mode = 'always_on_today' AND EXISTS (
        SELECT 1 FROM public.daily_subscriptions WHERE listing_id = target AND status IN ('active','trialing') AND current_period_end > now()
      )) THEN
      RAISE EXCEPTION 'This offer is unavailable for that listing.' USING ERRCODE = 'P0001';
    END IF;
    IF mode IN ('instant_launch','always_on_today','sponsor_slot') THEN
      SELECT c.* INTO checkout FROM public.digivated_v2_checkout c
      WHERE c.kind = mode AND c.listing_id = target AND c.expires_at > now()
      ORDER BY c.created_at DESC LIMIT 1;
      IF checkout.id IS NOT NULL THEN
        IF checkout.amount_cents <> amount OR checkout.dofollow <> follow THEN
          RAISE EXCEPTION 'A checkout for this listing is already open with another price.' USING ERRCODE = 'P0001';
        END IF;
        RETURN to_jsonb(checkout);
      END IF;
    END IF;
    IF mode = 'sponsor_slot' THEN
      SELECT n INTO slot FROM generate_series(1,10) AS n
      WHERE NOT EXISTS (SELECT 1 FROM public.sponsor_slots WHERE slot_position = n AND is_active)
        AND NOT EXISTS (SELECT 1 FROM public.digivated_v2_checkout WHERE slot_position = n AND expires_at > now() - interval '10 minutes')
      ORDER BY n LIMIT 1;
      IF slot IS NULL THEN RAISE EXCEPTION 'All sponsor slots are booked.' USING ERRCODE = 'P0001'; END IF;
    END IF;
    visitor := input->>'visitor';
    IF visitor IS NOT NULL THEN
      SELECT rv.listing_id INTO ref_listing
      FROM public.referral_visits rv JOIN public.listings l ON l.id = rv.listing_id
      WHERE rv.visitor_hash = visitor AND NOT rv.converted_to_paid AND l.user_id <> actor AND l.status = 'active'
        AND rv.created_at > now() - interval '30 days'
      ORDER BY rv.created_at DESC LIMIT 1;
    END IF;
    INSERT INTO public.digivated_v2_checkout
      (user_id, kind, listing_id, amount_cents, points, slot_position, dofollow, referral_listing_id, visitor_hash, request_id)
    VALUES (actor, mode, target, amount, quantity, slot, follow, ref_listing, visitor, retry_id)
    RETURNING * INTO checkout;
    RETURN to_jsonb(checkout);

  WHEN 'payment' THEN
    SELECT * INTO checkout FROM public.digivated_v2_checkout WHERE id = (input->>'checkout')::uuid FOR UPDATE;
    IF checkout.id IS NULL THEN RETURN '{"ignored":true}'; END IF;
    IF NOT coalesce((input->>'renewal')::boolean, false) AND amount <> checkout.amount_cents THEN
      RAISE EXCEPTION 'Stripe amount mismatch.';
    END IF;
    IF reference IS NULL THEN RAISE EXCEPTION 'Missing payment reference.'; END IF;
    IF coalesce((input->>'renewal')::boolean, false) THEN
      IF checkout.kind NOT IN ('always_on_today','sponsor_slot') OR provider IS NULL THEN
        RAISE EXCEPTION 'Stripe subscription mismatch.';
      END IF;
    ELSIF EXISTS (SELECT 1 FROM public.digivated_v2_payments WHERE checkout_id = checkout.id AND source_ref LIKE 'checkout:%') THEN
      RETURN '{"duplicate":true}';
    END IF;
    INSERT INTO public.digivated_v2_payments(source_ref, checkout_id, user_id, amount_cents)
    VALUES (reference, checkout.id, checkout.user_id, amount) ON CONFLICT DO NOTHING RETURNING checkout_id INTO hit;
    IF hit IS NULL THEN RETURN '{"duplicate":true}'; END IF;
    target := checkout.listing_id;
    actor := checkout.user_id;
    SELECT * INTO product FROM public.listings WHERE id = target;
    CASE checkout.kind
    WHEN 'instant_launch' THEN
      UPDATE public.listings SET status = 'active', is_paid = true, is_dofollow = true,
        launched_at = coalesce(launched_at, now()), queue_release_date = NULL, free_expires_at = NULL WHERE id = target;
      PERFORM public.digivated_v2_points(target, 'base', 10, amount, reference);
    WHEN 'boost' THEN
      PERFORM public.digivated_v2_points(target, 'bought', checkout.points, amount, reference);
    WHEN 'wallet_topup' THEN
      INSERT INTO public.wallet_transactions(user_id, delta_points, amount_cents, reason, source_ref)
        VALUES (actor, checkout.points, amount, 'wallet_topup', reference);
      UPDATE public.digivated_v2_users SET wallet_points = wallet_points + checkout.points WHERE id = actor;
    WHEN 'streak_freeze' THEN
      INSERT INTO public.discovery_streaks(user_id, frozen_until) VALUES (actor, today + 7)
      ON CONFLICT (user_id) DO UPDATE SET frozen_until = greatest(today, public.discovery_streaks.frozen_until) + 7;
    WHEN 'always_on_today', 'sponsor_slot' THEN
      IF checkout.provider_sub_id IS NOT NULL AND checkout.provider_sub_id <> provider THEN
        RAISE EXCEPTION 'Stripe subscription mismatch.';
      END IF;
      UPDATE public.digivated_v2_checkout SET provider_sub_id = provider WHERE id = checkout.id;
      IF checkout.kind = 'always_on_today' THEN
        INSERT INTO public.daily_subscriptions(listing_id, provider_sub_id, status, current_period_end, provider_version)
        VALUES (target, provider, input->>'status', period_end, version)
        ON CONFLICT (provider_sub_id) DO UPDATE SET status = excluded.status,
          current_period_end = excluded.current_period_end, provider_version = excluded.provider_version
        WHERE public.daily_subscriptions.provider_version < excluded.provider_version;
        IF EXISTS (SELECT 1 FROM public.daily_subscriptions WHERE listing_id = target AND status IN ('active','trialing') AND current_period_end > now()) THEN
          UPDATE public.listings SET is_dofollow = true WHERE id = target;
        ELSE
          UPDATE public.listings SET is_dofollow = is_paid WHERE id = target;
        END IF;
      ELSE
        SELECT coalesce(min(ends_at), now()) INTO sponsor_start
          FROM public.sponsor_slots WHERE provider_sub_id = provider;
        INSERT INTO public.sponsor_slots (
          slot_position, advertiser_name, tagline, target_url, logo_url, is_dofollow, starts_at, ends_at,
          is_active, provider_sub_id, provider_version
        ) VALUES (checkout.slot_position, product.name, product.tagline, product.url, product.logo_url,
          checkout.dofollow, least(sponsor_start, period_end - interval '1 second'), period_end,
          input->>'status' IN ('active','trialing') AND NOT EXISTS (
            SELECT 1 FROM public.sponsor_slots WHERE slot_position = checkout.slot_position
              AND provider_sub_id <> provider AND is_active
          ), provider, version)
        ON CONFLICT (provider_sub_id) DO UPDATE SET ends_at = greatest(public.sponsor_slots.starts_at + interval '1 second', excluded.ends_at),
          is_active = excluded.is_active, provider_version = excluded.provider_version
        WHERE public.sponsor_slots.provider_version < excluded.provider_version;
      END IF;
    END CASE;
    IF amount > 0 AND checkout.referral_listing_id IS NOT NULL THEN
      UPDATE public.referral_visits SET converted_to_paid = true
      WHERE listing_id = checkout.referral_listing_id AND visitor_hash = checkout.visitor_hash AND NOT converted_to_paid
      RETURNING id INTO hit;
      IF hit IS NOT NULL THEN
        PERFORM public.digivated_v2_points(checkout.referral_listing_id, 'referral_buyer', 5, 0, 'buyer:' || hit, now() + interval '180 days');
      END IF;
    END IF;

  WHEN 'snipe' THEN
    IF product.user_id IS DISTINCT FROM actor OR product.status <> 'active' OR retry_id IS NULL THEN
      RAISE EXCEPTION 'Choose your active listing.' USING ERRCODE = 'P0001';
    END IF;
    reference := 'snipe:' || actor || ':' || retry_id;
    IF EXISTS (SELECT 1 FROM public.wallet_transactions WHERE source_ref = reference) THEN RETURN '{"duplicate":true}'; END IF;
    SELECT * INTO opponent FROM public.listings WHERE slug = input->>'competitor' AND status = 'active';
    IF opponent.id IS NULL OR opponent.user_id = actor THEN RAISE EXCEPTION 'Choose a competitor.' USING ERRCODE = 'P0001'; END IF;
    PERFORM public.recalculate_listing_scores(product.id);
    PERFORM public.recalculate_listing_scores(opponent.id);
    SELECT * INTO product FROM public.listings WHERE id = product.id;
    SELECT * INTO opponent FROM public.listings WHERE id = opponent.id;
    delta := CASE WHEN live THEN opponent.today_points - product.today_points ELSE opponent.total_points - product.total_points END;
    IF delta < 0 OR delta >= 10 OR (delta = 0 AND (product.created_at, product.id) < (opponent.created_at, opponent.id))
      OR quantity <> greatest(1, delta + CASE WHEN (product.created_at, product.id) < (opponent.created_at, opponent.id) THEN 0 ELSE 1 END) THEN
      RAISE EXCEPTION 'The ranks changed. Refresh for the current price.' USING ERRCODE = 'P0001';
    END IF;
    UPDATE public.digivated_v2_users SET wallet_points = wallet_points - quantity
      WHERE id = actor AND wallet_points >= quantity;
    IF NOT FOUND THEN RAISE EXCEPTION 'Your wallet needs more points.' USING ERRCODE = 'P0001'; END IF;
    INSERT INTO public.wallet_transactions(user_id, delta_points, reason, listing_id, source_ref)
      VALUES (actor, -quantity, 'snipe', target, reference);
    PERFORM public.digivated_v2_points(target, 'wallet_spend', quantity, 0, reference);

  WHEN 'review' THEN
    IF product.id IS NULL OR product.status <> 'active' OR product.user_id = actor THEN
      RAISE EXCEPTION 'Review another maker’s active product.' USING ERRCODE = 'P0001';
    END IF;
    IF (SELECT count(*) FROM public.feedback_reviews WHERE reviewer_user_id = actor AND created_at >= midnight) >= 5 THEN
      RAISE EXCEPTION 'You’ve submitted five reviews today.' USING ERRCODE = 'P0001';
    END IF;
    SELECT id INTO release_id FROM public.listings WHERE user_id = actor AND status = 'active' ORDER BY created_at, id LIMIT 1;
    IF release_id IS NULL THEN RAISE EXCEPTION 'Launch a product before submitting verified feedback.' USING ERRCODE = 'P0001'; END IF;
    IF NOT EXISTS (
      SELECT 1 FROM public.referral_visits WHERE listing_id = target AND visitor_hash = input->>'visitor'
    ) THEN RAISE EXCEPTION 'Visit the product before reviewing it.' USING ERRCODE = 'P0001'; END IF;
    INSERT INTO public.feedback_reviews(reviewer_user_id, reviewer_listing_id, target_listing_id, rating, body)
    VALUES (actor, release_id, target, (input->>'rating')::int, input->>'body')
    RETURNING id INTO hit;
    UPDATE public.listings SET (rating_count, rating_avg) = (
      SELECT count(*), avg(rating) FROM public.feedback_reviews WHERE target_listing_id = target AND is_verified
    ) WHERE id = target;
    PERFORM public.digivated_v2_points(release_id, 'feedback', 2, 0, 'review:' || hit, now() + interval '30 days');

  WHEN 'referral' THEN
    IF product.id IS NULL OR product.status <> 'active' THEN RAISE EXCEPTION 'Listing unavailable.' USING ERRCODE = 'P0001'; END IF;
    UPDATE public.listings SET outbound_clicks = outbound_clicks + 1 WHERE id = target;
    INSERT INTO public.digivated_v2_daily_clicks (click_date, listing_id, clicks) VALUES (today, target, 1)
    ON CONFLICT (click_date, listing_id) DO UPDATE SET clicks = public.digivated_v2_daily_clicks.clicks + 1;
    IF input->>'visitor' IS NOT NULL THEN
      INSERT INTO public.referral_visits(listing_id, visitor_hash) VALUES (target, input->>'visitor')
      ON CONFLICT DO NOTHING RETURNING id INTO hit;
      IF hit IS NOT NULL THEN
        PERFORM public.digivated_v2_points(target, 'referral_visit', 1, 0, 'visit:' || hit, now() + interval '30 days');
      END IF;
    END IF;

  WHEN 'badge' THEN
    IF product.id IS NULL OR product.status <> 'active' OR (actor IS NOT NULL AND product.user_id <> actor) THEN
      RAISE EXCEPTION 'Choose an active listing you own.' USING ERRCODE = 'P0001';
    END IF;
    IF actor IS NULL AND (product.badge_url IS DISTINCT FROM input->>'url'
      OR product.badge_last_checked_at >= midnight) THEN RETURN '{"skipped":true}'; END IF;
    new_badge := (input->>'found')::boolean;
    IF new_badge THEN
      UPDATE public.listings SET badge_active = true, badge_url = input->>'url',
        badge_last_checked_at = now(), badge_fail_streak = 0 WHERE id = target;
      IF NOT product.badge_active THEN
        PERFORM public.digivated_v2_points(target, 'badge_bonus', 30, 0, 'badge:' || gen_random_uuid());
      END IF;
    ELSIF actor IS NULL THEN
      UPDATE public.listings SET badge_fail_streak = badge_fail_streak + 1,
        badge_active = badge_fail_streak < 6, badge_last_checked_at = now() WHERE id = target AND badge_active;
      IF product.badge_fail_streak >= 6 THEN
        UPDATE public.point_ledger SET is_revoked = true WHERE listing_id = target AND bucket = 'badge_bonus' AND NOT is_revoked;
        PERFORM public.recalculate_listing_scores(target);
      END IF;
    END IF;
    RETURN jsonb_build_object('found', new_badge);

  WHEN 'streak', 'discovery_visit' THEN
    INSERT INTO public.discovery_streaks(user_id) VALUES (actor) ON CONFLICT DO NOTHING;
    SELECT * INTO streak FROM public.discovery_streaks WHERE user_id = actor;
    IF streak.activity_date IS DISTINCT FROM today THEN
      IF streak.last_completed_date IS NOT NULL AND streak.last_completed_date < today - 1
        AND coalesce(streak.frozen_until, '-infinity'::date) < today - 1 THEN
        streak.current_day := 1;
        streak.banked_points := 0;
      END IF;
      streak.assigned_ids := ARRAY(
        SELECT id FROM public.listings WHERE status = 'active' AND user_id <> actor
        ORDER BY md5(id::text || actor::text || today::text) LIMIT 5
      );
      streak.activity_date := today;
      streak.visited_today_ids := '{}';
      streak.rated_today_ids := '{}';
      streak.daily_ratings := '{}'::jsonb;
    END IF;
    IF operation = 'discovery_visit' THEN
      IF NOT coalesce(target = ANY(streak.assigned_ids), false) OR product.status IS DISTINCT FROM 'active' THEN
        RAISE EXCEPTION 'Choose one of today’s assigned products.' USING ERRCODE = 'P0001';
      END IF;
      IF mode IS DISTINCT FROM 'rating' AND NOT (target = ANY(streak.visited_today_ids)) THEN
        streak.visited_today_ids := array_append(streak.visited_today_ids, target);
      END IF;
      IF mode = 'rating' THEN
        IF NOT (target = ANY(streak.visited_today_ids)) THEN
          RAISE EXCEPTION 'Open the assigned product before rating it.' USING ERRCODE = 'P0001';
        END IF;
        IF NOT (target = ANY(streak.rated_today_ids)) THEN
          streak.rated_today_ids := array_append(streak.rated_today_ids, target);
          streak.daily_ratings := streak.daily_ratings || jsonb_build_object(target::text, (input->>'rating')::int);
          IF streak.last_completed_date = today AND streak.current_day = 1 THEN
            SELECT id INTO release_id FROM public.listings WHERE user_id = actor AND status = 'active' ORDER BY created_at,id LIMIT 1;
            IF release_id IS NOT NULL THEN
              PERFORM public.digivated_v2_points(release_id, 'streak_bonus', 1, 0, 'streak-rating:' || actor || ':' || today || ':' || target, now() + interval '30 days');
            END IF;
          ELSE
            streak.banked_points := streak.banked_points + 1;
          END IF;
        END IF;
      END IF;
      IF cardinality(streak.visited_today_ids) = 5 AND streak.last_completed_date IS DISTINCT FROM today THEN
        IF streak.current_day = 30 THEN
          SELECT id INTO release_id FROM public.listings WHERE user_id = actor AND status = 'active' ORDER BY created_at,id LIMIT 1;
          IF release_id IS NULL THEN RAISE EXCEPTION 'Launch a product to claim your streak reward.' USING ERRCODE = 'P0001'; END IF;
          IF streak.banked_points > 0 THEN
            PERFORM public.digivated_v2_points(release_id, 'streak_bonus', streak.banked_points, 0, 'streak:' || actor || ':' || today, now() + interval '30 days');
          END IF;
          streak.banked_points := 0;
          streak.current_day := 1;
        ELSE
          streak.current_day := streak.current_day + 1;
        END IF;
        streak.last_completed_date := today;
      END IF;
    END IF;
    UPDATE public.discovery_streaks SET current_day = streak.current_day, banked_points = streak.banked_points,
      assigned_ids = streak.assigned_ids, visited_today_ids = streak.visited_today_ids, rated_today_ids = streak.rated_today_ids, daily_ratings = streak.daily_ratings,
      last_completed_date = streak.last_completed_date, activity_date = today, updated_at = now()
    WHERE user_id = actor;
    RETURN to_jsonb(streak);

  WHEN 'daily-snapshot' THEN
    INSERT INTO public.daily_snapshots(snapshot_date, total_spent_cents, total_clicks, rankings)
    SELECT today - 1,
      coalesce((SELECT sum(amount_cents) FROM public.digivated_v2_payments WHERE created_at >= midnight - interval '1 day' AND created_at < midnight), 0),
      coalesce((SELECT sum(clicks) FROM public.digivated_v2_daily_clicks WHERE click_date = today - 1), 0),
      coalesce(jsonb_agg(jsonb_build_object('slug', l.slug, 'name', l.name, 'tagline', l.tagline,
        'points', scores.points, 'clicks', coalesce(click.clicks, 0)) ORDER BY scores.points DESC, l.created_at, l.id), '[]'::jsonb)
    FROM public.listings l
    CROSS JOIN LATERAL (
      SELECT coalesce(sum(points), 0) AS points FROM public.point_ledger
      WHERE listing_id = l.id AND NOT is_revoked AND created_at >= midnight - interval '1 day'
        AND created_at < midnight AND (expires_at IS NULL OR expires_at >= midnight)
    ) scores
    LEFT JOIN public.digivated_v2_daily_clicks click ON click.listing_id = l.id AND click.click_date = today - 1
    WHERE l.status = 'active' AND l.launched_at < midnight AND scores.points > 0
    ON CONFLICT (snapshot_date) DO NOTHING;

  WHEN 'daily-subs' THEN
    UPDATE public.listings l SET is_dofollow = l.is_paid OR EXISTS (
      SELECT 1 FROM public.daily_subscriptions s WHERE s.listing_id = l.id
        AND s.status IN ('active','trialing') AND s.current_period_end > now()
    )
    WHERE l.status = 'active' AND (l.is_dofollow OR EXISTS (SELECT 1 FROM public.daily_subscriptions WHERE listing_id = l.id));
    FOR release_id IN SELECT DISTINCT s.listing_id FROM public.daily_subscriptions s
      JOIN public.listings l ON l.id = s.listing_id WHERE l.status = 'active' AND s.status IN ('active','trialing') AND s.current_period_end > now()
    LOOP
      PERFORM public.digivated_v2_points(release_id, 'daily_sub', 1, 0, 'daily-sub:' || release_id || ':' || today);
    END LOOP;

  WHEN 'release-queue' THEN
    IF EXISTS (SELECT 1 FROM public.digivated_v2_payments WHERE source_ref = 'queue:' || today) THEN RETURN '{"duplicate":true}'; END IF;
    SELECT id INTO release_id FROM public.listings
    WHERE status = 'queued' AND queue_release_date <= today
    AND NOT EXISTS (SELECT 1 FROM public.digivated_v2_checkout c WHERE c.listing_id = listings.id AND c.kind = 'instant_launch' AND c.expires_at > now())
    ORDER BY queue_release_date, created_at, id LIMIT 1;
    IF release_id IS NOT NULL THEN
      INSERT INTO public.digivated_v2_payments(source_ref) VALUES ('queue:' || today);
      UPDATE public.listings SET status = 'active', launched_at = now(), queue_release_date = NULL,
        free_expires_at = now() + interval '30 days' WHERE id = release_id;
    END IF;

  WHEN 'prune-expired' THEN
    FOR release_id IN SELECT id FROM public.listings WHERE next_expiry_at <= now()
      OR (today_points > 0 AND NOT EXISTS (SELECT 1 FROM public.point_ledger WHERE listing_id = listings.id AND created_at >= midnight AND NOT is_revoked))
      OR (next_expiry_at <= now() + interval '7 days')
    LOOP
      PERFORM public.recalculate_listing_scores(release_id);
    END LOOP;
    UPDATE public.sponsor_slots SET is_active = false WHERE ends_at <= now();

  WHEN 'reap-free' THEN
    UPDATE public.listings SET status = 'deleted' WHERE status = 'active' AND NOT is_paid AND legacy_ref IS NULL
      AND free_expires_at <= now() AND NOT EXISTS (
        SELECT 1 FROM public.daily_subscriptions WHERE listing_id = listings.id AND status IN ('active','trialing') AND current_period_end > now()
      ) AND NOT EXISTS (
        SELECT 1 FROM public.digivated_v2_checkout WHERE listing_id = listings.id AND expires_at > now()
      );

  ELSE RAISE EXCEPTION 'Unsupported operation.';
  END CASE;
  RETURN '{"ok":true}';
END;
$$;

REVOKE ALL ON FUNCTION public.digivated_v2_points(uuid, public.point_bucket, integer, integer, text, timestamptz, timestamptz) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.digivated_v2_action(text, uuid, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.digivated_v2_action(text, uuid, jsonb) TO service_role;
-- The service role calls the transaction and its private point helper.
GRANT EXECUTE ON FUNCTION public.digivated_v2_points(uuid, public.point_bucket, integer, integer, text, timestamptz, timestamptz) TO service_role;
COMMIT;
