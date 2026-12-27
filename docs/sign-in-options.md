# Sign-in options

The login page always offers email and password, and a one-time sign-in link by email. It also shows a button for Google, GitHub, X, LinkedIn and Discord, each only once it has been switched on in Supabase. No code change or redeploy is needed for GitHub, LinkedIn or Discord: the page asks Supabase which ones are on. Supabase leaves X off that list, so X also needs `SIGN_IN_X_ENABLED=true` in Vercel, then a redeploy.

The list lives in `src/lib/sign-in-options.mjs`.

## Turning one on

Every provider needs an app registered with it, which gives a client ID and a secret. Each asks for the same callback address:

```
https://cglkjclolglwizwepvmy.supabase.co/auth/v1/callback
```

| Provider | Where to register the app |
| --- | --- |
| GitHub | GitHub → Settings → Developer settings → OAuth Apps → New OAuth App. Homepage `https://digivated.com` |
| X | developer.x.com → your app → User authentication settings. Type Web App, turn on "Request email from users", terms `https://digivated.com/terms`, privacy `https://digivated.com/privacy`. Copy the OAuth 2.0 Client ID and Client Secret, not the API key. In Supabase use **X / Twitter (OAuth 2.0)**, not the older Twitter (OAuth 1.0a) |
| LinkedIn | linkedin.com/developers → Create app → add "Sign In with LinkedIn using OpenID Connect" |
| Discord | discord.com/developers → New Application → OAuth2 |
| Google | Already on. Google Cloud Console → Credentials, and `COMMUNITY_GOOGLE_ENABLED=true` in Vercel |

Then in Supabase (the Digivated project): Authentication → Sign In / Providers, open the provider, paste the client ID and secret, and save. The button appears on `/login` straight away. To take one away, switch it off in the same place.

`https://digivated.com/login` must stay in Authentication → URL Configuration → Redirect URLs, with `https://digivated.com/login?**` so people return to the page they came from. `https://digivated.com/account` must be there too, or password reset links open the home page instead of the new-password form.

## How accounts match

Supabase links a sign-in to the existing account with the same verified email, so members keep their products. The server accepts one of these sessions only when that provider says the email is verified and it matches the account. See `verifiedAccount` in `server/project-account.mjs` and its tests in `tests/project-account.test.mjs`.

New accounts continue to `/welcome`. If the provider gave a name, username or picture, the profile step is filled in with them, ready to change. Pictures are read by our server, and only from those providers' own image hosts.

## Linking socials to a profile

"Your socials" on the dashboard and the edit window puts someone's account on their creator profile in one tap. It never adds a way to sign in. A network that is not set up yet takes a typed name instead, so nothing breaks while one is missing.

The way back is always `https://digivated.com/connect`. That page takes what came back out of the address before any other script runs.

### Through Supabase: X, GitHub and Discord

These use the apps above. They need **Allow manual linking** switched on in Supabase, in Authentication → Sign In / Providers. They also need `https://digivated.com/connect?**` in Authentication → URL Configuration → Redirect URLs, or Supabase sends people to the site's front address instead.

`server/creator-connect.mjs` reads the public name from the account's own Supabase identity, saves the link, then removes that identity unless it has the account's own verified email.

### Ready with no setup: Bluesky

Bluesky knows us by the public file `public/oauth/bluesky.json`. Keep it at that address.

### Each needs an app and two keys

`server/social-oauth.mjs` asks these networks itself. It reads the public name once and keeps no access afterwards. Register an app, give it the redirect address `https://digivated.com/connect`, put its two keys in Vercel (Production, marked Sensitive) and redeploy. Its line then says Connect by itself.

| Network | Where to register | Ask for | Keys in Vercel | Before everyone can use it |
| --- | --- | --- | --- | --- |
| Twitch | dev.twitch.tv/console → Register Your Application. Category Website Integration, client type Confidential. The Twitch account needs two-factor sign-in | nothing extra | `SOCIAL_TWITCH_ID`, `SOCIAL_TWITCH_SECRET` | Nothing, works at once |
| Dribbble | dribbble.com/account/applications/new | `public` | `SOCIAL_DRIBBBLE_ID`, `SOCIAL_DRIBBBLE_SECRET` | Nothing, works at once |
| Product Hunt | producthunt.com/v2/oauth/applications | `public private` | `SOCIAL_PRODUCTHUNT_ID`, `SOCIAL_PRODUCTHUNT_SECRET` | Their rules forbid commercial use without a yes from hello@producthunt.com. Get it first |
| YouTube | console.cloud.google.com, in a **new project**, not the one used for signing in. Turn on YouTube Data API v3 | `youtube.readonly` | `SOCIAL_YOUTUBE_ID`, `SOCIAL_YOUTUBE_SECRET` | Google's review of the app. Until then people see a warning and only 100 can ever use it, which is why it has its own project |
| TikTok | developers.tiktok.com → Login Kit for Web | `user.info.basic`, `user.info.profile` | `SOCIAL_TIKTOK_ID` (client key), `SOCIAL_TIKTOK_SECRET` | TikTok's app review |
| Threads | developers.facebook.com → use case Access the Threads API | `threads_basic` | `SOCIAL_THREADS_ID`, `SOCIAL_THREADS_SECRET` | Meta's app review |
| Instagram | developers.facebook.com → Instagram API with Instagram Login | `instagram_business_basic` | `SOCIAL_INSTAGRAM_ID`, `SOCIAL_INSTAGRAM_SECRET` | Meta's app review. Works only for Creator and Business accounts, so weigh that before adding the keys |

Add the keys of a network that needs a review only once it has passed, or most people will be turned away there.

### Not possible (checked December 2026)

- **LinkedIn** gives the profile address only to partners. Its free tier for this closed to new apps.
- **Facebook** gives a link that opens only for the person's friends.
- **Reddit**, **Medium** and **Behance** no longer take new apps.
