# Digivated v2 Preview

The Wall uses Astro’s static pages and the repository’s Vercel Node functions. It reuses Digivated’s existing services: Supabase Auth for accounts, the existing Digivated Supabase project for the Wall’s own tables (wallet, ledger, listings and lifecycle), and the existing Stripe account and `/api/stripe-webhook` endpoint for every purchase. Threads, News and the existing Project Directory keep their routes and storage.

## Configuration

| Variable | Purpose |
| --- | --- |
| `COMMUNITY_SUPABASE_URL`, `COMMUNITY_SUPABASE_PUBLISHABLE_KEY` | Existing Digivated sign-in configuration. The Wall’s tables live in the same project |
| `COMMUNITY_SUPABASE_SECRET_KEY` | Server-side Supabase secret key. The Wall’s tables are private to it |
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` | Existing Stripe configuration. Outside production only test-mode keys (`sk_test_`) are accepted, so a preview cannot take a real payment |
| `REFERRAL_HASH_SALT` | Stable random value of at least 24 characters |
| `CRON_SECRET` | Bearer secret for the cron handlers and the one-off import |
| `DIGIVATED_V2_ORIGIN` | Optional explicit Preview origin. Defaults to Vercel’s branch URL |
| `SUBMISSIONS_REDIS_REST_URL`, `SUBMISSIONS_REDIS_REST_TOKEN` | Existing project, maker, Threads and News storage |

Optional overrides: `DIGIVATED_V2_SUPABASE_URL` with `DIGIVATED_V2_SUPABASE_SECRET_KEY`, and `DIGIVATED_V2_STRIPE_SECRET_KEY` with `DIGIVATED_V2_STRIPE_WEBHOOK_SECRET`, move the Wall to a separate database or Stripe account without a code change.

The v2 SQL migrations in `supabase/migrations/2026121*_digivated_v2*.sql` and `20261220_digivated_v2_logos.sql` are applied to the existing Digivated Supabase project. They only add new tables and functions, all closed to the public `anon` and `authenticated` roles, plus the public `wall-logos` storage bucket.

New listings require an uploaded logo. The browser shrinks it to at most 256px; the server checks it is a real PNG, JPEG or WebP under 300 KB and stores it in `wall-logos` under a random name. Logo links to other sites are not accepted, because the site's `img-src` policy only allows its own domain and its Supabase project.

## Stripe webhook

Wall purchases carry `digivated_v2_checkout` metadata and arrive on the existing `/api/stripe-webhook`, which hands them to the Wall and keeps handling Starter and Pro sales as before. The Stripe endpoint must send `checkout.session.completed`, `invoice.paid`, `customer.subscription.updated` and `customer.subscription.deleted` (the last three are needed for Always on Today and sponsor renewals). `/api/webhooks/payments` still works as a dedicated endpoint.

To test purchases on a preview, add test-mode `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET` for Preview, and create a test-mode Stripe webhook pointing at the preview’s `/api/stripe-webhook`. Vercel Deployment Protection blocks Stripe unless you add Vercel’s automation bypass to that webhook URL.

## Cron jobs

Vercel Cron invokes jobs on production deployments only. To run one in Preview, send a GET to `/api/cron/<job>` with `Authorization: Bearer <CRON_SECRET>` and any required Vercel protection bypass.

## Import existing projects and paid plans

`/api/cron/import-legacy` copies published Redis projects onto the Wall. It is not scheduled. A GET with the cron secret is a dry run that only reports counts; add `?apply=1` to write. `node scripts/import-digivated-v2.mjs --dry-run|--apply` runs the same import locally.

The importer identifies Starter and Pro purchasers from legacy Stripe sale records. It imports published projects with a verified account owner. Paid projects receive 15 permanent base points and Founding Maker attribution. Repeat runs use stable references, so running it again is safe. Legacy projects without a verified owner stay in the existing directory. The 30-day free expiry applies only to new free launches.

## Local checks

Run `npm run typecheck`, `npm run lint`, `npm run build`, and `npm test`. The v2 integration test applies the migrations to a disposable PostgreSQL instance through PGlite and exercises the transactional pricing, ledger, idempotency, referrals, badge lifecycle, cron jobs and database permissions.
