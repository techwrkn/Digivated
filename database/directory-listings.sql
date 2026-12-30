-- Owner-listed directories. Runtime storage is Redis (same store as
-- submissions and Stripe sale records); this migration is the durable schema
-- of record for a future Supabase move and documents every field the code
-- writes. Statuses: pending_badge, pending_payment, active_badge,
-- active_paid, suspended_badge, suspended_payment, spam, rejected.
create table if not exists public.directory_listings (
  id uuid primary key,
  name text not null,
  slug text not null unique,
  domain text not null unique,
  url text not null,
  submit_url text not null,
  badge_url text not null,
  description text not null,
  category text not null,
  entry_price_cents integer not null default 0,
  email text not null,
  logo text,
  status text not null check (status in ('pending_badge','pending_payment','active_badge','active_paid','suspended_badge','suspended_payment','spam','rejected')),
  source text not null default 'owner',
  token_hash text not null,
  badge_failures integer not null default 0,
  badge_verified_at timestamptz,
  badge_checked_at timestamptz,
  badge_rel text,
  stripe_product_id text,
  stripe_price_id text,
  stripe_session_id text unique,
  stripe_payment_intent_id text unique,
  stripe_customer_id text,
  paid_at timestamptz,
  checkout_attempts integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table if not exists public.directory_listing_audit (
  id bigint generated always as identity primary key,
  listing_id uuid not null references public.directory_listings(id),
  event text not null,
  detail jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists directory_listings_status_idx on public.directory_listings(status);
create index if not exists directory_listing_audit_listing_idx on public.directory_listing_audit(listing_id, created_at);
alter table public.directory_listings enable row level security;
alter table public.directory_listing_audit enable row level security;
