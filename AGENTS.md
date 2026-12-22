# AGENTS.md — Digivated v2 Architecture & Rules

## Product & Pricing Rules (Source of Truth)
- **Unit Rate:** `$0.10 = 1 pt` (`10 cents` per point).
- **Instant Launch:** `$1.00` (grants `10` permanent `base` points, skips the free FIFO queue, enables `dofollow`, and exempts from 30-day free deletion).
- **Direct Checkout Floor:** `$1.00` (`10 pts` minimum for direct card/checkout payments).
- **Prepaid Point Wallet:** Users can top up packs (`$2 -> 20 pts`, `$5 -> 55 pts`, `$10 -> 120 pts`) and spend as little as `1 pt` (`$0.10`) for 1-click "Snipe" overtakes when a competitor is less than `10 pts` ahead.
- **Always on Today Subscription:** `$3.00/mo` (credits `+1` permanent point daily at `00:01 UTC`, ensuring daily presence on Today LIVE + `dofollow`).
- **Sponsor Slots:** Up to 10 fixed slots at `$3.00/wk` (`+$2.00/wk` for `dofollow`). Booking buys placement. Eligible clicks earn the project standard referred visitor points.
- **Earned & Conditional Points:**
  - Upvote: `+1 pt` while the upvote stays (one per signed-in account and product, never your own; max 30 new upvotes per account per day; taking it back revokes the point).
  - Unique referred visitor: `+1 pt` (expires in 30d).
  - Referred buyer conversion: `+5 pts` (expires in 180d).
  - Verified feedback review on another product: `+2 pts` (max 5 reviews / 10 pts per day; expires in 30d).
  - Verified HTML site badge: `+30 pts` (conditional; revoked after 7 consecutive daily check failures).
  - 30-Day Discovery Streak: Visit 5 assigned products/day (`+1 pt` per optional rating); Day 30 applies banked bonus (expires in 30d). 7-day Streak Freeze = `$0.50`.
- **Tie-Breaker:** Oldest `listings.created_at ASC` wins ties.

## UI & Design Constraints
- Follow a minimalist `whatdidyoumake.com` editorial aesthetic: single-column `max-w-[780px]` container, pure white/neutral surface, `border-neutral-200/80` hairline dividers, `tabular-nums` on all ranks/scores/prices, no multi-column sidebars or heavy card chrome.
- Preserve existing **Threads** and **News** features; integrate them into the top navigation alongside **The Wall**, **Daily Archive**, and **Free Tools**.
- Grandfather existing paid users (`$3` Starter / `$5` Pro) with `is_paid = true`, `is_dofollow = true`, `is_founding_maker = true`, and `15` permanent `base` points.

## Engineering & Safety Boundaries
- Do not mutate or delete historical rows in `point_ledger`; append new rows or set `is_revoked = true`, then call `recalculate_listing_scores(listing_id)`.
- Every webhook and wallet transaction must enforce idempotency via unique `source_ref`.
- Do not commit secrets or `.env` files. Run typecheck, lint, and production build before finishing.
