# Email templates

App-generated emails use the shared Digivated layout in `server/email-layout.mjs`, include a plain-text version and end with the founder signature (`SIGNATURE` in that file; images in `public/email/`).
Verification emails keep the code in a single selectable text block.

The `supabase-*.html` files are the same look for Supabase Auth's own emails.
Paste each into Supabase → Authentication → Email Templates:

| File | Supabase template |
| --- | --- |
| `supabase-confirm-signup.html` | Confirm signup |
| `supabase-magic-link.html` | Magic Link |
| `supabase-reset-password.html` | Reset Password |
| `supabase-change-email.html` | Change Email Address |
| `supabase-invite-user.html` | Invite User, subject `You've been invited` |
| `supabase-reauthentication.html` | Reauthentication, subject `{{ .Token }} is your verification code` |

Regenerate them after changing the layout with `node scripts/render-auth-emails.mjs`.

`digivated-builder-introduction.html` is a one-off outreach email, also written by that script. It carries the confirmed mailing address. Do not send it as bulk without one click unsubscribe and suppression checks.
