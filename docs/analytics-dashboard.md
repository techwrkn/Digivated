# Digivated analytics workspace

Use one GA4 property for `digivated.com`. The production site sends page views and the product events below. The owner-only Numbers app at `/admin#numbers` uses the existing GA4 read-only connection for audience, traffic sources, top pages, and product actions. Choose 7, 28, or 90 complete days and compare with the preceding period. Campaign tracking builds tagged links and reports session attributed quality for the selected period: sessions, engaged sessions, signups, launches, checkouts, purchases and purchase revenue. Traffic sources show the same signup, launch, checkout, purchase and revenue quality beside sessions. Keep the reporting timezone consistent with the property timezone, and use a 28-day default comparison with the preceding 28 days. Exclude internal traffic in GA4 before judging acquisition or conversion trends.

## Reports Library

Create four collections in this order. Each report should show its date range, comparison period, and a plain-language title.

| Collection | Summary cards | Primary detail |
| --- | --- | --- |
| Audience | Active users, new users, sessions, engagement rate | Landing page; session source/medium; device category |
| Projects | Project opens, external site visits, feedback opens, submissions | Event count by project category; project directory landing page |
| Membership | Checkout clicks, verified access | `/membership` landing page, source/medium, checkout-click trend |
| News & creators | News category selections, creator posts, replies | News and creator page engagement; event count by category and media type |

Add the standard **Pages and screens**, **Landing page**, **Traffic acquisition**, and **User acquisition** reports to the relevant collections. Do not add custom cards that merely repeat the same page-view total. For membership, label `membership_checkout` as **checkout clicks**, not purchases; `membership_verified` is an existing purchase being verified and is not revenue.

## Event definitions

| Event | Trigger | Allowed detail |
| --- | --- | --- |
| `project_open` | Reader opens a project from the directory | `project_category` |
| `project_site_visit` | Reader chooses Visit website, the project outbound click | `project_category`, `placement` |
| `project_feedback_open` | Reader opens project feedback | `project_category` |
| `project_submit` | A project submission succeeds | `project_category` |
| `membership_checkout` | Reader opens the Gumroad checkout link | none |
| `membership_verified` | Site confirms a member's existing purchase | none |
| `checkout_started` | Stripe Checkout session created for a Floor offer | `checkout_type` |
| `purchase` | Server verifies a paid Stripe Checkout session for a Floor offer on the success return | `transaction_id` (checkout UUID), `value`, `currency`, `checkout_type`, `items` |
| `news_category_select` | Reader selects a News category | `news_category` |
| `creator_post_publish` | A new creator post succeeds | `media_type` |
| `creator_reply_publish` | A creator reply succeeds | none |
| `signup_complete` | A new account is created | none |
| `login_complete` | An existing account signs in | none |
| `launch_submit` | A Floor listing submission succeeds | `launch_type` |
| `queue_joined` | A free listing submission succeeds with queued status | `launch_type` |
| `launch_live` | An instant or immediately active launch is confirmed live in the maker flow | `launch_type` |
| `launch_live_seen` | The maker first sees a launch that went live in the last seven days in Your listings | `launch_type` |
| `review_complete` | A verified product review is saved | none |
| `project_feedback_complete` | Post visit project feedback is posted | none |
| `badge_verified` | The server confirms a previously unverified site badge | none |
| `badge_code_copied` | Badge HTML is copied successfully | `placement` |
| `referral_visitor` | A unique referral visitor was counted by the server and then opens Digivated within 30 minutes with analytics consent | none |
| `sponsor_click` | A sponsor slot or sponsor booking call to action is clicked | `placement` |
| `boost_used` | A wallet snipe succeeds or a paid boost purchase is server verified | `boost_type` |
| `discovery_streak_complete` | The signed in maker completes the five product Discovery Streak day | none |
| `ai_referral` | A consented session arrives from a known AI source | `ai_source` |

Register event-scoped custom dimensions named **Project category** (`project_category`), **News category** (`news_category`), **Media type** (`media_type`), **AI source** (`ai_source`), **Checkout type** (`checkout_type`), **Launch type** (`launch_type`), **Placement** (`placement`), and **Boost type** (`boost_type`) in GA4 Admin → Custom definitions before using them as report breakdowns. GA4 does not backfill custom-dimension values. No event sends a search query, email, license, user ID, listing ID, slug, name, referral code, review text, badge domain, sponsor name, or destination URL.

Only `signup_complete`, `launch_submit`, and `purchase` are key events. The newer product actions are supporting events, including `queue_joined`, `launch_live`, and `launch_live_seen`, so one launch is not counted as several conversions. A free queue release happens by cron with no browser or consent, so GA does not claim the release moment. `launch_live_seen` records the maker first seeing a recently live launch in Your listings, which can be later than release. Referral visitors are counted by the server for points even when GA cannot see them. The GA `referral_visitor` event needs the code free 30 minute marker, a Digivated page open, and analytics consent, so it undercounts server referral points by design. Floor purchases send a GA4 `purchase` event only after the authenticated server endpoint verifies the Stripe Checkout Session against the signed-in user and the server checkout record, so the amount and offer never come from the browser. This covers instant launch (including the $5 extra project), boosts, wallet top-ups, streak freezes, and the initial Always on Today and sponsor slot subscription payments. Subscription renewals are not counted in GA: they have no browser return, and Digivated does not store a GA client ID or consent state to attribute them honestly. Purchases made before this event existed are not backfilled, because their GA attribution cannot be reconstructed honestly; Stripe remains the revenue record for those.

## Verification after deployment

Use GA4 DebugView or Realtime on the production domain to confirm one event per successful action. Verify that checkout clicks are counted only when the verified Gumroad link is available and that membership verification does not count as a new purchase. Compare project-open events against the site’s project-view counters for direction only: the counters and GA4 use different collection rules, so exact totals need not match.

The existing service account has read-only reporting scope in Digivated's visitor counter. It cannot configure the GA4 Reports Library from this repository. A GA4 property Editor must create or edit those collections and custom dimensions in the Google Analytics interface.

## Source quality and campaign naming

Owner Analytics reads source quality with GA session attribution. Sessions and engaged sessions come from a session report. Signup, launch, checkout and purchase counts plus `purchaseRevenue` come from a separate event report grouped by the same session source, medium, campaign and content dimensions, then joined by those dimensions. That avoids multiplying sessions by events. It is still GA attribution, not a person level ledger: consent choices, thresholding, row limits, cross device use and later sessions can change what is credited. First touch acquisition remains available in GA User acquisition through first user source and medium. Owner Analytics uses session source and medium for the quality that happened in that session. No personal identifiers are added for attribution.

Use this naming convention for owned links on X, email, newsletters, communities, partner placements and outreach:

| Parameter | Rule | Examples |
| --- | --- | --- |
| `utm_source` | Platform or partner, lowercase | `x`, `maker_newsletter`, `partner_name` |
| `utm_medium` | One fixed value: `social`, `email`, `newsletter`, `directory`, `community`, `referral`, `partner` | `social`, `newsletter`, `partner` |
| `utm_campaign` | Initiative plus date or theme, lowercase with underscores | `weekly_launches_2026_12`, `floor_launch_week` |
| `utm_content` | Placement or creative, lowercase with underscores | `profile_link`, `monday_post`, `sidebar_card` |

Examples: `https://digivated.com/submit?utm_source=x&utm_medium=social&utm_campaign=weekly_launches_2026_12&utm_content=monday_post` and `https://digivated.com/?utm_source=maker_newsletter&utm_medium=newsletter&utm_campaign=weekly_launches_2026_12&utm_content=launch_guide`.

The builder trims, lowercases, turns spaces and hyphens into underscores, requires source, medium and campaign, rejects unsafe characters and external destinations, and preserves the destination path and non campaign query. Never put personal data, an email address, a user, a listing, or a recipient identifier in a UTM value. Directory listing canonical website URLs stay clean for SEO and dofollow value. Directory quality comes from referrer based session source and medium, not from tagging the listing URL. GA4 data can lag, and campaign attribution starts when tagged traffic is collected.
