# Digivated release verification — 13 December 2026

Scope: Digivated only. Freshly fetched `main` at `aac7f25ab0d0fc05b76a74423377878eb466e41b`. The production deployment was READY at that same commit. PRs #467, #468, #470 and #471 are therefore included in production. No application, design, route, launch rule, credential or data changes were required by this audit.

## Public release

Fresh HTTP checks returned 200 without redirects for `/`, `/launch`, `/how-to-launch`, `/faq`, `/badges`, `/robots.txt`, `/sitemap.xml`, `/sitemap-core.xml`, `/llms.txt` and `/llms-full.txt`. All five HTML pages had matching canonical URLs, no noindex directive and entries in the core sitemap. Discovery files and public launch copy include the AI-assisted launch guidance. Private, account, admin, checkout and API crawler exclusions remain intact.

Additional checks returned 200 for `/discover`, `/categories`, `/projects`, `/pricing`, `/login`, `/community`, `/news` and `/sitemap-news.xml`. Account configuration reports ready. Anonymous account and notification requests returned 401 with private/no-store caching. No live accounts, listings, payments or messages were created.

## Google Search Console

Property: `sc-domain:digivated.com`. Sitemap `https://digivated.com/sitemap.xml`: **Success**, submitted December 3, last read December 11, 2026; 152 discovered pages and 0 videos.

| Inspected URL | Existing index verdict | Canonical | Recorded last crawl |
| --- | --- | --- | --- |
| `https://digivated.com/` | URL is on Google; Page is indexed | Declared URL matches; Google-selected: Inspected URL | Dec 10, 2026, 9:27:31 PM |
| `https://digivated.com/launch` | URL is on Google; Page is indexed | Declared URL matches; Google-selected: Inspected URL | Dec 5, 2026, 2:37:29 PM |
| `https://digivated.com/how-to-launch` | URL is on Google; Page is indexed | Declared URL matches; Google-selected: Inspected URL | Dec 4, 2026, 5:18:13 PM |
| `https://digivated.com/faq` | URL is not on Google; Page is not indexed: URL is unknown to Google | N/A | N/A |
| `https://digivated.com/badges` | URL is on Google; Page is indexed | Declared URL matches; Google-selected: Inspected URL | Nov 19, 2026, 12:20:09 PM |

Times above are reproduced as displayed; the report did not label their timezone. The four indexed pages showed successful fetch, crawl allowed and indexing allowed. All five inspections displayed “No referring sitemaps detected,” distinct from the successful sitemap-processing report.

After the owner explicitly authorized indexing requests, `/faq` returned **Indexing requested** and “URL was added to a priority crawl queue.” This is acceptance of a request, not confirmation of indexing. No sitemap was submitted or resubmitted.

## Bing Webmaster Tools

Property: `https://digivated.com/`. Sitemap `https://digivated.com/sitemap.xml`: **Success**, last submitted December 3, last crawl December 10, 2026; 149 discovered URLs, 0 sitemap errors and 0 warnings.

| Inspected URL | Existing Bing Index verdict | Details |
| --- | --- | --- |
| `https://digivated.com/` | Indexed successfully — URL can appear on Bing | Last crawl “Yesterday at 19:07”; crawl/indexing allowed, fetch successful |
| `https://digivated.com/launch` | Blocked — URL cannot appear on Bing | Known to Bing; generic Bing Webmaster Guidelines message; no specific exclusion cause or canonical shown |
| `https://digivated.com/how-to-launch` | Indexed successfully — URL can appear on Bing | Last crawl Dec 6, 2026 at 22:07; crawl/indexing allowed, fetch successful |
| `https://digivated.com/faq` | Blocked — URL cannot appear on Bing | Known to Bing; generic Bing Webmaster Guidelines message; no specific exclusion cause or canonical shown |
| `https://digivated.com/badges` | Indexed successfully — URL can appear on Bing | Last crawl Dec 5, 2026 at 06:02; crawl/indexing allowed, fetch successful |

The three indexed reports displayed “Canonical URL - -” and “No SEO/GEO issues found.” No canonical mismatch was established. Bing's blocked verdict is not evidence of a robots.txt block: the current public pages return 200, permit indexing, use matching canonicals and appear in the sitemap.

After owner authorization, Bing confirmed **Indexing requested.** separately for `/launch` and `/faq`. Existing blocked verdicts remain unresolved until Bing processes the requests. No sitemap or property settings were changed. Reachability, sitemap processing, request acceptance and indexing are separate signals; none establishes AI mentions.

## GitHub, Vercel and Supabase

- Vercel production deployment `dpl_CT2m8zQhHuD7wYUzSKfR2kfiYeMF` was READY at the audited commit. `digivated.com` is verified. Preview authentication remains enabled. No production error/fatal runtime logs matched the one-hour window ending around 03:08 UTC; that bounded result is not proof of absence of every error.
- There were no open PRs when checked. The audit can reconcile this thread and the repository, not unrelated private chats.
- GitHub's Site checks at the audited commit passed unit tests, syntax and build; 105 browser tests passed and one failed because it looked for Pricing inside the intentionally collapsed More menu. The test now opens More before asserting Pricing and still verifies that New Launch is reachable and navigates correctly at 1120 × 430. No site menu change was needed. Admin checks passed.
- Supabase project `cglkjclolglwizwepvmy` was ACTIVE_HEALTHY. Security, performance and health checks completed; health reported no findings. Every public table had RLS enabled. The two public views use `security_invoker=true`. Reviewed member policies restrict mutations to the owning user.
- Fifteen tables have RLS with no policies; this denies client access and is not a reason to grant access. Four missing foreign-key indexes and six unused-index notices are informational; no measured query regression justified schema changes or index removal.
- Six legacy `invstr_chat_*` SECURITY DEFINER functions trigger warnings for anon/authenticated EXECUTE. Read-only definition review found fixed empty search paths, private session checks for member actions, owner restriction on deletion, and rate limiting on signup/signin/post. These support a separate embedded workflow; permissions were preserved rather than revoked blindly.
- [Leaked-password protection is disabled](https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection). Enabling it affects account creation and needs focused account-flow validation. This audit did not change auth settings or create live accounts. The warning remains open.

## Validation

Fresh local unit run: 558 tests, 517 passed, 41 skipped, 0 failed. Syntax checks and the production build passed. The previously failing short-viewport menu test passed after its one-line update. Full current browser and PR/preview checks are recorded in the accompanying pull request.

This verification does not certify instant indexing, all possible user journeys, or a zero-defect production system. No speculative visual overhaul, data cleanup, dependency upgrade or database migration was made.

## Follow-up: stale checks and duplicate loading

PR #472 passed all three GitHub workflows, including 106 current browser tests, and shipped as `fb875d4`. Vercel production deployment `dpl_79LpwZkBVioo9mQx8ZMvDBo3452q` was READY with `digivated.com` assigned; the five inspected public pages still returned 200 without redirects afterward.

The historical submission-workspace browser suite reproduced the previously reported false failure: it expected `rgb(24, 23, 30)` where the shipped daylight account card is white. Its remaining assertions also used retired promotion controls and an old submit button label. The follow-up replaces that outdated scenario with current badge-first form coverage at 390, 820 and 1440 pixels: preview, upload, a failed submission preserving the draft, a successful retry preserving its payload, and the scheduled-badge confirmation. Signed-out account gating remains covered. These four checks are added to regular Site CI instead of living only in the optional historical suite. Application code and styling are unchanged.

A scan of all 74 built HTML pages found no duplicate external script or stylesheet tags. All 79 distinct local script/stylesheet paths resolved to built files (the platform-provided Vercel Insights endpoint was excluded). Shared CSS layers remain referenced by the layout; this is not evidence that they can safely be deleted. Retired routes, compatibility redirects and archived documentation were preserved.

The production dependency audit reported zero high/critical, four moderate package findings along the Astro → SVGO → css-select/css-what build-tool chain, and one low minimatch finding under Sentry's bundler tooling. No direct application use of those parsers was found. npm proposed a major Astro downgrade for the moderate findings; this was not applied as an untested cleanup. See [css-what advisory](https://github.com/advisories/GHSA-4x64-245j-54h4) and [minimatch advisory](https://github.com/advisories/GHSA-3924-r96c-gp9w). These findings remain tracked, not certified fixed.
