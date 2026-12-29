# An account for app reviewers

The people who review apps for the ChatGPT, Codex and Claude directories sign in and try every tool. With a normal account their test launches, threads and edits would appear on Digivated. This account signs in like any other and works on sample data instead.

## What it does

- In an AI app or with a personal key it is Ada Moreno, a made-up maker with one live product, Example App. The product has 10 days of visits and points, and its rank is the one those points would have on the real board.
- What it launches, edits or changes is kept for a day after the last change. Only this account sees it, and then it starts fresh for the next reviewer.
- Nothing is published, posted, emailed or charged. Payment links open the page about test mode.
- What is public stays live: search, products, the leaderboard, threads and news. Websites are read for real too.
- Every made-up answer says so. Every other account keeps working on live data.

On the website itself it is a normal account, so the login is only for signing in from an app.

## Setting it up

1. On `/login`, choose **Create account** with an address of your own that has no Digivated account yet, and a password you use nowhere else. Enter the code from the email. It needs no second step after that, which is what the directories ask for.
2. Mark the account in the Supabase SQL editor:

   ```sql
   update auth.users
   set raw_app_meta_data = coalesce(raw_app_meta_data, '{}') || '{"sample_data": true}'
   where email = 'THE-ADDRESS';
   ```

   People can change their own `user_metadata` but never this field, so nobody can mark or unmark themselves.
3. Connect it once from an app and run the test cases before you submit.
4. Type the address and the password only into the directory's own form. Never put them in this repository, a listing, a test case or a chat.

A connection made before the account was marked follows within an hour, and a personal key within a day.

## Taking the mark off

```sql
update auth.users
set raw_app_meta_data = raw_app_meta_data - 'sample_data'
where email = 'THE-ADDRESS';
```

Keep the account and the mark for as long as the app is listed, because updates are reviewed again.

The mark is read in `server/member-community.mjs`, travels with the connection in `server/mcp/oauth.mjs`, and `server/mcp/sandbox.mjs` answers for it. `tests/ai-sign-in.test.mjs` follows the whole path.
