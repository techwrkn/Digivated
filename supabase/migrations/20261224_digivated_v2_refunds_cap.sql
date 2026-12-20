BEGIN;

-- A refunded or disputed payment takes back what it bought. Ledger rows are never deleted: they are
-- flagged is_revoked and the listing is rescored. Wallet packs are debited with an appended
-- transaction (never below zero). Each Stripe refund/dispute reference is applied once.
CREATE TABLE public.digivated_v2_revocations (
  source_ref text PRIMARY KEY,
  checkout_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.digivated_v2_revocations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.digivated_v2_revocations FROM anon, authenticated;
GRANT ALL ON public.digivated_v2_revocations TO service_role;

CREATE FUNCTION public.digivated_v2_revoke(checkout_id uuid, reference text)
RETURNS jsonb LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  checkout public.digivated_v2_checkout%ROWTYPE;
  pay text;
  hit uuid;
  taken int;
BEGIN
  PERFORM pg_advisory_xact_lock(27181216);
  SELECT * INTO checkout FROM public.digivated_v2_checkout WHERE id = checkout_id FOR UPDATE;
  IF checkout.id IS NULL THEN RETURN '{"ignored":true}'; END IF;
  SELECT source_ref INTO pay FROM public.digivated_v2_payments
    WHERE digivated_v2_payments.checkout_id = checkout.id AND source_ref LIKE 'checkout:%' LIMIT 1;
  IF pay IS NULL THEN RETURN '{"ignored":true}'; END IF;
  INSERT INTO public.digivated_v2_revocations(source_ref, checkout_id) VALUES (reference, checkout.id)
    ON CONFLICT DO NOTHING RETURNING digivated_v2_revocations.checkout_id INTO hit;
  IF hit IS NULL THEN RETURN '{"duplicate":true}'; END IF;
  IF checkout.listing_id IS NOT NULL THEN
    UPDATE public.point_ledger SET is_revoked = true
      WHERE listing_id = checkout.listing_id AND source_ref = pay AND NOT is_revoked;
  END IF;
  IF checkout.referral_listing_id IS NOT NULL THEN
    UPDATE public.point_ledger SET is_revoked = true
      WHERE listing_id = checkout.referral_listing_id AND NOT is_revoked AND source_ref IN (
        SELECT 'buyer:' || rv.id FROM public.referral_visits rv
        WHERE rv.listing_id = checkout.referral_listing_id AND rv.visitor_hash = checkout.visitor_hash);
    PERFORM public.recalculate_listing_scores(checkout.referral_listing_id);
  END IF;
  IF checkout.listing_id IS NOT NULL THEN PERFORM public.recalculate_listing_scores(checkout.listing_id); END IF;
  IF checkout.kind = 'wallet_topup' THEN
    SELECT least(wallet_points, checkout.points) INTO taken FROM public.digivated_v2_users WHERE id = checkout.user_id;
    IF coalesce(taken, 0) > 0 THEN
      INSERT INTO public.wallet_transactions(user_id, delta_points, reason, source_ref)
        VALUES (checkout.user_id, -taken, 'refund', 'revoke:' || reference);
      UPDATE public.digivated_v2_users SET wallet_points = wallet_points - taken WHERE id = checkout.user_id;
    END IF;
  END IF;
  RETURN jsonb_build_object('ok', true, 'kind', checkout.kind);
END;
$$;
REVOKE ALL ON FUNCTION public.digivated_v2_revoke(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.digivated_v2_revoke(uuid, text) TO service_role;

-- Visitor points per listing are capped at 100 a day. Clicks are still counted and redirected.
CREATE OR REPLACE FUNCTION public.digivated_v2_referral(target uuid, visitor text)
RETURNS jsonb LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF visitor IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.listings l
    JOIN public.digivated_v2_user_visitors v ON v.user_id = l.user_id
    WHERE l.id = target AND v.visitor_hash = visitor
  ) THEN
    RETURN jsonb_build_object('own', true);
  END IF;
  IF visitor IS NOT NULL AND (
    SELECT count(*) FROM public.point_ledger
    WHERE listing_id = target AND bucket = 'referral_visit' AND NOT is_revoked
      AND created_at >= date_trunc('day', now(), 'UTC')) >= 100 THEN
    visitor := NULL;
  END IF;
  RETURN public.digivated_v2_action('referral', NULL, jsonb_build_object('listing', target, 'visitor', visitor));
END;
$$;

COMMIT;
