# Account email delivery

All Digivated email is sent through **one Resend account** with `digivated.com` verified. Each sender uses its own send-only key restricted to `digivated.com`, so any one key can be rotated without touching the others.

| Sends | From | Key |
| --- | --- | --- |
| Launch, reply, follow, message, feedback and upvote alerts; project status and award emails; launch emails (live, badge, milestone, expiry) | `Digivated <updates@digivated.com>` | Vercel `RESEND_API_KEY` + `ACCOUNT_EMAIL_FROM` |
| Sign-up codes, badge emails for older free bookings and the weekly digest | `Digivated <accounts@digivated.com>` | Vercel `SIGNUP_RESEND_API_KEY` + `SIGNUP_EMAIL_FROM` |
| Supabase sign-in links, password resets and email changes | `Digivated <accounts@digivated.com>` | Supabase → Authentication → Emails → SMTP Settings (`smtp.resend.com`, port 465, user `resend`, password = its own key) |

All Vercel variables are **production** only and stored as secrets. Redeploy after changing any of them. Keep Supabase email confirmations enabled; Supabase's built-in mail service is not a production sender.

## Fallback

If Resend rejects a send from the updates key or sender with 401 or 403, `sendEmail` in `server/email-layout.mjs` retries once through the sign-up key and sender with the same idempotency key, and logs `Email provider rejected send` with the status. Other failures are not retried, because the first request may already have been accepted or will fail the same way. Replies default to techwrk@outlook.com until digivated.com has a support mailbox. Sends carry a Resend `flow` tag.

## Rotating a key

1. In Resend → API Keys, create a **Sending access** key restricted to `digivated.com`. Copy the whole token; it is shown once.
2. Replace the matching Vercel variable (or the Supabase SMTP password) and redeploy.
3. Send one test (a password reset to your own account, or a footer digest sign-up) and confirm it shows as delivered in Resend → Emails.
4. Delete the old key in Resend.

## Behavior

The owner dashboard emails verified account holders when a project's status or private feedback changes. Messages link to the site; feedback text stays on the site. Saves still succeed if mail delivery fails, and the dashboard reports that the creator was not emailed. Only submissions tied to a verified account receive these alerts. Changes to a cover image, launch page or project copy alone do not send an email.

Resend's free plan allows 100 emails a day and 3,000 a month across the whole account. Activity alerts are capped at 20 a day site-wide and 6 per member.

## Staying inside the free plan

Launch tips, milestones and the weekly roundup watch what Resend reports with every send (`server/email-allowance.mjs`). At 60 emails used that day, or 2,500 that month, they all stop until the next day, which keeps the rest for sign-in codes, launch notices and receipts. A paid plan does not send the daily figure, so this pause switches itself off.

The weekly roundup starts on Monday at 15:00 UTC, up to 10 emails an hour. Anyone left over when the day's emails run low gets the same issue on Tuesday to Friday, once each. People who subscribe after Monday start with the next issue.

## Launch emails

`/api/cron/launch-mail` runs every hour from 14:40 to 23:40 UTC (`server/launch-mail.mjs`), so emails trickle out instead of leaving together. Each run sends up to four expiry notices, then at most one optional email. It works through live listings in this order:

| Email | When | Optional |
| --- | --- | --- |
| Free listing ending | A week before, then the day before its last day. Skipped for paid listings, older grandfathered listings and active Always on Today | No, it is a service update |
| Good news | First time a listing reaches the top 10, 3 or 1 all-time, or passes a click or upvote milestone. Each milestone once | Yes |
| Badge reminder | Live for 3 days without a verified badge, then one last time 10 days later. If the badge is already on the site, the email asks the maker to verify it instead | Yes |

A maker gets at most one optional email every two days, one badge email a week (several products share it), and none on a day they get an expiry notice. At most 10 optional emails go out a day; the rest wait for the next day. Makers who have never had one come first, then whoever has waited longest. An address Resend can never accept is not tried again.

Optional emails need `WEEKLY_EMAIL_POSTAL_ADDRESS`, carry a one-click unsubscribe, respect the suppression list, and stop when the maker turns off **Launch tips and milestones** in Notifications.


## Bounce and complaint webhook

`POST /api/webhooks/resend` is disabled until `RESEND_WEBHOOK_SECRET` is set in Vercel. In Resend, add a webhook for `https://digivated.com/api/webhooks/resend` with only `email.bounced` and `email.complained`, copy its signing secret into that Vercel variable, and redeploy. Hard bounces and complaints suppress weekly email, return reminders and activity alerts. Soft bounces suppress nothing, and signup codes and password resets are never blocked by this list. Paste regenerated files from `email-templates/supabase-*.html` into Supabase Auth email settings after template changes, because the repo does not update Supabase by itself.
