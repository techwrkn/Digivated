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

"Your socials" on the dashboard and the edit window uses the same GitHub, X and Discord apps to put someone's account on their creator profile in one tap. It does not add a way to sign in.

It needs **Allow manual linking** switched on in Supabase, in Authentication → Sign In / Providers. While it is off, those three tiles ask for a name instead, like the others.

1. The tile opens the network, which returns to `/connect`.
2. `/connect` takes what came back out of the address before any other script runs, and closes the extra session Supabase opens.
3. `server/creator-connect.mjs` reads the public name from the account's own Supabase identity, saves the link, then removes that identity unless it has the account's own verified email.

The networks this works for are `ONE_TAP` in `src/lib/profile-networks.mjs`. LinkedIn is not one of them because its sign-in does not share the profile address.
