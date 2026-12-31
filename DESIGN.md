# Digivated — Notebook

## Chosen reference
The user's hand-drawn Refero search leads to Tally Forms. The primary visual reference is [Tally's reference screenshot](https://images.refero.design/styles/refero.design/image/2e807183-d98d-4c6f-941f-5ccc3f17c484.jpg); the technical reference is its [Refero DESIGN.md](https://styles.refero.design/style/4e3aa524-b146-416c-907f-382c079ea80c).

## Measured contract
Use Inter Variable, self-hosted from Fontsource 5.3.0 with its OFL license; no runtime font service. Display 64px, approximately 780 weight, tight tracking, centered; section heading 36–40px; subheading 22–28px; body 16–18px; labels 12–14px. Desktop content maximum 1200px. Use an 8px spacing scale, 64px section intervals, 24px card padding, 7px controls, and 10px surfaces.

The reference's centered hero, single prominent action, restrained line illustration, and white browser-style product surface are the structural base. The product panel is a working directory using existing project APIs and search/filter behavior. It contains no invented project data.

## Digivated-specific adaptations
The user's latest site-wide dark liquid-glass request supersedes the earlier light palette. Canvas #020304, panels #080b10, ink #edf3fc, copy #b7c5d8, muted #8c9db3, restrained cyan highlights and translucent cool borders. Brand mark updated November 28, 2026 (see Logo update below); preserve the new logo. Increase contrast where the reference's muted values would impair readability.

Original generated illustration: monochrome editorial pen drawing of a curious maker examining a browser window at a laptop; transparent background, no words, logos, emojis, color, or decorative sparkles. Built-in image generation; WebP delivery asset is optimized for its small rendered size. Original PNG retained separately from the repository.

## Supporting references
[Navbar Gallery: Supaste](https://www.navbar.gallery/navbar/supaste): small wordmark, quiet text navigation, distinguishable account action. [60fps: Circle menu interaction](https://60fps.design/shots/circle-menu-dropdown-morph-interaction): short scale/fade entrance, anchored to the trigger; honor reduced motion. [CTA Gallery](https://www.cta.gallery/): one explicit primary action and a subordinate helper line. [Posts.design](https://posts.design/): retain clear heading, product, and supporting-copy hierarchy; do not place social graphics or other brands' assets into the site.

## Verification and boundaries
Keep account, submission, moderation, feedback, likes, saves, views, notifications, and email logic intact. Existing script hooks remain unchanged. Verify search, collection filters, menu opening, feedback panels, 390px layout, build, and existing automated checks. Use only temporary public catalogue snapshots for local visual QA; exclude fixtures and review wrappers from commits.

## Navigation implementation
[Twenty desktop/mobile menus on Navbar Gallery](https://www.navbar.gallery/navbar/twenty) are the actual flyout reference: icon-led destination rows, separated secondary pane, pale featured action, and large mobile destinations. Digivated uses its own links and notebook colors. Mobile opens a viewport-height panel beneath the header with independent scrolling. Products and pricing remain accessible in a subordinate disclosure. Account-link IDs remain intact for session updates. The 60fps Circle reference informs an anchored 220ms scale/fade entrance, small item stagger, and a 140ms exit; reduced motion disables these. Escape, outside click, focus leaving the panel, ArrowDown entry, native keyboard toggling, and focus restoration are supported.

## Current homepage and search contract — November 8, 2026

The user explicitly requested centered presentation and a more professional search experience after reviewing laptop screenshots. `src/styles/search-and-alignment.css` owns the shared geometry and search component styling. Header navigation is centered independently of the unequal logo/account widths. The homepage hero, body copy, action group, visitor counters and project-directory container share a centered axis. Keep form fields, search rows and reading copy left-aligned inside their centered containers. Preserve the Inter font, logo, project data and centered geometry; use the shared dark liquid-glass palette.

Search is a compact dialog with a fixed header, input, scope controls and footer; only the results area scrolls. The blank All scope suggests at most three real projects, rather than dumping every navigation destination. Typed queries show up to five ranked matches with accurate total counts; page destinations remain searchable. Use real same-origin project thumbnails with a safe fallback, semantic SVG icons, one-line descriptions and restrained metadata. Deliver project results independently of slower guide requests. Keep Escape, arrow navigation, Enter, focus restoration, clear/reset, scope filtering, partial-error handling and same-page project links working.

Public references inspected: [Refero Styles](https://styles.refero.design), [TypeUI](https://typeui.sh), [designmd.supply](https://designmd.supply), and [Design.md Store](https://designmd-store.com). The detailed [TypeUI Atlas overview](https://www.typeui.sh/design-skills/atlas) and [Linear design guide](https://www.designmd.supply/guides/linear.app) informed compact Inter typography, consistent spacing, hairline borders and restrained elevation. Digivated keeps its own palette and rounded controls; the user's centered layout preference takes precedence over reference layouts. These were read as public reference material; no third-party package or skill installer was executed.

## Single project reel — November 8, 2026

Replace the former top Featured and bottom All Projects tickers with one Project Reel per page. The homepage places it after the compact featured strip; the Projects page places it before the directory. Keep the header clean. The reel reads every page of the public catalogue, deduplicates IDs, includes approved and featured projects, and retains a project if its image fails. Project cards open their Digivated detail pages.

The visual treatment is a restrained charcoal gallery: actual project artwork, soft edge fades, slight card rotation and independent float, maker attribution, and a quiet illuminated title. The rail moves with a fractional position accumulator, so high-refresh displays do not lose subpixel movement. Measure the group width for seamless looping; cloned cards are omitted from keyboard order and accessibility navigation. Only the original published set contributes to the displayed count.

Pause the rail and card animation on hover or keyboard focus. Provide explicit pause/play and previous/next controls; touch dragging pauses automatic movement until resumed. Honor reduced-motion preferences with a static, manually scrollable rail. Stop frame scheduling when offscreen or the document is hidden. Keep manual keyboard browsing available. No third-party animation library or backend write is involved.

## Compact homepage featured projects — November 8, 2026

Homepage order is introduction, stationary featured strip, all-project reel, footer. Replace the former full-size homepage wall with a small centered row of cards matching the reel artwork, category, project name and maker treatment. Keep search, pagination, upvotes, views and feedback in the Projects directory and project details. The homepage strip links to those existing detail pages and the featured directory; it does not duplicate those controls.

Read the public featured feed with pagination, deduplicate IDs and require featured status. Show all current featured picks; never fill the strip with ordinary approved projects or fake cards. On phones allow native horizontal browsing. Keep the strip stationary even while the separate reel animates, preserve image-error fallbacks, and show an honest error or hide a truly empty section. `project-showcase-card.js` supplies the same safe card markup to both presentations.

## Site-wide dark liquid glass — November 8, 2026

`public/dark-glass.css` owns shared paint across Platform, Shell and Admin, including generated project pages. Use near-black canvas, subtle code-grid texture, blue-gray translucent panels, gentle edge highlights and glass controls. Keep text contrast clear, images in their original colors and typography restrained. Avoid blur on repeated cards and on headers: a filtered header changes the containing block of fixed mobile navigation. Preserve responsive geometry, selectors, script hooks, authentication, moderation and payment flows. Honor reduced motion and native dark form controls.

The refined black-glass palette uses cyan and violet ambient pools in the homepage hero, an ice-to-lilac headline accent, luminous primary actions and hover edges. Keep glow static, concentrated and subordinate to readable content. No extra animation loops, overlays or layout changes.

## Motion experience — November 8, 2026

References read: [Scrolltide](https://www.scrolltide.co/), [ScrollShaders](https://scrollshaders.com/) and [Footer.design](https://www.footer.design/), via the supplied Himanshu post. Original native CSS and Web Animations implementations; no third-party source copied or new runtime dependencies. One-shot hero light arrival (4.5s), small content entrances, fine-pointer glass highlights, short dialog entry, CTA arrow feedback and legible cyan active-tab indicators. Keep the reel's existing controls, focus and reduced-motion behavior. No scroll hijacking, tilt on moving cards, content hidden pending JS, or delayed dialog closing. Pointer light clears on exit, hidden tabs and preference changes; entrances cancel on focus, hidden tabs or reduced motion.

## Black and purple refinement — November 8, 2026

Latest user direction supersedes the earlier cyan/glass motion treatment. Reference: [dark.design](https://www.dark.design/), including the gallery's Railway example. Use #050505 canvas, #101014 cards, neutral white/gray text, #c3a0ff link/focus accents, and a saturated purple primary action. Keep a single static purple hero glow, crisp hairlines and restrained elevation. Keep centered geometry and actual project artwork.

Performance takes priority over decorative motion: disable backdrop filters across all three layouts, remove per-card reel float animations, omit the duplicate studio/pointer-light scripts from the public layout, and render hero text immediately. Retain the single controlled reel, native scrolling, keyboard controls, and short dialog/section entrances. No new dependencies or changes to auth, moderation, payment, or project data. See `docs/black-purple-performance.md` for the controlled before/after sample.

## Single membership offer — November 8, 2026

The owner clarified the offer as **$5 USD once**, overriding the initial subscription wording. One public offer: one reviewed project spotlight and full News access when News launches. News is explicitly coming soon. The canonical page is `/membership`; former shop, products, promotion and founding URLs share that offer. Previous-purchase access remains available, but standalone products are no longer advertised for sale. Existing verified purchase logic and atomic one-feature claims remain intact.

`src/data/membership.mjs` is the public source of truth. Keep `checkoutReady: false` until the seller-side Gumroad metadata, branding, price, storefront and product visibility have been verified. Authenticated Gumroad access is currently missing; the staged site must not send buyers to the mismatched old listing. Prepared seller materials and the remap script are documented in `gumroad/README.md`. The matching page and Gumroad storefront use the black/purple palette, native fonts, static surfaces and no animation loops.

Owner-only Gumroad setup is available at `/admin#gumroad-setup`: a masked API-key input uses the existing authenticated session, origin and CSRF checks. No seller key is persisted or logged. The operation applies the prepared remap and writes checkout readiness only after verifying the buyer-facing $5 one-time offer; the public page then enables checkout through a small read-only status request. Failed or unconfigured status keeps checkout paused. Native Gumroad checkout remains provider-managed.

### Compact navigation
The shared menu uses five plain destination links, followed by compact account and utility rows. Keep its opaque black surface, restrained purple states, single-line labels, and mobile touch targets. Avoid promotional cards, repeated actions, nested offer lists, and per-link icon boxes. Native disclosure, keyboard dismissal, focus return, account hooks, and the separate search remain intact.

### Site identity and directory consistency
Use `/digivated-logo.webp` for the approved white/purple portal mark (5.3 KB). Its original dark colors must not be inverted. Browser and Apple icons use the same mark. UI icons come from `src/lib/card-icons.mjs` for Astro and client components, with consistent strokes and familiar action symbols.

Project cards show a category without positional numbering. Pagination uses Previous/Next only when needed, with page context reserved for screen readers. Keep controls separated and never apply the global button surface to an entire project card. Project category filters use published categories only.

`src/lib/project-taxonomy.mjs` records a review of all 57 published project descriptions. Category corrections apply only when the source category still matches the reviewed value; later owner category edits take precedence. Source submissions, status, URLs, views, votes, and purchases are not mutated. Education covers learning/exam tools; Developer Tools covers coding utilities; Business covers commerce, marketing, and business operations; Creator Tools covers publishing and content workflows; Design covers visual editing; Productivity covers personal/team work. AI topic placement is reviewed for existing projects and conservative for new ones. Directories get their own topic; Other AI tools is a fallback rather than a duplicate of every tool.

### Project submission workspace — November 8, 2026

The submission page uses the current Obsidian tokens for every fieldset, account status, upload preview and review panel. Keep the four named sections, existing native controls and all submission/authentication hooks. Readable 14px labels, 13px helper text and 16px inputs replace the earlier compact light-theme styling. Float fieldset legends into the content flow so headings do not straddle section boundaries. The live public listing preview stays beside the form on desktop and below it on phones; explicitly show this aside to avoid the shared mobile sidebar rule. No new dependencies, backend changes or real submissions are needed for verification.
### Live counter motion
View and site-activity totals use one 420 ms upward settle and brief purple emphasis only when their numeric value changes. Do not animate initial loading, unchanged totals, offscreen counters, or reduced-motion sessions. `count-motion.js` observes content changes without changing text or React ownership; it adds no polling or API requests. Effects cancel on pagehide and reduced-motion changes, and remain compatible with back/forward cache restoration.

### Navigation and destination cleanup — November 9, 2026

`site-navigation.mjs` owns the canonical header and footer destinations. The footer has Explore, Your workspace, Digivated (including legal links), and Connect groups; the paused social community is not advertised as an active feature. Preserve all distinct account, collection, submission and purchase routes. Membership aliases `/shop`, `/products`, `/promote`, and `/founding-members` redirect to `/membership` in production and share its canonical metadata. Existing purchase access remains available.

Directory collection controls have independent 44px hit areas, a 12px gap, an explicit active border and no active shadow that can bleed into adjacent controls. The toolbar wraps whole controls at narrow widths. About describes the current project directory, community upvotes, AI tools and submissions; News remains coming soon. Prompt Packet pages keep the shared Obsidian theme and current logo, with route-specific canonical metadata and current legal links.

### Community rankings — November 9, 2026

`src/styles/rankings.css` is scoped to `.rankings-directory`; the shared AI directory retains its original presentation. The rankings hero uses existing Inter typography and Obsidian black/violet tokens, with a two-line heading and a direct submission link. The first three entries in the same ordered list have larger, contained project artwork and positional badges; subsequent entries use compact rows. These positions follow the existing vote/date/ID sort, including when all period totals are zero. No winner, trend or movement is invented.

Period buttons have separate 44px targets. Category chips scroll within their own row on narrow screens. Project count and upvote summary reflect the complete filtered result, not only the loaded display limit; voting reloads authoritative totals through the existing API. Timing and historical-vote information lives in a native disclosure. Failed images retain an initial fallback and the project link. UI arrows use the shared SVG icon set.

Source evidence: live `/rankings` screenshot and source inspected November 9; Firecrawl branding extraction confirmed the existing dark scheme, Inter, black canvas, and violet accents. New layout choices are implementation judgement within that system; no external product precedent is claimed. Voting, filtering, authoritative reorder, pagination, errors, narrow layouts, and the shared AI tools flow are covered by browser checks.

### Minimal shared header — November 9, 2026

Use a single horizontal row with the approved logo, plain desktop destination links, icon search, account text, one restrained Membership outline, and a three-line menu icon. Remove the surrounding navigation capsule and utility button shadows. Active desktop destinations use a thin violet underline and readable mixed-case labels. Keep native menu disclosure and its open/close accessible labels, Escape/outside dismissal, keyboard entry, account hooks, and all destinations.

At tablet widths the primary destinations live in the menu. On phones account links remain in that menu, while Membership, search and the menu stay visible; at the narrowest width use the approved brand mark without the wordmark to fit whole controls. The header follows existing black/violet tokens and supports reduced motion. Browser checks cover 320, 390, 768, 1024 and 1440px, menu bounds, separate targets, keyboard focus, search, active destination, and existing footer/access/collection flows.

## Flow layer — November 16, 2026

`public/ascii-flow.css` loads before `ascii-silver.css` in every layout and declares `@layer flow, ascii;`. Important declarations in earlier layers win, so it restores structure the ASCII theme strips (borders, panel backgrounds, solid primary buttons) without editing that theme. It only adds framing and states; it never hides content or renames script hooks.

Shared pieces: `.fl-card` panels, `.fl-btn` and `.fl-btn-primary` buttons, `.fl-tabs`, `.fl-pill` status tones (ok, info, warn, bad, muted), `.fl-status` messages, and `.fl-tracker` steps drawn as `[✓] [•] [ ]`. Form fields site-wide get visible borders and a clear focus state.

Flows using it: the single-card sign-in (tabs, optional Google, show password, inline forgot link, friendly errors), the header account menu (avatar, unread counts, sign out; signed-out visitors see Log in and Sign up), the tabbed dashboard (Projects, Profile, Following, Settings) with a per-project launch tracker and next step, the submit page progress bar and post-save screen, and the notifications feed.

## Grid and motion v2 — November 16, 2026

References from the owner: a ruled ASCII library/advertise site (frame lines, `+` crosshairs, hatched spacer bands, numbered mono labels, white rectangular buttons), a developer portfolio (big clean headline, one focal ASCII image, mono section labels, ruled project index), an ASCII video landing page (HUD readouts, restrained colour), and asciicn (ASCII text and background effects).

- **Frame:** thin vertical rules run through the header, page and footer at the content edges, with `+` marks where they meet the header rule. Page intros end in a ruled, hatched band. Hidden under 760px.
- **Type:** Inter (self-hosted `inter-latin-variable.woff2`) for headings and reading text; IBM Plex Mono for eyebrows, form labels, meta, pills, breadcrumbs, timers and all ASCII art. Headings weight 500 with tight tracking.
- **Controls:** white 2px-radius primary buttons, dark bordered secondary buttons, square fields, chip-style tabs (active chip is white).
- **Home:** hero copy left, the ASCII workbench in a framed window with a `digivated / workbench` HUD bar and a live badge; a ruled three-cell strip (active now, next free launch countdown, what's new) sits under the hero. The scattered ambient ASCII drift is turned off site-wide so the one focal animation reads clearly.
- **Motion (`public/ascii-motion.js`):** the page headline and its label decode from glyph noise once on load (label keeps a blinking cursor), primary nav links re-decode on hover, and cards rise in as they enter the viewport. Screen readers get the real text via `aria-label`; live regions and the visits headline are never scrambled; everything is skipped under reduced motion; a safety timer reveals anything still hidden.

## Launch board, Threads and notifications — November 17, 2026

Owner direction: the utmost simplicity, with a flow as smooth as Product Hunt, LaunchKiwi and BuildHop. Follow LaunchKiwi's homepage structure and Product Hunt's forums. ASCII is the main concept and stays central: square ruled frames, `+` crosshairs, bracketed mono labels, the drifting ASCII ambient layer and the workbench art behind the hero. No numbered labels (no 01/02/03 ranks or step numbers). Implementation is original; no third-party code or assets.

- **Navigation:** four bar links (Launches, Products, Threads, News), search, notification bell, account, one white Submit button, menu. The account menu is short (Dashboard, Inbox, Saved items, Settings, Sign out) with feedback points under the email; inbox unread shows on the avatar. The menu only holds what the bar doesn't, as two bracketed groups (Explore: Rankings, Weekly winners, Resources, Market Scanner; For makers: Submit, Claim a $3 spot, Membership, Embed badges) plus Dashboard/About; at 1000px and below the bar's four links appear as a row of tabs on top. The Creator Hub feed is no longer in the nav; `/creators` points people to Threads, and profiles, follows and messages keep working.
- **Search fields:** fields with a leading magnifier keep 44px of left padding over the theme's input padding, so the icon never sits on the text.
- **Open spots:** a faint ASCII character field (monochrome, slowly flickering, still under reduced motion) fills the card behind `[ + ] YOUR PRODUCT HERE`.
- **Home:** spot rails left and right around a centre column (below 1180px they become a spot grid of full rows). Centre: hero → spot grid (narrow screens) → three stacked lists → one-line about. The right rail also lists four trending threads. The hero is copy only (label, headline with live visitor count, one line, Submit and Browse, next-free-launch countdown, product count, browsing now) with the ASCII workbench drawn faintly behind it.
- **Spots:** every featured project always appears, then paid (sponsored) projects from the last 7 days. Open dashed `[ + ] YOUR PRODUCT HERE · Claim this spot · $3` cards are paid spots only and always link to `/submit-project?spot=1`. Rails hold at least four cards and end with an open paid spot; the narrow grid is always full rows.
- **Lists (`LaunchBoard.astro`, `home-board.js`):** Rising now strip, This week's launches (10 rows, by launch score), Launching next (scheduled free launches with Notify me), Last week's launches (5, final results with ★ #1–#3 of the week), Earlier launches (5), each with View more. Row: logo, name and badges, tagline, pricing · category · maker, Visit ↗ (desktop), comment count (opens the project discussion), upvote box. No rank numbers.
- **Threads (`/threads`, `server/threads.mjs`, `src/scripts/threads.js`, `ThreadsSidebar.astro`, `src/data/forums.mjs`):** Product Hunt-style forums. Sidebar: Home, Recent comments, search, Start new thread, topic forums (General, Ask for feedback, Show your build, Introduce yourself, Digivated help). List: Trending/New/Top, pinned first, rows with author • time • forum, title, two-line excerpt, comment count and upvote. Thread pages live at `/threads/<title-slug>-<id8>` (Vercel rewrite to `/threads/thread`). Anyone reads; posting, replying and upvoting need an account (5 threads/day). Admin → Threads can remove, restore, pin and unpin.
- **Discussions (`server/discussions.mjs`, `src/scripts/discussion.js`, `/api/discussions`):** one comment system for project pages (`#feedback`) and thread pages. Comment, one level of replies with `@name`, upvotes, Share (copies `#comment-<id>`), delete your own, `[MAKER]`/`[AUTHOR]` badges, Top/Newest, replies collapse past three. Signed-in members only (20 posts/day per subject); a display name is asked for once if the account has none. Comment buttons elsewhere link to the project page's discussion. Records reuse the existing comment store, so moderation and counts keep working.
- **Notifications (`server/notifications.mjs`, `notification-bell.js`, `notification-item.js`, `/notifications`):** the bell opens a panel with the latest seven, Mark all read and See all. Events: comments on your project, replies to your comments and threads, upvotes (one daily summary per item, not one per vote), new followers, messages. Every row says who did what on which item, links straight to the comment, and each type can be turned off in preferences.
- **Visit → comment → points (`visit-feedback.js`, `server/feedback-points.mjs`, `src/lib/feedback-score.mjs`):** after visiting a product, a signed-in member gets one question (what stood out, what would you improve). The answer posts to the project discussion and notifies the maker. Specific answers after 20s+ on the product earn 5–10 points (once per product, 60/day, never your own); every 10 points this week adds one upvote to the reviewer's own launch. No meter, no explainer.
- **Launch visibility (`server/launch-score.mjs`, `server/launches.mjs`, `server/maker-stats.mjs`, `/winners`):**
  - *Launch score* ranks this week's launches: trust-weighted upvotes (visitor 1, signed-in member 2, trusted member 3 after 7 days and one post; an account weights one vote per launch) + 2 per distinct commenter (not the maker) + 1 per 10 feedback points earned that week. One Lua call scores a whole page.
  - *Fair start*: Monday 00:00 → Tuesday 14:00 UTC (24h after the free batch goes live) this week's launches shuffle hourly (same order for everyone) and every count is withheld by the API, the vote response and badges.
  - *Weekly podium*: on Monday last week is frozen once (cron + lazily on first read): final scores, #1–#3 with a score above zero, an `award` notification and an award badge (`/badge/<id>?award=week`, drawn only for an earned place). `/winners` lists every podium and explains "How ranking works".
  - *Launching next*: verified free launches before launch day with Notify me (signed in). When any project goes live, watchers and the maker's followers get one `launch` notification.
  - *Rising now*: strip above the lists, by the last 24 hours of weighted votes and commenters.
  - *Maker stats*: Your projects shows 14 days of views, visits, upvotes and comments (ASCII sparklines), this week's rank and score, podium places and the award badge code. Owner only.
  - *Money never buys rank*: featured and paid spots are labelled placements in the rails; nothing paid enters the score.
- **Ranking API:** `/api/projects?ranking=1` adds `comments`, `score`, `commenters`, `boost` (this week), `rising`, and `fairStart` (with `fresh` rows during fair start).
- **Styling:** `public/dg-board.css`, in the `flow` layer, `dg-*` classes and `--dgb-*` variables (the ASCII theme already overrides `--dg-*`). All motion stops under reduced motion.


## Logo update — November 28, 2026 (replaced on December 25, 2026)

The owner approved a new Digivated logo: a bold "D" with a tapered growth-arrow swoosh woven through it (gap-separated, single colour). Header, sidebar, login/admin marks, favicons, Apple touch icon, avatar/logo files, email logo, social/share cards and Gumroad covers all use it. Mark files keep their original filenames so existing references continue to work: `digivated-new-mark.svg` (ink on transparent, header/sidebar), `digivated-mark.svg` (CSS mask source), `digivated-dark-mark.svg` (white), `favicon.svg`/`digivated-favicon.png`/`apple-touch-icon.png` (ink tile with white mark), and `digivated-logo.*` (square tile). The wordmark beside the mark remains live Inter text on the site and Poppins Bold inside raster cards. The decorative ASCII-theme art and `dg-member.svg` UI icon are unchanged. Source vectors and print-ready exports (SVG, PDF, 600 DPI PNG) are in `docs/logo/`.

## Calm pixel sky and duotone icons — December 14, 2026

Owner direction: make the homepage art and icons as calm, sleek and polished as [whatdidyoumake.com](https://www.whatdidyoumake.com), and allowed earlier homepage rules to change for a better top of the page. Implementation is original; no third-party code or artwork. This section supersedes earlier notes on the homepage skyline, launch button colours and monochrome navigation icons.

- **Icons:** one duotone family site-wide, Solar Bold Duotone (CC BY 4.0, `licenses/solar-icons.md`): a solid shape over a 50% layer, both in `currentColor`. Glyphs live in `src/lib/card-icons.mjs`; filled shapes declare `stroke="none"` so no inherited stroke can outline them. Simple action glyphs (plus, check, close, search, chevrons, arrows) stay linear. Navigation names map to glyphs in `src/lib/navigation-glyphs.mjs`. Sidebar and drawer icons rest in soft slate (#9aa3b1) and take the label colour on hover and when current (navy on the pale blue pill). `tests/icon-set.test.mjs` checks every navigation name resolves to a real glyph.
- **Hero sky (`LaunchSky.astro`):** a pixel mosaic band along the top edge (`.sky-mosaic`), dense at the edge and dithering toward the headline, mostly baby blues with two soft peach sunrise banks. Rows drop in on load; a few tiles shimmer slowly. On the rounded desktop panel (1120px and up) the hero sits flush with the panel's top edge. A pale tiled horizon (`.sky-horizon`) sits low behind the launch yard. Generators are deterministic, in `src/lib/pixel-sky.mjs`.
- **Launch yard (`RiseField.astro`):** a white tiled cloud floor replaces the navy block skyline. Shaded pixel rockets (white body cooling to the right, blue nose and fins, round glass porthole with a glint, warm two-length flame) rest on small pads, rumble, lift off with smoke puffs, fade into the sky and settle back. The launch keyframe profile, `.rise-field`/`.rise-svg`/`.rise-rocket` hooks, off-screen pausing and reduced-motion stillness are unchanged.
- **Headline:** a white app-icon tile with the approved mark above "Launch it. Get seen."; "seen" in solid #2b78c2 with a thin pale underline. Hero copy settles in with a short blur-to-focus rise.
- **Launch buttons:** the homepage button and sidebar/drawer New Launch share one primary style: a calm solid blue (#3080cf to #2169b6, #1f66b2 border) with a white label and the illustrated rocket retinted white. The phone tab bar's launch tile stays pale blue with the navy rocket.

## Duotone main menu — December 23, 2026

The Floor's main menu (`WallNav.astro`) uses `DuoIcon`: the site's line icon over one soft tone (20%) of the same colour, drawn in `src/lib/duo-icons.mjs`. Icons follow their label: grey at rest, ink on hover and on the current page. The wallet button shows only the balance beside the full desktop menu; the top-up packs are in the wallet window it opens.

## Embed badges — December 24, 2026

The owner asked for creative but minimal badges and approved three, plus the plain text link. They have no box or background, so each works on any site.

- **Rank:** the D of the Digivated wordmark is a solid shape holding the product's live rank. The number rolls up to it every six seconds.
- **Eyes:** the same wordmark with two small eyes in the D, looking up. For makers who don't want to show a number.
- **Climb:** "#5 on Digivated" inside one line that leaves the pill and becomes an arrow, like the logo's.

`server/floor-badges.mjs` draws them and writes the embed code; `server/floor-badge-art.mjs` holds the outlined letters, so no font loads on someone else's site. The image address is `/badge/<slug>.svg?style=rank|eyes|climb`, with `-dark` (for dark sites) and `-still` (no motion) added to the style. Installed badges use these addresses, so keep them working. Motion stops under reduced motion. If a rank can't be read, Rank shows the eyes and Climb says "Find us on Digivated".

`FloorBadgePicker.astro` is the one picker, on `/badges` and in the badge box on a maker's product page. Older `?theme=` badges and links to `/projects/listing/<id>` keep their artwork and still count.

## One app, one logo — December 25, 2026

The owner sent a new logo and asked for the whole site to feel like one calm app that someone designed piece by piece. This section replaces every earlier note on layout, colour, buttons, logo and home page art.

- **Logo:** a D standing on its flat side is a rocket with a round window and a blue flame. It is drawn once in `src/lib/brand.mjs`. `node scripts/build-brand.mjs` writes every logo file, wordmark, icon and share card from it into `public/`. The site build never draws them, because a build server has none of our fonts. `src/data/brand-assets.mjs` lists the official files for `/brand`, the sitemap, llms.txt and structured data; raise its version after redrawing one. Old file names still work. `Rocket.astro` is the mark as a character called D: its window is an eye that follows the pointer and blinks.
- **Styles:** `src/styles/pages/wall.css` loads `src/styles/floor/` in order: tokens, shell, controls, then one file per kind of page, and motion last. These files sit outside the cascade layers, so they win over the older page styles.
- **Colour:** ink acts, blue moves. Ink is for text and buttons. Blue is for what is chosen, moving or linked. The four point sources keep their own colours: blue bought, violet daily, orange earned, green bonus.
- **Actions:** two voices. Quiet actions are ink words with an underline. The one loud action on a view is D-shaped (`--r-d`) and lights its flame on hover. There are no pills. Labels, counts and states are words. Tabs and filters are words with one sliding blue line (`src/scripts/glide.js`). A chosen row has a short blue bar at its left.
- **Text:** pieces of text are set apart with space, never with dots or bullets. `src/scripts/text-motion.js` rolls a word into the next one.
- **Home hero:** the mark flies past the leading products to the rank your amount reaches. The number, price and date all answer the form below.
- **Points on a product page:** the D is a fuel tank, one layer for each source. Point at a row and its layer stays lit, the eye looks at it and the big number changes (`src/scripts/v2-score-motion.js`).
- **Conversations:** threads, comments, replies and alerts share one row: face, name and time, then the words, then quiet actions set wide apart. Text boxes are open, with no frame. Styles are in `talk.css`, the shared script in `src/scripts/talk.js`.
- **People:** a card says what a maker is building and what they are open to. Contact goes out by email or social account with a first message ready to edit. Reviews are counted in Ds and show who wrote them.
- **Your socials** (`SocialLinks.astro`): one card with one line for each network, a layout the owner likes on findly.tools. The mark is a small D in the network's own colour, then its name in bold with its address below, then one word: Connect opens the network and comes back through `/connect`, Add opens a single field right under the line, and Edit is for one that is linked. Linking fills the D with colour and turns the address into the person's own name. Eight show, and "Show all" opens the rest; one that is linked always shows. Which ones connect depends on `docs/sign-in-options.md`. The small blue tick, here and on the public profile, means the network itself gave us the name. A typed link never gets it.
- **Reading pages:** About, FAQ, How to launch, Privacy and Terms share `Reading.astro`, with a map that follows the page. Answers that open use `Answer.astro`.
- **Pilot:** the assistant on every page (`Pilot.astro`, `src/scripts/pilot.js`, `src/scripts/rich-text.js`, `src/styles/floor/pilot.css`). Full screen on a phone, a panel on a computer, or a wide view with past chats. `/api/agent` (`server/agent.mjs`) streams the steps it takes, finished pieces as cards, then the answer in light markdown. Its tools (`server/agent-tools.mjs`) only read, or prepare a card. A person always presses the button that saves, posts or pays. It opens only web pages the maker named or a listing links to. The AI comes from `ANTHROPIC_API_KEY`, or from Vercel's AI Gateway when `ASK_D_AI=vercel` (billed to the Vercel team, so set a project budget first). With neither, or signed out, the same tools run in a fixed order. Chats stay in the browser and are cleared on sign-out. Open it from anywhere with the `digivated:pilot` event. The rocket D is still the logo character; Pilot is the assistant's name.
- **Anything that opens:** `src/styles/floor/menus.css` and `src/scripts/pick.js`. Selects stay real selects but open our own list. Folded text uses one fine chevron. Never use a filled triangle.
- **Dashboard:** `/dashboard` shows one product at a time. A shelf of tiles picks it (`.desk-shelf`, the same in Overview and Analytics), and a blue ring slides to the open one. The product's card opens with the homepage's sky and three rockets: the one behind, you, and the one ahead, each as high as its points (`FlightScene.astro`, `desk-flight.js`). Below it come one sentence and the one loud button that passes the next product, then three figures and quiet actions. "Good next moves" sits beside it, and below it on phones. Files: `src/scripts/desk.js`, `desk-analytics.js` (the D filled by source, and a chart built from the sky's pixels) and `src/styles/pages/desk.css`.
- **Drafts:** the listing, profile, thread and review forms keep what you typed on the device until it is sent.
- **Preview deployments:** a preview shows the live site's public data and refuses every write (`server/preview-mirror.mjs`). Production never takes that path.

## Community, one place — December 25, 2026

The owner found the member list bare and half empty, and asked for one clean, engaging place that joins Community and Threads. This replaces the crowd, the member table and the Threads list page.

- **Two views, one line:** Feed and Makers, with one filter. `src/scripts/community.js` runs the page, `community-people.js` draws people, `src/lib/community-feed.mjs` holds the rules and has unit tests.
- **Feed:** posts are threads. One box posts in place; its first line becomes the title. A post outranks launches for a week, and longer while people answer. Launches come from The Floor. A day with five or more keeps its two strongest and puts the rest on one shelf. Every few items, one maker who said what they are looking for.
- **Nobody is a blank row:** a maker without a profile is introduced by their product. A member with neither is counted, and found by name in a search.
- **Someone to meet:** one maker at a time, in an order that changes once a day. Beside the feed on a wide screen, inside it on a phone.
- **Nothing is invented:** every item is a real post, a real launch, or something a maker says on their own profile.

### Crisp cards and one kind of tab — December 27, 2026

The owner asked for a consistent finish with the crispness of launchnest.io. These notes win over the ones above where they differ. The pass is styling only: titles, headings, copy, links and structured data did not change.

- **Corners:** `--r-d` and `--r-control` are 12px, for every button and field. Nothing that can be pressed is fully round.
- **Cards:** `--surface-shadow` starts with a 1px hairline (`--wall-line`) and a short shadow, so an edge shows on white and in the dark theme. Do not add a second border to a card that uses it.
- **Tabs and filters:** the board, News, Community, Tools, sign-in and account views all use words with the one sliding blue line. Add a new group to `GROUPS` in `src/scripts/glide.js`; never give the chosen word a tinted background.
- **Board rows:** rank and category are plain words. The bought, earned and bonus figures wear the colour of their part of the bar, so they need no dots.
- **Gradients:** one sky, defined once in `tokens.css`. `--sky` for covers, `--sky-wash` for a card that deserves a little light (page openings, the picked price, the side panels), `--sky-night` under white text, `--action-fill` for the main button. The light always falls from the top or the top right, and fades out before it meets text. Do not write a new decorative gradient in a component.
- **Embed badges:** one set (Rank, Eyes, Climb, Text), drawn by `server/floor-badges.mjs` and offered on `/badges`, the product page and the dashboard. The older image badges keep rendering for sites that already have them, but are never offered. The picker (`src/styles/floor/badge.css`) is one card: names on top, the badge, Light or Dark and Moving or Still as words, then one line of code with its copy button.

### Products — December 28, 2026

The owner asked for a real list of every product at `/products`, liking how launchnest.io lays theirs out, in place of the plain directory page.

- **One list, one drawing:** `server/products-page.mjs` draws `/products` and every `/categories/` page on one template (`src/pages/products.astro`). A category is the same list with one word chosen. Search, order and page live in the address, so each view can be linked, shared and read without scripts.
- **The browser only swaps:** `src/scripts/products.js` asks for the same address a link would and swaps in the answer. It never builds a card of its own. Styles are in `products.css`.
- **A card:** logo, name, one line, upvotes at the right with the arrow over the number, then category, date and "Visit site". The whole card opens the product's page. The fact beside the category is the one the list is ordered by.
- **In search:** each page of the list has its own address, orders share one, and searches are kept out. The questions under the list are the ones in the structured data (`productAnswers`).
- **Old addresses:** `/directory`, `/discover`, `/projects` and `/categories` forward here.

### The owner's workspace — December 28, 2026

The owner disliked the old dashboard and asked for one built from scratch: more control, close to an operating system, and very easy to use. This replaces every earlier note about `/admin`.

- **One place, nine apps:** Home, Launches, People, Money, Talk, News, Numbers, Library and Settings share one page (`src/pages/admin.astro`), one style sheet (`src/styles/admin/os.css`) and the modules in `src/scripts/os/`. The public site loads none of it.
- **The shape:** a dock of two-tone icons, a bar with search, and one white sheet. On a phone the dock becomes a bar at the bottom and a window becomes a full page with a way back.
- **Things open in windows:** a product, an account, a story or an article. Windows keep their place, stack, and can be put away. Never send the owner to another page to change something they are looking at.
- **One list of commands:** what can be done to a product is written once, in `listings.js`. Rows, menus, windows, the bar for several at once and the search box all read it. Add a control there, not in a view.
- **Quiet until needed:** actions are underlined words, the one main action on a sheet is the solid blue button, tabs are words with the sliding blue line, and red is only for what takes something away. No dots between facts, no fully round buttons.
- **Say what happened:** each change answers in one plain sentence with Undo where there is a way back. Anything that can't be undone asks first and says so.
- **Charts:** one series each, in the accent colour, with a line above that reads any day in words and a table behind "See the numbers".

### The live dock — December 28, 2026

The owner liked the live dock on outclimbed.com and asked for one here in place of the phone's bottom bar. The pages that bar linked to are all in the menu.

- **Six lists, one answer:** latest activity, today's ranking, new today, most upvoted, most clicks sent and points expiring soon. `digivated_v2_live()` reads them with the same rules as the board, and `/api/wall?view=live` is shared by every visitor for a minute. `src/components/LiveDock.astro` draws it, `src/scripts/live-dock.js` runs it, `src/styles/floor/live.css` styles it.
- **One tile moves:** a raised square tile glides to the chosen icon and the list opens beside it. Neighbors swell a little. A finger can slide along the icons. Nothing moves under reduced motion.
- **Color means the same thing:** each icon and its numbers wear the color those points have on the board.
- **On a phone** it is on every page, with the launch button at its end. **On a computer** it stands in the right margin of The Floor, Products and Daily, where it covers nothing.
- **Only real numbers:** the green light shows when a point landed in the last hour. An empty list says why. "Brought the most people" is left out because here it counts the same clicks.

### The Home Screen guide — December 30, 2026

The owner asked for a one-time, drawn-from-scratch moment on phones: an arrow and a few words that point at the browser's own button for adding Digivated to the Home Screen.

- **No card:** the page fades into its own background and the words sit on it, so the arrow can run off the page. One pen stroke with one loop, in the accent blue. It draws once, then gives a small double tap now and then. Nothing moves under reduced motion.
- **It aims:** the button is in a different place in iOS 27, 26 and older Safari, and in Chrome. `src/lib/home-guide.mjs` holds each one. Android gets one button when the browser offers its own prompt. When a browser changes its bar, change it there.
- **Manners:** once per phone. It waits for the cookie answer and for Safari's bar to be at full size, keeps off the launch form, sign-in, checkout and dashboard, and closes if the reader scrolls on. Browsers inside other apps can't add a page, so they never see it.
- **To see it again:** add `?homescreen` to any address on a phone.

### One finish for every page — December 30, 2026

The owner asked for spacing, type and consistency at the level of startupbase.io, with a footer that opens more of the site. Titles, headings, descriptions, structured data and addresses did not change.

- **Type scale:** `src/styles/floor/finish.css` is loaded last and holds it. Page title 36 (29 on a phone), section 24 (22), body 16, detail 14, smallest 12. Do not set a page title size in a page or component; use `--page-heading` and `--section-heading`.
- **One left edge:** every page, The Floor included, and the footer share the same column and leave the same 24px for the dock.
- **Footer:** `src/data/footer.mjs` holds six groups and the company line. Link the final address, never one that redirects, and never the same page twice. `tests/site-navigation.test.mjs` checks both.
- **Small words:** buttons use sentence case, dates read "Dec 29, 2026", and a value beside a link is set apart with space, not a dash.
