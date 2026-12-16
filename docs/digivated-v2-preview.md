# Digivated v2 Preview

The Wall uses Astro’s static pages and the repository’s Vercel Node functions. Supabase Auth continues to supply account IDs. The Wall’s wallet, ledger and lifecycle use a separately configured Supabase database. Threads, News and the existing Project Directory use their existing routes and storage.

## Configure the Vercel Preview environment

| Variable | Purpose |
| --- | --- |
| `DIGIVATED_V2_SUPABASE_URL` | URL for an isolated Supabase project or database branch |
| `DIGIVATED_V2_SUPABASE_SECRET_KEY` | Server-side secret for the isolated database |
| `DIGIVATED_V2_STRIPE_SECRET_KEY` | Stripe test-mode secret. Needs Checkout Session write and Subscription read access |
| `DIGIVATED_V2_STRIPE_WEBHOOK_SECRET` | Signing secret for the test-mode v2 webhook |
| `REFERRAL_HASH_SALT` | Stable random value of at least 24 characters |
| `CRON_SECRET` | Bearer secret for the six cron handlers |
| `DIGIVATED_V2_ORIGIN` | Optional explicit Preview origin. Defaults to Vercel’s branch URL |
| `COMMUNITY_SUPABASE_URL`, `COMMUNITY_SUPABASE_PUBLISHABLE_KEY` | The existing Digivated sign-in configuration |
| `SUBMISSIONS_REDIS_REST_URL`, `SUBMISSIONS_REDIS_REST_TOKEN` | Existing project, maker, Threads and News storage. Use an isolated copy when testing writes to legacy features |

Apply the three SQL migrations in `supabase/migrations/` in filename order to the isolated database. Database credentials stay server-side. Add the Preview sign-in callback origin to the existing Supabase Auth redirect allow list if required by your sign-in method. Use Stripe event payload version `2024-06-20` for this destination and subscribe to `checkout.session.completed`, `invoice.paid`, `customer.subscription.updated` and `customer.subscription.deleted`. Point it to the Preview’s `/api/webhooks/payments`. When Vercel Deployment Protection is enabled, configure Vercel’s automation bypass for this webhook destination.

Vercel Cron automatically invokes jobs on production deployments. To exercise one in Preview, send a GET to `/api/cron/<job>` with the Preview’s `Authorization: Bearer …` header and any required Vercel protection bypass. Use a test clock or historical fixtures in your isolated database to exercise consent, renewal, seven daily badge failures, 30-day free expiry and snapshot rollover.

## Import existing projects and paid plans

The import reads existing Redis project and Stripe-sale records and writes only through the v2 transaction RPC. Start with `node --env-file=<local-file> scripts/import-digivated-v2.mjs --dry-run`. Then use `--apply` with the isolated database variables and `VERCEL_ENV=preview`. Choose credentials for the source Redis and the destination database independently.

The importer identifies Starter and Pro purchasers from active legacy Stripe sale records. It imports published projects with an existing verified account owner. Paid projects receive 15 permanent base points and Founding Maker attribution. Repeat runs use stable references. Legacy projects without a verified owner stay available in the existing directory. Legacy free projects imported into v2 keep their existing publication dates and visibility. The 30-day expiry applies to new v2 free launches.

## Local checks

Run `npm run typecheck`, `npm run lint`, `npm run build`, and `npm test`. The v2 integration test applies the migrations to a disposable PostgreSQL instance through PGlite and exercises the transactional pricing, ledger, idempotency, referrals, badge lifecycle, cron jobs and database permissions. The Astro check excludes Deno-hosted Supabase Edge Functions because they use a different runtime.
