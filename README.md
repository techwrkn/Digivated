# Digivated

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/logo/svg/digivated_horizontal_white.svg">
  <img src="docs/logo/svg/digivated_horizontal_black.svg" alt="Digivated wordmark" width="280">
</picture>

Digivated is a launch platform for indie products with a live leaderboard called The Floor. Makers launch free or for $1, and products climb with points that are bought or earned from upvotes, visitors, reviews and a badge. Visitors find new products, follow the ranking, join threads and read sourced news. The public site is [digivated.com](https://digivated.com).

## Use it from an AI app

Digivated has its own MCP server, so Claude, ChatGPT, Cursor, VS Code and other apps can look things up, plan a launch and run a maker's own products:

```
https://digivated.com/mcp
```

[digivated.com/developers/mcp](https://digivated.com/developers/mcp) has a button or a command for every app. Reading needs no account. Claude Code can also add it as a plugin with three skills:

```sh
claude plugin marketplace add techwrkn/Digivated
claude plugin install digivated@digivated
```

There is a public [API](https://digivated.com/developers/api) too. The server lives in [`server/mcp`](server/mcp), and it is listed in the [official MCP registry](https://registry.modelcontextprotocol.io/?q=digivated) as `com.digivated/mcp`.

## Project structure

| Path | Purpose |
| --- | --- |
| `src/pages`, `src/components`, `src/styles`, `src/scripts` | Astro pages and browser UI |
| `api`, `server` | Vercel functions and server-side logic |
| `server/mcp` | The MCP server and the public API |
| `src/data` | Public content and navigation definitions |
| `plugins` | The plugin for Claude Code, Codex and Cursor, written by `scripts/build-plugins.mjs` |
| `supabase` | Database migrations and Edge Functions |
| `tests` | API, policy, and browser checks |
| `docs` | Feature and operations guides, including dated historical notes in `docs/archive` |
| `qa`, `monitoring` | Scheduled visual QA and production monitoring |
| `scripts` | One-off owner and maintenance scripts |

The site is built as static Astro pages with Vercel functions for accounts, products, points, community, news, and administrative flows. Supabase holds accounts, products and points. Upstash Redis holds profiles, threads, news, activity and limits. Stripe Checkout handles launches, points and subscriptions ([setup](docs/stripe-setup.md)). Access checks happen on the server.

## Local development

Use Node.js 24.

```sh
npm ci
npm run dev
```

The Astro dev server serves the pages; Vercel functions need the Vercel runtime or a dedicated test fixture. Do not put production secrets in browser code or commit `.env` files.

```sh
npm run build
npm test
npm run check:syntax
```

`npm run verify:content` is an additional private-content check that requires the ignored owner key. It is not part of ordinary local setup.

## Operations

- [Admin dashboard](docs/DIGIVATED-ADMIN.md): submissions, publishing, and owner workflows.
- [News](docs/NEWS.md): source rules, automatic publication, corrections, and member access.
- [Email setup](docs/account-email-setup.md): senders, keys, fallback and key rotation.
- [Monitoring](docs/monitoring.md): deployment and error monitoring.
- [Latest operations audit](docs/operations-audit-2026-11-09.md): verified platform state and follow-up findings.
- [Stripe payments](docs/stripe-setup.md): checkout, webhook, environment variables and go-live checklist.
- [App directories](docs/app-directories.md): where the MCP server and the plugin are listed, and how to update them.

`main` is connected to the Digivated Vercel project. Check the build and production URL after changes. Preserve the existing Stripe, Redis, and Supabase configuration when editing deployment settings. Historical launch notes are retained in `docs/archive` and other dated documents for reference; they are not current setup instructions.
