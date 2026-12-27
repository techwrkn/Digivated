// Writes the Supabase Auth email templates in Digivated's email style.
// Run from the repository root: node scripts/render-auth-emails.mjs
import { writeFileSync } from 'node:fs';
const { renderEmail } = await import('../server/email-layout.mjs');
const url = 'https://digivated.invalid/CONFIRMATION_URL';
const make = (file, opts) => writeFileSync(`email-templates/${file}`, renderEmail(opts).html.replaceAll(url, '{{ .ConfirmationURL }}'));
make('supabase-confirm-signup.html', { signature: 'digivated', label: 'DIGIVATED / ACCOUNT', title: 'Confirm your email', preheader: 'Confirm your email to finish creating your Digivated account.', paragraphs: ['Welcome to Digivated. Confirm your email to finish creating your account and put your product on The Floor.'], cta: { label: 'Confirm email', href: url }, after: ['If you didn’t sign up, you can ignore this email.'] });
make('supabase-magic-link.html', { signature: 'digivated', label: 'DIGIVATED / SIGN IN', title: 'Your sign-in link', preheader: 'Use this link to sign in to Digivated.', paragraphs: ['Use the button below to sign in to Digivated. The link works once and expires soon.'], cta: { label: 'Sign in to Digivated', href: url }, after: ['If you didn’t ask to sign in, you can ignore this email.'] });
make('supabase-reset-password.html', { signature: 'digivated', label: 'DIGIVATED / ACCOUNT', title: 'Reset your password', preheader: 'Choose a new password for Digivated.', paragraphs: ['Someone asked to reset the password for your Digivated account.'], cta: { label: 'Choose a new password', href: url }, after: ['If this wasn’t you, ignore this email. Your password stays the same.'] });
make('supabase-change-email.html', { signature: 'digivated', label: 'DIGIVATED / ACCOUNT', title: 'Confirm your new email', preheader: 'Confirm the new email address for your Digivated account.', paragraphs: ['Confirm this address to use it for your Digivated account.'], cta: { label: 'Confirm new email', href: url }, after: ['If you didn’t request this, ignore this email.'] });
make('supabase-invite-user.html', { signature: 'digivated', label: 'DIGIVATED / ACCOUNT', title: 'You have been invited to Digivated', preheader: 'Accept your invitation to join Digivated.', paragraphs: ['You have been invited to create a Digivated account and put your product on The Floor.'], cta: { label: 'Accept invitation', href: url }, after: ['If you were not expecting this invitation, you can ignore this email.'] });
make('supabase-reauthentication.html', { signature: 'digivated', label: 'DIGIVATED / ACCOUNT', title: 'Confirm it is you', preheader: 'Use this code to confirm your Digivated account.', paragraphs: ['Enter this verification code to continue.'], code: '{{ .Token }}', after: ['If you did not request this code, ignore this email and secure your account.'] });

// One-off outreach introduction (not sent by the app).
writeFileSync('email-templates/digivated-builder-introduction.html', renderEmail({
  label: 'DIGIVATED / THE FLOOR', title: 'Put your product on The Floor',
  preheader: 'An open leaderboard for indie products, at $0.10 a point.',
  paragraphs: [
    'Hi, I’m techwrk, the builder behind Digivated. I thought you’d want to hear about The Floor: an open leaderboard for indie products where every place is earned or paid for in the open, at $0.10 a point.',
  ],
  list: [
    { label: 'Launch free', note: 'Join the free queue. Up to ten free launches go live each day, one per maker per day, and each stays up for 30 days.' },
    { label: 'Instant Launch for $1', note: 'Skip the queue with 10 permanent points and a dofollow link.' },
    { label: 'Earn points without paying', note: 'Referral visitors, verified reviews, your site badge and the 30-day Discovery Streak all add points.' },
  ],
  cta: { label: 'Launch your product', href: 'https://digivated.com/launch' },
  after: ['Any questions? Reply to this email. I read every one.'],
  footer: ['You’re receiving this one-time introduction because your work looked relevant to Digivated. Reply “unsubscribe” and we won’t email you again.', 'Digivated, 2100 Cobb Parkway SE, Smyrna GA 30080'],
}).html);
