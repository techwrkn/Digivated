BEGIN;

-- Auth identities are managed by Supabase. V2 balances live in a dedicated table
-- so existing community profiles and Redis project records keep their contracts.
CREATE TABLE public.digivated_v2_users (
  id uuid PRIMARY KEY,
  wallet_points integer NOT NULL DEFAULT 0 CHECK (wallet_points >= 0),
  is_founding_maker boolean NOT NULL DEFAULT false
);

CREATE TYPE public.listing_status AS ENUM ('queued', 'active', 'paused', 'deleted');
CREATE TABLE public.listings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.digivated_v2_users(id) ON DELETE RESTRICT,
  slug text UNIQUE NOT NULL,
  name text NOT NULL,
  tagline text NOT NULL,
  description text,
  url text NOT NULL,
  logo_url text,
  category_slug text NOT NULL DEFAULT 'ai',
  status public.listing_status NOT NULL DEFAULT 'queued',
  is_paid boolean NOT NULL DEFAULT false,
  is_dofollow boolean NOT NULL DEFAULT false,
  queue_release_date date,
  launched_at timestamptz,
  free_expires_at timestamptz,
  badge_url text,
  badge_active boolean NOT NULL DEFAULT false,
  badge_fail_streak integer NOT NULL DEFAULT 0,
  badge_last_checked_at timestamptz,
  total_points integer NOT NULL DEFAULT 0,
  permanent_points integer NOT NULL DEFAULT 0,
  today_points integer NOT NULL DEFAULT 0,
  expiring_7d_points integer NOT NULL DEFAULT 0,
  next_expiry_at timestamptz,
  outbound_clicks integer NOT NULL DEFAULT 0,
  rating_avg numeric(3,2) NOT NULL DEFAULT 0,
  rating_count integer NOT NULL DEFAULT 0,
  legacy_ref text UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_listings_all_time ON public.listings (status, total_points DESC, created_at, id);
CREATE INDEX idx_listings_today ON public.listings (status, today_points DESC, created_at, id);
CREATE INDEX idx_listings_user ON public.listings (user_id, created_at);

CREATE TYPE public.point_bucket AS ENUM (
  'base', 'bought', 'wallet_spend', 'daily_sub', 'referral_visit',
  'referral_buyer', 'feedback', 'badge_bonus', 'streak_bonus'
);
CREATE TABLE public.point_ledger (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  listing_id uuid NOT NULL REFERENCES public.listings(id) ON DELETE RESTRICT,
  bucket public.point_bucket NOT NULL,
  points integer NOT NULL CHECK (points > 0),
  amount_cents integer NOT NULL DEFAULT 0 CHECK (amount_cents >= 0),
  source_ref text NOT NULL UNIQUE,
  is_revoked boolean NOT NULL DEFAULT false,
  expires_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_ledger_active ON public.point_ledger (listing_id, is_revoked, expires_at);
CREATE INDEX idx_ledger_today ON public.point_ledger (listing_id, created_at);

CREATE TABLE public.wallet_transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.digivated_v2_users(id) ON DELETE RESTRICT,
  delta_points integer NOT NULL CHECK (delta_points <> 0),
  amount_cents integer NOT NULL DEFAULT 0,
  reason text NOT NULL,
  listing_id uuid REFERENCES public.listings(id) ON DELETE RESTRICT,
  source_ref text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.referral_visits (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  listing_id uuid NOT NULL REFERENCES public.listings(id) ON DELETE RESTRICT,
  visitor_hash text NOT NULL,
  converted_to_paid boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (listing_id, visitor_hash)
);
CREATE TABLE public.digivated_v2_daily_clicks (
  click_date date NOT NULL,
  listing_id uuid NOT NULL REFERENCES public.listings(id) ON DELETE RESTRICT,
  clicks integer NOT NULL DEFAULT 0 CHECK (clicks >= 0),
  PRIMARY KEY (click_date, listing_id)
);
CREATE TABLE public.feedback_reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reviewer_user_id uuid NOT NULL,
  reviewer_listing_id uuid REFERENCES public.listings(id) ON DELETE RESTRICT,
  target_listing_id uuid NOT NULL REFERENCES public.listings(id) ON DELETE RESTRICT,
  rating integer NOT NULL CHECK (rating BETWEEN 1 AND 5),
  body text NOT NULL CHECK (char_length(body) BETWEEN 60 AND 3000),
  is_verified boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (reviewer_user_id, target_listing_id)
);
CREATE INDEX idx_reviews_reviewer ON public.feedback_reviews (reviewer_user_id, created_at);
CREATE INDEX idx_reviews_target ON public.feedback_reviews (target_listing_id);

CREATE TABLE public.daily_subscriptions (
  listing_id uuid NOT NULL REFERENCES public.listings(id) ON DELETE RESTRICT,
  provider_sub_id text PRIMARY KEY,
  status text NOT NULL,
  current_period_end timestamptz NOT NULL,
  provider_version bigint NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.sponsor_slots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slot_position integer NOT NULL CHECK (slot_position BETWEEN 1 AND 10),
  advertiser_name text NOT NULL,
  tagline text NOT NULL,
  target_url text NOT NULL,
  logo_url text,
  is_dofollow boolean NOT NULL DEFAULT false,
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL CHECK (ends_at > starts_at),
  is_active boolean NOT NULL DEFAULT true,
  provider_sub_id text UNIQUE,
  provider_version bigint NOT NULL DEFAULT 0
);
CREATE UNIQUE INDEX idx_sponsor_active_position ON public.sponsor_slots (slot_position) WHERE is_active;
CREATE TABLE public.discovery_streaks (
  user_id uuid PRIMARY KEY,
  current_day integer NOT NULL DEFAULT 1,
  banked_points integer NOT NULL DEFAULT 0,
  assigned_ids uuid[] NOT NULL DEFAULT '{}',
  visited_today_ids uuid[] NOT NULL DEFAULT '{}',
  rated_today_ids uuid[] NOT NULL DEFAULT '{}',
  daily_ratings jsonb NOT NULL DEFAULT '{}'::jsonb,
  activity_date date,
  last_completed_date date,
  frozen_until date,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.daily_snapshots (
  snapshot_date date PRIMARY KEY,
  total_spent_cents integer NOT NULL DEFAULT 0,
  total_clicks integer NOT NULL DEFAULT 0,
  rankings jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.digivated_v2_payments (
  source_ref text PRIMARY KEY,
  checkout_id uuid,
  user_id uuid,
  amount_cents integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.digivated_v2_checkout (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  kind text NOT NULL,
  listing_id uuid REFERENCES public.listings(id) ON DELETE RESTRICT,
  amount_cents integer NOT NULL CHECK (amount_cents > 0),
  points integer NOT NULL DEFAULT 0,
  slot_position integer CHECK (slot_position BETWEEN 1 AND 10),
  dofollow boolean NOT NULL DEFAULT false,
  referral_listing_id uuid REFERENCES public.listings(id) ON DELETE RESTRICT,
  visitor_hash text,
  provider_sub_id text UNIQUE,
  expires_at timestamptz NOT NULL DEFAULT now() + interval '35 minutes',
  created_at timestamptz NOT NULL DEFAULT now(),
  request_id uuid NOT NULL,
  UNIQUE (user_id, request_id)
);

DO $$
DECLARE table_name text;
BEGIN
  FOREACH table_name IN ARRAY ARRAY[
    'digivated_v2_users','listings','point_ledger','wallet_transactions','referral_visits',
    'digivated_v2_daily_clicks','feedback_reviews','daily_subscriptions','sponsor_slots','discovery_streaks','daily_snapshots',
    'digivated_v2_payments','digivated_v2_checkout'
  ] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', table_name);
    EXECUTE format('REVOKE ALL ON public.%I FROM anon, authenticated', table_name);
    EXECUTE format('GRANT ALL ON public.%I TO service_role', table_name);
  END LOOP;
END $$;

CREATE FUNCTION public.recalculate_listing_scores(target_listing_id uuid)
RETURNS void LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  PERFORM 1 FROM public.listings WHERE id = target_listing_id FOR UPDATE;
  UPDATE public.listings AS l
  SET total_points = totals.total,
      permanent_points = totals.permanent,
      today_points = totals.today,
      expiring_7d_points = totals.expiring,
      next_expiry_at = totals.next_expiry
  FROM (
    SELECT coalesce(sum(points), 0) AS total,
      coalesce(sum(points) FILTER (WHERE expires_at IS NULL AND bucket <> 'badge_bonus'), 0) AS permanent,
      coalesce(sum(points) FILTER (WHERE created_at >= date_trunc('day', now(), 'UTC')), 0) AS today,
      coalesce(sum(points) FILTER (WHERE expires_at <= now() + interval '7 days'), 0) AS expiring,
      min(expires_at) AS next_expiry
    FROM public.point_ledger
    WHERE listing_id = target_listing_id AND NOT is_revoked
      AND (expires_at IS NULL OR expires_at > now())
  ) totals
  WHERE l.id = target_listing_id;
END;
$$;
REVOKE ALL ON FUNCTION public.recalculate_listing_scores(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.recalculate_listing_scores(uuid) TO service_role;
COMMIT;
