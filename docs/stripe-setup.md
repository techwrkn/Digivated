# Stripe payments

Starter ($3) and Pro ($5) are one-time purchases on Stripe-hosted Checkout. Digivated never sees card details. A signed webhook records each sale against the Digivated account that started the checkout, and that account's plan updates within seconds. There is nothing to verify by hand and no license key.

## How it works

1. A signed-in visitor presses **Get Starter** or **Get Pro** (Plans page or launch form). The browser sends only the plan name to `POST /api/stripe-checkout`.
2. The server checks the account, picks the price from its own settings, and creates a Checkout Session tied to the account (`client_reference_id`, `metadata.account_id`, email locked to the account email). It returns the `checkout.stripe.com` URL.
3. After payment Stripe calls `POST /api/stripe-webhook`. The handler verifies the signature on the raw body, confirms the session is paid, in USD, for exactly the list price (or less only with a promotion code), and then writes the sale record and refreshes the plan cache.
4. Refunds, disputes and won/lost disputes update the same record, so a refund removes the plan and a won dispute restores it.

Code: `server/stripe-billing.mjs` (rules), `server/stripe-handlers.mjs` (endpoints), `server/plans.mjs` (plan lookup), `src/scripts/stripe-checkout.js` (browser helper).

What is stored in Redis: plan, opaque account ID, amount, status and the Stripe payment intent ID. No email address, name or card data. Stripe remains the record for receipts and tax.

## Environment variables (Vercel, Production)

| Variable | Value |
| --- | --- |
| `STRIPE_ENABLED` | `true` once everything below is set. Checkout stays closed otherwise. |
| `STRIPE_SECRET_KEY` | A **restricted** key (`rk_live_...`) with **Checkout Sessions: Write**, **Subscriptions: Write**, **Charges: Read** and **Invoices: Read**. |
| `STRIPE_WEBHOOK_SECRET` | The signing secret (`whsec_...`) of the webhook endpoint below. |
| `STRIPE_PRICE_STARTER` | `price_1UgtJSAGwf8dWsF06gEKaMQk` ($3, "Digivated Starter") |
| `STRIPE_PRICE_PRO` | `price_1UgtJTAGwf8dWsF0SnYoZn32` ($5, "Digivated Pro") |

`APP_ORIGIN` must already be `https://digivated.com`.

## Webhook endpoint

Stripe Dashboard > Developers > Webhooks > Add endpoint:

- URL: `https://digivated.com/api/stripe-webhook`
- Events: `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `charge.refunded`, `charge.dispute.created`, `charge.dispute.closed`, `invoice.paid`, `customer.subscription.updated`, `customer.subscription.deleted`

The endpoint can use any Stripe API version: invoices are read back in the version the code expects.

## Hourly check

`/api/cron/sync-payments` (`server/stripe-sync.mjs`) reads Stripe's paid charges from the last 90 days at 25 minutes past every hour. It records any payment the webhook missed on the day it was paid, corrects an amount that differs, and holds full refunds. The Money screen at `/admin` shows the last result and can run the same check.

## Subscriptions

Always on Today renews every month and a sponsor slot every week. Makers cancel them in their dashboard, under Settings (`server/v2-plans.mjs`, `/api/checkout?action=plans`):

- **Cancel** lets the plan run to the last day that is paid for. **Keep it** undoes that until then.
- When the last payment was refused, **Cancel now** ends the plan at once, so Stripe stops trying the card.
- Deleting an account ends its plans first. If Stripe can't do that, nothing is deleted and the maker is told.

All of this needs **Subscriptions: Write** on the key. Without it, makers see a link that emails you instead of a button, and the Money screen says so. The hourly check looks again, so the buttons come back within the hour. Changing a key's permissions doesn't change the key, so nothing in Vercel has to be updated.

## Go-live checklist

1. Set the five variables above in Vercel (Production), then redeploy.
2. Make a real $3 purchase with your own account, confirm the plan unlocks and the receipt arrives, then refund it in Stripe and confirm the plan goes back to Free.
3. Confirm the Plans page buttons are enabled (they read "Unavailable right now" while checkout is closed).

## Test mode

Use `sk_test_` / `whsec_` values and test-mode price IDs on a Preview deployment. The same code runs; Stripe's test card `4242 4242 4242 4242` completes a purchase.

## Legacy

The Prompt Packet (`/access`) still verifies Gumroad license keys through `GUMROAD_PRODUCT_ID`. It is disabled by default (`ACCESS_ENABLED=false`) and is the only remaining Gumroad dependency. Everything else about Gumroad was removed. Older Gumroad notes under `docs/` are historical.
