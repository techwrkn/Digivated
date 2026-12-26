BEGIN;

-- Each signed event identifies a Stripe payment intent. A dispute can arrive
-- before Checkout fulfillment, so retain its state independently of the order.
CREATE TABLE public.digivated_v2_disputes (
  dispute_id text PRIMARY KEY,
  intent text NOT NULL,
  outcome text NOT NULL CHECK (outcome IN ('open','lost','won'))
);
CREATE INDEX ON public.digivated_v2_disputes(intent);
ALTER TABLE public.digivated_v2_disputes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.digivated_v2_disputes FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.digivated_v2_disputes TO service_role;

ALTER TABLE public.digivated_v2_payments
  ADD COLUMN intent text,
  ADD COLUMN held boolean NOT NULL DEFAULT false,
  ADD COLUMN period_start timestamptz,
  ADD COLUMN period_end timestamptz,
  ADD COLUMN prior_listing jsonb,
  ADD COLUMN reaped_on_hold boolean NOT NULL DEFAULT false,
  ADD COLUMN hold_version integer NOT NULL DEFAULT 0;
CREATE UNIQUE INDEX ON public.digivated_v2_payments(intent) WHERE intent IS NOT NULL;
ALTER TABLE public.point_ledger ADD COLUMN payment_ref text REFERENCES public.digivated_v2_payments(source_ref);
CREATE INDEX ON public.point_ledger(payment_ref) WHERE payment_ref IS NOT NULL;
ALTER TABLE public.daily_subscriptions ADD COLUMN provider_status text;
ALTER TABLE public.sponsor_slots ADD COLUMN provider_active boolean;

CREATE FUNCTION public.digivated_v2_sync_dispute(ref text) RETURNS void
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  p public.digivated_v2_payments%ROWTYPE;
  c public.digivated_v2_checkout%ROWTYPE;
  blocked boolean;
  period_blocked boolean;
  paid_listing boolean;
  target uuid;
  pack_remaining integer;
  freeze_end date;
  purchase record;
BEGIN
  SELECT * INTO p FROM public.digivated_v2_payments WHERE source_ref = ref;
  IF p.checkout_id IS NULL THEN RETURN; END IF;
  SELECT * INTO c FROM public.digivated_v2_checkout WHERE id = p.checkout_id;
  SELECT EXISTS (SELECT 1 FROM public.digivated_v2_disputes WHERE intent=p.intent AND outcome <> 'won') INTO blocked;

  IF blocked <> p.held THEN
    UPDATE public.digivated_v2_payments SET held=blocked,hold_version=hold_version+1 WHERE source_ref=ref;
    UPDATE public.point_ledger SET is_revoked=blocked WHERE payment_ref=ref;
    FOR target IN SELECT DISTINCT listing_id FROM public.point_ledger WHERE payment_ref=ref LOOP
      PERFORM public.recalculate_listing_scores(target);
    END LOOP;
    IF c.kind='wallet_topup' THEN
      SELECT c.points - coalesce(sum(points),0) INTO pack_remaining FROM public.point_ledger
      WHERE payment_ref=ref AND bucket='wallet_spend';
      IF pack_remaining>0 THEN
        INSERT INTO public.wallet_transactions(user_id,delta_points,reason,source_ref)
          VALUES(c.user_id,CASE WHEN blocked THEN -pack_remaining ELSE pack_remaining END,'wallet_dispute',
            'wallet-dispute:' || ref || ':' || (p.hold_version+1));
      END IF;
      UPDATE public.digivated_v2_users SET wallet_points=wallet_points + CASE WHEN blocked THEN -pack_remaining ELSE pack_remaining END WHERE id=c.user_id;
    ELSIF c.kind='instant_launch' THEN
      SELECT EXISTS (SELECT 1 FROM public.point_ledger WHERE listing_id=c.listing_id AND bucket='base' AND NOT is_revoked) INTO paid_listing;
      UPDATE public.listings SET is_paid=paid_listing,
        status=CASE WHEN paid_listing AND (status='queued' OR (status='deleted' AND p.reaped_on_hold)) THEN 'active'::public.listing_status
          WHEN NOT paid_listing AND status='active' AND p.prior_listing->>'status'='queued'
            AND (p.prior_listing->>'queue_release_date')::date > (now() AT TIME ZONE 'UTC')::date THEN 'queued'::public.listing_status ELSE status END,
        queue_release_date=CASE WHEN paid_listing THEN NULL WHEN p.prior_listing->>'status'='queued' THEN (p.prior_listing->>'queue_release_date')::date ELSE queue_release_date END,
        free_expires_at=CASE WHEN paid_listing OR legacy_ref IS NOT NULL THEN NULL ELSE coalesce((p.prior_listing->>'free_expires_at')::timestamptz, launched_at + interval '30 days') END
      WHERE id=c.listing_id;
    ELSIF c.kind='streak_freeze' THEN
      FOR purchase IN SELECT pay.created_at FROM public.digivated_v2_payments pay
        JOIN public.digivated_v2_checkout ord ON ord.id=pay.checkout_id
        WHERE ord.kind='streak_freeze' AND ord.user_id=c.user_id AND pay.amount_cents>0 AND NOT pay.held
        ORDER BY pay.created_at,pay.source_ref LOOP
        freeze_end := greatest(freeze_end,(purchase.created_at AT TIME ZONE 'UTC')::date)+7;
      END LOOP;
      UPDATE public.discovery_streaks SET frozen_until=freeze_end WHERE user_id=c.user_id;
    END IF;
  END IF;

  IF c.kind IN ('always_on_today','sponsor_slot') THEN
    SELECT EXISTS (SELECT 1 FROM public.digivated_v2_payments WHERE checkout_id=c.id AND held
      AND period_start <= now() AND period_end > now()) INTO period_blocked;
    UPDATE public.daily_subscriptions SET status=CASE WHEN period_blocked THEN 'disputed' ELSE coalesce(provider_status,status) END WHERE provider_sub_id=c.provider_sub_id;
    UPDATE public.sponsor_slots s SET is_active=NOT period_blocked AND coalesce(provider_active,is_active) AND ends_at>now()
      AND NOT EXISTS (SELECT 1 FROM public.sponsor_slots other WHERE other.slot_position=s.slot_position AND other.id<>s.id AND other.is_active)
      WHERE provider_sub_id=c.provider_sub_id;
  END IF;
  IF c.kind IN ('instant_launch','always_on_today') THEN
    UPDATE public.listings SET is_dofollow=is_paid OR EXISTS (SELECT 1 FROM public.daily_subscriptions WHERE listing_id=c.listing_id AND status IN ('active','trialing') AND current_period_end>now()) WHERE id=c.listing_id;
  END IF;
END;
$$;

-- Attribute a wallet spend across the packs that actually funded it. A dispute
-- on one pack then affects only its share of a mixed purchase.
CREATE FUNCTION public.digivated_v2_fund_spend() RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
DECLARE
  pack record;
  remaining int := NEW.points;
  allocated int;
BEGIN
  IF NEW.bucket <> 'wallet_spend' OR NEW.payment_ref IS NOT NULL THEN RETURN NEW; END IF;
  FOR pack IN SELECT p.source_ref,c.points-coalesce((SELECT sum(pl.points) FROM public.point_ledger pl
      WHERE pl.payment_ref=p.source_ref AND pl.bucket='wallet_spend'),0) AS available
    FROM public.digivated_v2_payments p JOIN public.digivated_v2_checkout c ON c.id=p.checkout_id
    JOIN public.wallet_transactions w ON w.user_id=c.user_id AND w.source_ref=NEW.source_ref
    WHERE c.kind='wallet_topup' AND NOT p.held ORDER BY p.created_at,p.source_ref LOOP
    allocated := least(remaining,pack.available);
    IF allocated>0 THEN
      INSERT INTO public.point_ledger(listing_id,bucket,points,source_ref,payment_ref,created_at)
        VALUES(NEW.listing_id,NEW.bucket,allocated,NEW.source_ref || ':' || pack.source_ref,pack.source_ref,NEW.created_at);
      remaining := remaining-allocated;
    END IF;
    IF remaining=0 THEN RETURN NULL; END IF;
  END LOOP;
  NEW.points := remaining;
  RETURN NEW;
END;
$$;
CREATE TRIGGER fund_spend BEFORE INSERT ON public.point_ledger FOR EACH ROW EXECUTE FUNCTION public.digivated_v2_fund_spend();

-- Keep a contested sponsor's position available for reinstatement until the
-- paid period ends. A lost dispute releases it immediately.
CREATE FUNCTION public.digivated_v2_reserve_sponsor() RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
  IF NEW.kind='sponsor_slot' THEN
    SELECT n INTO NEW.slot_position FROM generate_series(1,10) n
    WHERE NOT EXISTS (SELECT 1 FROM public.sponsor_slots WHERE slot_position=n AND is_active)
      AND NOT EXISTS (SELECT 1 FROM public.digivated_v2_checkout WHERE slot_position=n AND expires_at>now()-interval '10 minutes')
      AND NOT EXISTS (SELECT 1 FROM public.digivated_v2_checkout c JOIN public.digivated_v2_payments p ON p.checkout_id=c.id
        JOIN public.digivated_v2_disputes d ON d.intent=p.intent WHERE c.slot_position=n AND d.outcome='open' AND p.period_end>now())
    ORDER BY n LIMIT 1;
    IF NEW.slot_position IS NULL THEN RAISE EXCEPTION 'All sponsor slots are booked.' USING ERRCODE='P0001'; END IF;
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER reserve_sponsor BEFORE INSERT ON public.digivated_v2_checkout FOR EACH ROW EXECUTE FUNCTION public.digivated_v2_reserve_sponsor();
REVOKE ALL ON FUNCTION public.digivated_v2_reserve_sponsor() FROM PUBLIC,anon,authenticated;

ALTER FUNCTION public.digivated_v2_action(text,uuid,jsonb) RENAME TO digivated_v2_base_action;
CREATE FUNCTION public.digivated_v2_action(operation text, actor uuid, input jsonb) RETURNS jsonb
LANGUAGE plpgsql SET search_path='' AS $$
DECLARE
  ref text := input->>'source';
  c public.digivated_v2_checkout%ROWTYPE;
  previous_listing jsonb;
  result jsonb;
  buyer_ref text;
  was_converted boolean;
  payment record;
BEGIN
  PERFORM pg_advisory_xact_lock(27181216);
  IF operation='dispute' THEN
    INSERT INTO public.digivated_v2_disputes(dispute_id,intent,outcome)
      VALUES(input->>'dispute',input->>'intent',input->>'outcome')
      ON CONFLICT(dispute_id) DO UPDATE SET outcome=excluded.outcome
      WHERE public.digivated_v2_disputes.outcome='open' AND public.digivated_v2_disputes.intent=excluded.intent;
    FOR payment IN SELECT source_ref FROM public.digivated_v2_payments WHERE intent=input->>'intent' LOOP
      PERFORM public.digivated_v2_sync_dispute(payment.source_ref);
    END LOOP;
    RETURN '{"ok":true}';
  END IF;
  IF operation='payment' THEN
    SELECT * INTO c FROM public.digivated_v2_checkout WHERE id=(input->>'checkout')::uuid;
    SELECT jsonb_build_object('free_expires_at',free_expires_at,'status',status,'queue_release_date',queue_release_date) INTO previous_listing FROM public.listings WHERE id=c.listing_id;
    SELECT 'buyer:' || id,converted_to_paid INTO buyer_ref,was_converted FROM public.referral_visits
      WHERE listing_id=c.referral_listing_id AND visitor_hash=c.visitor_hash;
  END IF;
  IF operation='reap-free' THEN
    UPDATE public.digivated_v2_payments pay SET reaped_on_hold=true FROM public.digivated_v2_checkout ord
      JOIN public.listings l ON l.id=ord.listing_id
      WHERE pay.checkout_id=ord.id AND ord.kind='instant_launch' AND pay.held AND l.status='active' AND NOT l.is_paid
        AND l.legacy_ref IS NULL AND l.free_expires_at<=now()
        AND NOT EXISTS(SELECT 1 FROM public.daily_subscriptions WHERE listing_id=l.id AND status IN ('active','trialing') AND current_period_end>now())
        AND NOT EXISTS(SELECT 1 FROM public.digivated_v2_checkout WHERE listing_id=l.id AND expires_at>now());
  END IF;
  result := public.digivated_v2_base_action(operation,actor,input);
  IF operation='payment' AND result->>'ok'='true' THEN
    UPDATE public.digivated_v2_payments SET intent=input->>'intent',prior_listing=previous_listing,
      period_start=(input->>'periodStart')::timestamptz,period_end=coalesce(input->>'grantPeriodEnd',input->>'periodEnd')::timestamptz WHERE source_ref=ref;
    UPDATE public.point_ledger SET payment_ref=ref WHERE source_ref=ref OR (NOT was_converted AND source_ref=buyer_ref AND payment_ref IS NULL);
    UPDATE public.daily_subscriptions SET provider_status=status WHERE provider_sub_id=input->>'subscription' AND provider_version=(input->>'version')::bigint;
    UPDATE public.sponsor_slots SET provider_active=is_active WHERE provider_sub_id=input->>'subscription' AND provider_version=(input->>'version')::bigint;
    PERFORM public.digivated_v2_sync_dispute(ref);
  ELSIF operation='daily-subs' THEN
    -- Bank each scheduled reward while the bank investigates. A win releases
    -- these same rows. A loss keeps them excluded from every leaderboard.
    INSERT INTO public.point_ledger(listing_id,bucket,points,source_ref,payment_ref,is_revoked)
      SELECT ord.listing_id,'daily_sub',1,'daily-sub:' || ord.listing_id || ':' || (now() AT TIME ZONE 'UTC')::date,pay.source_ref,true
      FROM public.digivated_v2_payments pay JOIN public.digivated_v2_checkout ord ON ord.id=pay.checkout_id
      JOIN public.daily_subscriptions sub ON sub.provider_sub_id=ord.provider_sub_id
      JOIN public.listings l ON l.id=ord.listing_id
      WHERE ord.kind='always_on_today' AND l.status='active' AND pay.held AND pay.period_start<=now() AND pay.period_end>now()
        AND sub.provider_status IN ('active','trialing') AND sub.current_period_end>now()
      ON CONFLICT (source_ref) DO NOTHING;
    UPDATE public.point_ledger pl SET payment_ref=(
      SELECT p.source_ref FROM public.digivated_v2_payments p JOIN public.digivated_v2_checkout ord ON ord.id=p.checkout_id
      WHERE ord.kind='always_on_today' AND ord.listing_id=pl.listing_id AND p.amount_cents>0 AND NOT p.held
        AND pl.created_at>=p.period_start AND pl.created_at<p.period_end ORDER BY p.created_at DESC LIMIT 1
    ) WHERE bucket='daily_sub' AND payment_ref IS NULL AND created_at>=date_trunc('day',now(),'UTC');
  END IF;
  RETURN result;
END;
$$;
REVOKE ALL ON FUNCTION public.digivated_v2_action(text,uuid,jsonb),public.digivated_v2_sync_dispute(text),public.digivated_v2_fund_spend() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.digivated_v2_action(text,uuid,jsonb),public.digivated_v2_sync_dispute(text) TO service_role;
COMMIT;
