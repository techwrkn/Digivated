BEGIN;

-- The owner's workspace at /admin. Everything here is called by the server with the service role,
-- after the owner's session and CSRF checks. Nothing is reachable from a browser key.

-- What the owner changed, apart from the listing states kept in owner_listing_history.
CREATE TABLE public.owner_actions (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  happened_at timestamptz NOT NULL DEFAULT now(),
  command text NOT NULL,
  subject uuid,
  detail jsonb NOT NULL DEFAULT '{}'::jsonb
);
CREATE INDEX ON public.owner_actions (subject, id DESC);
ALTER TABLE public.owner_actions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.owner_actions FROM PUBLIC, anon, authenticated;
-- The server adds a line itself after it saves a listing's words.
GRANT INSERT ON public.owner_actions TO service_role;

-- Listing states. launch, extend, gift, ungift and revive are new; the earlier commands keep their rules.
CREATE OR REPLACE FUNCTION public.owner_listing_change(target uuid, expected jsonb, command_name text, desired date DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  l public.listings;
  h public.owner_listing_history;
  next_state public.listing_status;
  next_day date;
  today date := (now() AT TIME ZONE 'UTC')::date;
  gifted text := 'gift:' || target || ':';
BEGIN
  PERFORM pg_advisory_xact_lock(27181216);
  SELECT * INTO l FROM public.listings WHERE id = target FOR UPDATE;
  IF NOT FOUND OR expected IS NULL OR NOT (to_jsonb(l) @> expected) THEN RAISE EXCEPTION 'Listing changed. Refresh and try again.'; END IF;
  IF EXISTS (SELECT FROM public.digivated_v2_checkout c WHERE c.listing_id = target AND c.expires_at > now()
    AND NOT EXISTS (SELECT FROM public.digivated_v2_payments p WHERE p.checkout_id = c.id)) THEN
    RAISE EXCEPTION 'An open checkout must finish or expire first.';
  END IF;

  IF command_name = 'remove' AND l.status <> 'deleted' THEN next_state := 'deleted';
  ELSIF command_name = 'pause' AND l.status IN ('active','queued') THEN next_state := 'paused';
  ELSIF command_name = 'schedule' AND l.status = 'queued' THEN
    IF desired IS NULL OR desired <= today OR desired > today + 365
      OR (SELECT count(*) FROM public.listings WHERE status = 'queued' AND queue_release_date = desired AND id <> target) >= 10 THEN
      RAISE EXCEPTION 'Choose a future UTC day with an open spot.';
    END IF;
    next_state := 'queued'; next_day := desired;
  ELSIF command_name = 'launch' AND l.status = 'queued' THEN next_state := 'active';
  ELSIF command_name = 'extend' AND l.status = 'active' AND NOT l.is_paid AND l.free_expires_at IS NOT NULL THEN next_state := 'active';
  ELSIF command_name = 'gift' AND NOT l.is_paid AND (l.status IN ('active','queued') OR (l.status = 'paused' AND l.extra_project)) THEN next_state := 'active';
  ELSIF command_name = 'ungift' AND l.is_paid THEN
    IF NOT EXISTS (SELECT FROM public.point_ledger WHERE listing_id = target AND starts_with(source_ref, gifted) AND NOT is_revoked)
      OR EXISTS (SELECT FROM public.point_ledger WHERE listing_id = target AND bucket = 'base' AND NOT is_revoked AND NOT starts_with(source_ref, gifted)) THEN
      RAISE EXCEPTION 'Only a permanent launch you gave can be taken back.';
    END IF;
    next_state := l.status; next_day := l.queue_release_date;
  ELSIF command_name = 'revive' AND l.status IN ('paused','deleted') THEN
    IF NOT l.is_paid AND (l.extra_project OR (SELECT count(*) FROM public.listings WHERE user_id = l.user_id AND status IN ('queued','active')) >= 3) THEN
      RAISE EXCEPTION 'The maker has no free spots available. Give this one a permanent launch instead.';
    END IF;
    next_state := 'active';
  ELSIF command_name = 'restore' THEN
    SELECT * INTO h FROM public.owner_listing_history WHERE listing_id = target ORDER BY id DESC LIMIT 1;
    IF NOT FOUND OR NOT ((l.status = 'deleted' AND h.command = 'remove') OR (l.status = 'paused' AND h.command = 'pause')) THEN
      RAISE EXCEPTION 'Only owner removals and pauses can be restored.';
    END IF;
    next_state := h.previous_status;
    IF next_state IN ('active','queued') AND NOT l.is_paid THEN
      IF l.extra_project OR (SELECT count(*) FROM public.listings WHERE user_id = l.user_id AND status IN ('queued','active')) >= 3 THEN
        RAISE EXCEPTION 'The maker has no free spots available.';
      END IF;
      IF l.free_expires_at <= now() THEN RAISE EXCEPTION 'The free listing has expired.'; END IF;
    END IF;
    IF next_state = 'queued' THEN SELECT release_date INTO next_day FROM public.digivated_v2_free_queue(l.user_id); END IF;
  ELSE RAISE EXCEPTION 'Action unavailable for this listing.'; END IF;

  INSERT INTO public.owner_listing_history(listing_id, command, previous_status, previous_date)
    VALUES (target, command_name, l.status, l.queue_release_date);
  IF next_state = 'paused' AND command_name = 'restore' THEN
    INSERT INTO public.owner_listing_history(listing_id, command, previous_status, previous_date)
    SELECT listing_id, command, previous_status, previous_date FROM public.owner_listing_history
    WHERE listing_id = target AND id < h.id AND command = 'pause' ORDER BY id DESC LIMIT 1;
  END IF;

  UPDATE public.listings SET status = next_state, queue_release_date = next_day,
    launched_at = CASE WHEN command_name = 'launch' THEN now()
      WHEN command_name IN ('gift','revive') THEN coalesce(launched_at, now()) ELSE launched_at END,
    is_paid = CASE command_name WHEN 'gift' THEN true WHEN 'ungift' THEN false ELSE is_paid END,
    is_dofollow = CASE command_name WHEN 'gift' THEN true
      WHEN 'ungift' THEN EXISTS (SELECT FROM public.daily_subscriptions s WHERE s.listing_id = target AND s.status IN ('active','trialing') AND s.current_period_end > now())
      ELSE is_dofollow END,
    free_expires_at = CASE WHEN command_name = 'gift' THEN NULL
      WHEN command_name = 'extend' THEN greatest(free_expires_at, now()) + interval '30 days'
      WHEN command_name IN ('launch','ungift') AND legacy_ref IS NULL AND (command_name = 'ungift' OR NOT is_paid) THEN now() + interval '30 days'
      WHEN command_name = 'revive' AND NOT is_paid AND legacy_ref IS NULL THEN greatest(coalesce(free_expires_at, now()), now() + interval '30 days')
      ELSE free_expires_at END
  WHERE id = target;

  -- A permanent launch the owner gives counts like a bought one: ten permanent points, no money.
  IF command_name = 'gift' THEN
    PERFORM public.digivated_v2_points(target, 'base', 10, 0, gifted || gen_random_uuid());
  ELSIF command_name = 'ungift' THEN
    UPDATE public.point_ledger SET is_revoked = true WHERE listing_id = target AND starts_with(source_ref, gifted) AND NOT is_revoked;
    PERFORM public.recalculate_listing_scores(target);
  END IF;
  RETURN jsonb_build_object('status', next_state, 'date', next_day);
END;
$$;

-- Take points off a product, or put back the ones the owner took off. Rows are never deleted.
CREATE FUNCTION public.owner_points_change(target uuid, entries uuid[], take boolean, note text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  wanted integer := coalesce(cardinality(entries), 0);
  hit uuid[];
  total integer;
BEGIN
  PERFORM pg_advisory_xact_lock(27181216);
  PERFORM 1 FROM public.listings WHERE id = target FOR UPDATE;
  IF NOT FOUND OR wanted NOT BETWEEN 1 AND 1000 OR take IS NULL THEN RAISE EXCEPTION 'Choose points on this product.'; END IF;
  IF take THEN
    SELECT array_agg(id), coalesce(sum(points), 0) INTO hit, total FROM public.point_ledger
    WHERE listing_id = target AND id = ANY(entries) AND NOT is_revoked AND bucket <> 'base';
  ELSE
    SELECT array_agg(p.id), coalesce(sum(p.points), 0) INTO hit, total FROM public.point_ledger p
    WHERE p.listing_id = target AND p.id = ANY(entries) AND p.is_revoked
      AND (SELECT a.command FROM public.owner_actions a WHERE a.subject = target AND a.command IN ('points_taken','points_returned')
        AND a.detail->'entries' ? p.id::text ORDER BY a.id DESC LIMIT 1) = 'points_taken'
      AND NOT EXISTS (SELECT FROM public.digivated_v2_payments pay WHERE pay.source_ref = p.payment_ref AND pay.held)
      AND NOT (p.bucket = 'badge_bonus' AND EXISTS (SELECT FROM public.point_ledger b WHERE b.listing_id = target AND b.bucket = 'badge_bonus' AND NOT b.is_revoked))
      AND NOT (p.bucket = 'upvote' AND EXISTS (SELECT FROM public.digivated_v2_upvotes u WHERE u.listing_id = target
        AND p.source_ref = 'upvote:' || u.listing_id || ':' || u.user_id AND NOT u.is_active));
  END IF;
  IF coalesce(cardinality(hit), 0) <> wanted THEN RAISE EXCEPTION 'Those points changed or can’t be moved. Refresh and try again.'; END IF;
  UPDATE public.point_ledger SET is_revoked = take WHERE id = ANY(hit);
  PERFORM public.recalculate_listing_scores(target);
  INSERT INTO public.owner_actions(command, subject, detail)
    VALUES (CASE WHEN take THEN 'points_taken' ELSE 'points_returned' END, target,
      jsonb_build_object('entries', to_jsonb(hit), 'points', total, 'note', left(coalesce(note, ''), 300)));
  RETURN (SELECT jsonb_build_object('points', total, 'total_points', total_points, 'today_points', today_points) FROM public.listings WHERE id = target);
END;
$$;

-- What the owner has given an account that is still unspent. Bought points are spent first
-- (digivated_v2_fund_spend), so whatever is left above the unspent packs came from the owner.
CREATE FUNCTION public.owner_gift_left(target uuid) RETURNS integer LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT greatest(0, coalesce((SELECT wallet_points FROM public.digivated_v2_users WHERE id = target), 0) - coalesce((
    SELECT sum(greatest(0, c.points - coalesce((SELECT sum(pl.points) FROM public.point_ledger pl
      WHERE pl.payment_ref = p.source_ref AND pl.bucket = 'wallet_spend'), 0)))
    FROM public.digivated_v2_payments p JOIN public.digivated_v2_checkout c ON c.id = p.checkout_id
    WHERE c.kind = 'wallet_topup' AND c.user_id = target AND NOT p.held), 0))::integer;
$$;

-- Give points to an account's wallet, or take back unspent ones the owner gave.
CREATE FUNCTION public.owner_wallet_change(target uuid, delta integer, note text, reference uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  ref text := 'owner:' || reference;
  spare integer;
BEGIN
  PERFORM pg_advisory_xact_lock(27181216);
  IF reference IS NULL OR delta IS NULL OR delta = 0 OR abs(delta) > 5000 THEN RAISE EXCEPTION 'Choose between 1 and 5,000 points.'; END IF;
  IF NOT EXISTS (SELECT FROM auth.users WHERE id = target) THEN RAISE EXCEPTION 'Account not found. Refresh and try again.'; END IF;
  INSERT INTO public.digivated_v2_users(id) VALUES (target) ON CONFLICT DO NOTHING;
  IF NOT EXISTS (SELECT FROM public.wallet_transactions WHERE source_ref = ref) THEN
    spare := public.owner_gift_left(target);
    IF delta < 0 AND -delta > spare THEN
      RAISE EXCEPTION 'Only unspent points you gave can be taken back. That’s % right now.', spare;
    END IF;
    INSERT INTO public.wallet_transactions(user_id, delta_points, reason, source_ref)
      VALUES (target, delta, CASE WHEN delta > 0 THEN 'owner_gift' ELSE 'owner_return' END, ref);
    UPDATE public.digivated_v2_users SET wallet_points = wallet_points + delta WHERE id = target;
    INSERT INTO public.owner_actions(command, subject, detail)
      VALUES (CASE WHEN delta > 0 THEN 'wallet_given' ELSE 'wallet_taken' END, target,
        jsonb_build_object('points', abs(delta), 'note', left(coalesce(note, ''), 300)));
  END IF;
  RETURN jsonb_build_object('wallet', (SELECT wallet_points FROM public.digivated_v2_users WHERE id = target), 'gift_left', public.owner_gift_left(target));
END;
$$;

CREATE FUNCTION public.owner_founder_change(target uuid, founder boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF founder IS NULL OR NOT EXISTS (SELECT FROM auth.users WHERE id = target) THEN RAISE EXCEPTION 'Account not found. Refresh and try again.'; END IF;
  INSERT INTO public.digivated_v2_users(id, is_founding_maker) VALUES (target, founder)
    ON CONFLICT (id) DO UPDATE SET is_founding_maker = excluded.is_founding_maker;
  INSERT INTO public.owner_actions(command, subject) VALUES (CASE WHEN founder THEN 'founder_on' ELSE 'founder_off' END, target);
  RETURN jsonb_build_object('founder', founder);
END;
$$;

-- Hide a review from the site, or show it again. Its rating and the points it earned follow.
CREATE FUNCTION public.owner_review_change(review uuid, shown boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  r public.feedback_reviews;
  touched uuid;
BEGIN
  PERFORM pg_advisory_xact_lock(27181216);
  SELECT * INTO r FROM public.feedback_reviews WHERE id = review FOR UPDATE;
  IF NOT FOUND OR shown IS NULL OR r.is_verified = shown THEN RAISE EXCEPTION 'That review changed. Refresh and try again.'; END IF;
  UPDATE public.feedback_reviews SET is_verified = shown WHERE id = review;
  UPDATE public.listings SET (rating_count, rating_avg) = (
    SELECT count(*), coalesce(avg(rating), 0) FROM public.feedback_reviews WHERE target_listing_id = r.target_listing_id AND is_verified
  ) WHERE id = r.target_listing_id;
  FOR touched IN UPDATE public.point_ledger SET is_revoked = NOT shown
    WHERE source_ref IN ('review:' || review, 'verified:' || review) RETURNING listing_id LOOP
    PERFORM public.recalculate_listing_scores(touched);
  END LOOP;
  INSERT INTO public.owner_actions(command, subject, detail)
    VALUES (CASE WHEN shown THEN 'review_shown' ELSE 'review_hidden' END, r.target_listing_id, jsonb_build_object('review', review));
  RETURN jsonb_build_object('shown', shown);
END;
$$;

-- Sponsor slots. Any sponsor's words can be corrected. Only ones the owner placed can be
-- extended or stopped here: a paid slot follows its Stripe subscription.
CREATE FUNCTION public.owner_sponsor_change(slot integer, sponsor uuid, command_name text, input jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  s public.sponsor_slots;
  weeks integer := (input->>'weeks')::integer;
BEGIN
  PERFORM pg_advisory_xact_lock(27181216);
  IF command_name IN ('place','extend') AND (weeks IS NULL OR weeks NOT BETWEEN 1 AND 52) THEN RAISE EXCEPTION 'Choose between 1 and 52 weeks.'; END IF;
  IF command_name = 'place' THEN
    IF slot IS NULL OR slot NOT BETWEEN 1 AND 10
      OR EXISTS (SELECT FROM public.sponsor_slots WHERE slot_position = slot AND is_active)
      OR EXISTS (SELECT FROM public.digivated_v2_checkout c WHERE c.slot_position = slot AND c.expires_at > now() - interval '10 minutes'
        AND NOT EXISTS (SELECT FROM public.digivated_v2_payments p WHERE p.checkout_id = c.id))
      OR EXISTS (SELECT FROM public.digivated_v2_checkout c JOIN public.digivated_v2_payments p ON p.checkout_id = c.id
        JOIN public.digivated_v2_disputes d ON d.intent = p.intent WHERE c.slot_position = slot AND d.outcome = 'open' AND p.period_end > now()) THEN
      RAISE EXCEPTION 'That slot is taken or held for a checkout. Choose another.';
    END IF;
    INSERT INTO public.sponsor_slots(slot_position, advertiser_name, tagline, target_url, logo_url, is_dofollow, starts_at, ends_at)
    VALUES (slot, input->>'name', input->>'tagline', input->>'url', nullif(input->>'logo', ''), coalesce((input->>'dofollow')::boolean, false),
      now(), now() + weeks * interval '7 days') RETURNING * INTO s;
  ELSE
    SELECT * INTO s FROM public.sponsor_slots WHERE id = sponsor FOR UPDATE;
    IF NOT FOUND OR NOT s.is_active THEN RAISE EXCEPTION 'That sponsor changed. Refresh and try again.'; END IF;
    IF command_name = 'edit' THEN
      UPDATE public.sponsor_slots SET advertiser_name = input->>'name', tagline = input->>'tagline', target_url = input->>'url',
        logo_url = nullif(input->>'logo', '') WHERE id = sponsor RETURNING * INTO s;
    ELSIF command_name IN ('extend','stop') THEN
      IF s.provider_sub_id IS NOT NULL THEN RAISE EXCEPTION 'This slot is paid for by a Stripe subscription. Change it in Stripe.'; END IF;
      UPDATE public.sponsor_slots SET is_active = command_name <> 'stop',
        ends_at = CASE WHEN command_name = 'extend' THEN ends_at + weeks * interval '7 days' ELSE ends_at END
      WHERE id = sponsor RETURNING * INTO s;
    ELSE RAISE EXCEPTION 'Choose a sponsor change.'; END IF;
  END IF;
  INSERT INTO public.owner_actions(command, subject, detail)
    VALUES ('sponsor_' || command_name, s.id, jsonb_build_object('slot', s.slot_position, 'name', s.advertiser_name));
  RETURN to_jsonb(s) - 'provider_sub_id' - 'provider_version' || jsonb_build_object('paid', s.provider_sub_id IS NOT NULL);
END;
$$;

-- Reads. Each returns one document for one part of the workspace.
CREATE OR REPLACE FUNCTION public.owner_listing_roster() RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'id', l.id, 'user_id', l.user_id, 'name', l.name, 'slug', l.slug, 'status', l.status, 'tagline', l.tagline, 'url', l.url,
    'category_slug', l.category_slug, 'logo_url', l.logo_url, 'extra_project', l.extra_project, 'is_paid', l.is_paid,
    'is_dofollow', l.is_dofollow, 'badge_active', l.badge_active, 'total_points', l.total_points, 'today_points', l.today_points,
    'clicks', l.outbound_clicks, 'rating_avg', l.rating_avg, 'rating_count', l.rating_count, 'free_expires_at', l.free_expires_at,
    'queue_release_date', l.queue_release_date, 'created_at', l.created_at, 'launched_at', l.launched_at,
    'email', u.email, 'verified', u.email_confirmed_at IS NOT NULL, 'joined', u.created_at, 'last_seen', u.last_sign_in_at,
    'maker', left(coalesce(u.raw_user_meta_data->>'full_name', u.raw_user_meta_data->>'name'), 80),
    'wallet', m.wallet_points, 'founder', m.is_founding_maker, 'has_copy', length(trim(coalesce(l.description, ''))) > 0,
    'last_command', (SELECT h.command FROM public.owner_listing_history h WHERE h.listing_id = l.id ORDER BY h.id DESC LIMIT 1)
  ) ORDER BY l.created_at, l.id), '[]'::jsonb)
  FROM public.listings l LEFT JOIN auth.users u ON u.id = l.user_id LEFT JOIN public.digivated_v2_users m ON m.id = l.user_id
$$;

CREATE FUNCTION public.owner_people() RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT coalesce(jsonb_agg(to_jsonb(person) ORDER BY person.joined DESC NULLS LAST, person.id), '[]'::jsonb) FROM (
    SELECT u.id, u.email, u.created_at AS joined, u.last_sign_in_at AS last_seen, u.email_confirmed_at IS NOT NULL AS verified,
      coalesce(u.banned_until > now(), false) AS blocked, left(coalesce(u.raw_user_meta_data->>'full_name', u.raw_user_meta_data->>'name'), 80) AS name,
      coalesce(m.wallet_points, 0) AS wallet, coalesce(m.is_founding_maker, false) AS founder
    FROM auth.users u LEFT JOIN public.digivated_v2_users m ON m.id = u.id
    ORDER BY u.created_at DESC NULLS LAST, u.id LIMIT 10000
  ) person
$$;

CREATE FUNCTION public.owner_pulse() RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  WITH bounds AS (SELECT (now() AT TIME ZONE 'UTC')::date AS today),
  span AS (SELECT generate_series(today - 29, today, interval '1 day')::date AS day FROM bounds),
  paid AS (
    SELECT p.source_ref, p.amount_cents, p.created_at, p.held, p.user_id, c.kind, c.listing_id, c.points
    FROM public.digivated_v2_payments p LEFT JOIN public.digivated_v2_checkout c ON c.id = p.checkout_id WHERE p.amount_cents > 0
  )
  SELECT jsonb_build_object(
    'now', now(),
    'days', (SELECT jsonb_agg(jsonb_build_object('day', span.day,
      'submitted', (SELECT count(*) FROM public.listings WHERE (created_at AT TIME ZONE 'UTC')::date = span.day),
      'launched', (SELECT count(*) FROM public.listings WHERE (launched_at AT TIME ZONE 'UTC')::date = span.day),
      'joined', (SELECT count(*) FROM auth.users WHERE (created_at AT TIME ZONE 'UTC')::date = span.day),
      'clicks', (SELECT coalesce(sum(clicks), 0) FROM public.digivated_v2_daily_clicks WHERE click_date = span.day),
      'points', (SELECT coalesce(sum(points), 0) FROM public.point_ledger WHERE NOT is_revoked AND (created_at AT TIME ZONE 'UTC')::date = span.day),
      'cents', (SELECT coalesce(sum(amount_cents), 0) FROM paid WHERE NOT held AND (created_at AT TIME ZONE 'UTC')::date = span.day)
    ) ORDER BY span.day) FROM span),
    'money', (SELECT jsonb_build_object(
      'total', coalesce(sum(amount_cents) FILTER (WHERE NOT held), 0), 'held', coalesce(sum(amount_cents) FILTER (WHERE held), 0),
      'month', coalesce(sum(amount_cents) FILTER (WHERE NOT held AND created_at >= date_trunc('month', now(), 'UTC')), 0),
      'count', count(*)) FROM paid),
    'people', (SELECT jsonb_build_object('total', count(*), 'week', count(*) FILTER (WHERE created_at > now() - interval '7 days')) FROM auth.users),
    'payments', (SELECT coalesce(jsonb_agg(to_jsonb(row) ORDER BY row.at DESC), '[]'::jsonb) FROM (
      SELECT md5(paid.source_ref) AS id, paid.amount_cents AS cents, paid.created_at AS at, paid.held, coalesce(paid.kind, 'other') AS kind, paid.points,
        paid.listing_id, l.name AS listing, paid.user_id, u.email
      FROM paid LEFT JOIN public.listings l ON l.id = paid.listing_id LEFT JOIN auth.users u ON u.id = paid.user_id
      ORDER BY paid.created_at DESC LIMIT 200) row),
    'checkouts', (SELECT coalesce(jsonb_agg(to_jsonb(row) ORDER BY row.at DESC), '[]'::jsonb) FROM (
      SELECT c.id, c.amount_cents AS cents, c.created_at AS at, c.expires_at, c.kind, c.listing_id, l.name AS listing, c.user_id, u.email
      FROM public.digivated_v2_checkout c LEFT JOIN public.listings l ON l.id = c.listing_id LEFT JOIN auth.users u ON u.id = c.user_id
      WHERE NOT EXISTS (SELECT FROM public.digivated_v2_payments p WHERE p.checkout_id = c.id) AND c.created_at > now() - interval '60 days'
      ORDER BY c.created_at DESC LIMIT 60) row),
    'sponsors', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', id, 'slot', slot_position, 'name', advertiser_name, 'tagline', tagline,
      'url', target_url, 'logo', logo_url, 'dofollow', is_dofollow, 'starts_at', starts_at, 'ends_at', ends_at, 'active', is_active,
      'paid', provider_sub_id IS NOT NULL) ORDER BY is_active DESC, slot_position, ends_at DESC), '[]'::jsonb) FROM public.sponsor_slots),
    'subscriptions', (SELECT coalesce(jsonb_agg(jsonb_build_object('listing_id', s.listing_id, 'listing', l.name, 'status', s.status,
      'until', s.current_period_end, 'at', s.created_at) ORDER BY s.created_at DESC), '[]'::jsonb)
      FROM public.daily_subscriptions s JOIN public.listings l ON l.id = s.listing_id),
    'disputes', (SELECT coalesce(jsonb_agg(jsonb_build_object('outcome', d.outcome, 'refund', starts_with(d.dispute_id, 'refund:'),
      'cents', p.amount_cents, 'at', p.created_at, 'user_id', p.user_id, 'email', u.email)), '[]'::jsonb)
      FROM public.digivated_v2_disputes d LEFT JOIN public.digivated_v2_payments p ON p.intent = d.intent LEFT JOIN auth.users u ON u.id = p.user_id),
    'reviews', (SELECT coalesce(jsonb_agg(to_jsonb(row) ORDER BY row.at DESC), '[]'::jsonb) FROM (
      SELECT r.id, r.rating, r.body, r.is_verified AS shown, r.created_at AS at, r.target_listing_id AS listing_id, l.name AS listing, l.slug,
        r.reviewer_user_id AS user_id, u.email, left(coalesce(u.raw_user_meta_data->>'full_name', u.raw_user_meta_data->>'name'), 80) AS name
      FROM public.feedback_reviews r JOIN public.listings l ON l.id = r.target_listing_id LEFT JOIN auth.users u ON u.id = r.reviewer_user_id
      ORDER BY r.created_at DESC LIMIT 300) row),
    'feed', (SELECT coalesce(jsonb_agg(to_jsonb(row) ORDER BY row.at DESC), '[]'::jsonb) FROM (
      SELECT * FROM (
        (SELECT 'submitted' AS kind, created_at AS at, id AS listing_id, name AS listing, user_id, NULL::text AS email, NULL::integer AS amount FROM public.listings ORDER BY created_at DESC LIMIT 25)
        UNION ALL (SELECT 'launched', launched_at, id, name, user_id, NULL, NULL FROM public.listings WHERE launched_at IS NOT NULL ORDER BY launched_at DESC LIMIT 25)
        UNION ALL (SELECT 'joined', created_at, NULL, NULL, id, email, NULL FROM auth.users WHERE created_at IS NOT NULL ORDER BY created_at DESC LIMIT 25)
        UNION ALL (SELECT 'paid', paid.created_at, paid.listing_id, l.name, paid.user_id, u.email, paid.amount_cents FROM paid
          LEFT JOIN public.listings l ON l.id = paid.listing_id LEFT JOIN auth.users u ON u.id = paid.user_id ORDER BY paid.created_at DESC LIMIT 25)
        UNION ALL (SELECT 'reviewed', r.created_at, r.target_listing_id, l.name, r.reviewer_user_id, NULL, r.rating FROM public.feedback_reviews r
          JOIN public.listings l ON l.id = r.target_listing_id ORDER BY r.created_at DESC LIMIT 25)
      ) every ORDER BY at DESC LIMIT 40) row)
  )
$$;

CREATE FUNCTION public.owner_listing_record(target uuid) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT jsonb_build_object(
    'gifted', EXISTS (SELECT FROM public.point_ledger WHERE listing_id = target AND starts_with(source_ref, 'gift:' || target || ':') AND NOT is_revoked)
      AND NOT EXISTS (SELECT FROM public.point_ledger WHERE listing_id = target AND bucket = 'base' AND NOT is_revoked AND NOT starts_with(source_ref, 'gift:')),
    'checkout_open', EXISTS (SELECT FROM public.digivated_v2_checkout c WHERE c.listing_id = target AND c.expires_at > now()
      AND NOT EXISTS (SELECT FROM public.digivated_v2_payments p WHERE p.checkout_id = c.id)),
    'points', (SELECT coalesce(jsonb_agg(to_jsonb(row) ORDER BY row.at DESC), '[]'::jsonb) FROM (
      SELECT p.id, p.bucket, p.points, p.amount_cents AS cents, p.created_at AS at, p.expires_at, p.is_revoked AS revoked,
        p.is_revoked AND (SELECT a.command FROM public.owner_actions a WHERE a.subject = target AND a.command IN ('points_taken','points_returned')
          AND a.detail->'entries' ? p.id::text ORDER BY a.id DESC LIMIT 1) IS NOT DISTINCT FROM 'points_taken' AS taken
      FROM public.point_ledger p WHERE p.listing_id = target ORDER BY p.created_at DESC LIMIT 1000) row),
    'clicks', (SELECT coalesce(jsonb_agg(jsonb_build_object('day', day, 'clicks', coalesce(c.clicks, 0)) ORDER BY day), '[]'::jsonb)
      FROM generate_series((now() AT TIME ZONE 'UTC')::date - 29, (now() AT TIME ZONE 'UTC')::date, interval '1 day') day
      LEFT JOIN public.digivated_v2_daily_clicks c ON c.listing_id = target AND c.click_date = day::date),
    'log', (SELECT coalesce(jsonb_agg(to_jsonb(row) ORDER BY row.at DESC), '[]'::jsonb) FROM (
      SELECT * FROM (
        SELECT happened_at AS at, command, jsonb_build_object('from', previous_status, 'date', previous_date) AS detail
          FROM public.owner_listing_history WHERE listing_id = target
        UNION ALL SELECT happened_at, command, detail - 'entries' FROM public.owner_actions WHERE subject = target
      ) every ORDER BY at DESC LIMIT 40) row)
  )
$$;

CREATE FUNCTION public.owner_person_record(target uuid) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT jsonb_build_object(
    'id', u.id, 'email', u.email, 'joined', u.created_at, 'last_seen', u.last_sign_in_at, 'verified', u.email_confirmed_at IS NOT NULL,
    'blocked', coalesce(u.banned_until > now(), false), 'providers', coalesce(u.raw_app_meta_data->'providers', '[]'::jsonb),
    'name', left(coalesce(u.raw_user_meta_data->>'full_name', u.raw_user_meta_data->>'name'), 80),
    'wallet', coalesce(m.wallet_points, 0), 'founder', coalesce(m.is_founding_maker, false), 'gift_left', public.owner_gift_left(u.id),
    'upvotes', (SELECT count(*) FROM public.digivated_v2_upvotes v WHERE v.user_id = u.id AND v.is_active),
    'reviews', (SELECT count(*) FROM public.feedback_reviews r WHERE r.reviewer_user_id = u.id),
    'streak', (SELECT current_day FROM public.discovery_streaks s WHERE s.user_id = u.id),
    'wallet_log', (SELECT coalesce(jsonb_agg(to_jsonb(row) ORDER BY row.at DESC), '[]'::jsonb) FROM (
      SELECT w.created_at AS at, w.delta_points AS points, w.reason, l.name AS listing FROM public.wallet_transactions w
      LEFT JOIN public.listings l ON l.id = w.listing_id WHERE w.user_id = u.id ORDER BY w.created_at DESC LIMIT 50) row),
    'log', (SELECT coalesce(jsonb_agg(jsonb_build_object('at', a.happened_at, 'command', a.command, 'detail', a.detail) ORDER BY a.id DESC), '[]'::jsonb)
      FROM public.owner_actions a WHERE a.subject = u.id)
  )
  FROM auth.users u LEFT JOIN public.digivated_v2_users m ON m.id = u.id WHERE u.id = target
$$;

CREATE FUNCTION public.owner_log() RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT coalesce(jsonb_agg(to_jsonb(row) ORDER BY row.at DESC), '[]'::jsonb) FROM (
    SELECT every.*, l.name AS listing, u.email FROM (
      SELECT happened_at AS at, command, listing_id AS subject, jsonb_build_object('from', previous_status, 'date', previous_date) AS detail FROM public.owner_listing_history
      UNION ALL SELECT happened_at, command, subject, detail - 'entries' FROM public.owner_actions
    ) every LEFT JOIN public.listings l ON l.id = every.subject LEFT JOIN auth.users u ON u.id = every.subject
    ORDER BY every.at DESC LIMIT 120
  ) row
$$;

DO $$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY[
    'owner_listing_change(uuid,jsonb,text,date)', 'owner_listing_roster()', 'owner_points_change(uuid,uuid[],boolean,text)', 'owner_gift_left(uuid)',
    'owner_wallet_change(uuid,integer,text,uuid)', 'owner_founder_change(uuid,boolean)', 'owner_review_change(uuid,boolean)',
    'owner_sponsor_change(integer,uuid,text,jsonb)', 'owner_people()', 'owner_pulse()', 'owner_listing_record(uuid)', 'owner_person_record(uuid)', 'owner_log()'
  ] LOOP
    EXECUTE 'REVOKE ALL ON FUNCTION public.' || f || ' FROM PUBLIC, anon, authenticated';
    EXECUTE 'GRANT EXECUTE ON FUNCTION public.' || f || ' TO service_role';
  END LOOP;
END $$;
COMMIT;
