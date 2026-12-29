---
name: launch-on-digivated
description: Draft and submit an indie product, app or AI tool to the Digivated leaderboard. Use when someone wants to launch, list or get their first visitors, for free or for $1.
---

# Launch a product on Digivated

You need the Digivated MCP server at https://digivated.com/mcp, signed in as the maker. Without it, write the same draft and give them a launch link with each value URL-encoded. It opens the launch form filled in, and they check it and submit it:
`https://digivated.com/submit?url=…&name=…&tagline=…&category=…&description=…`

1. Read the product’s page with `read_website`. Use only what it says. Do not invent features, numbers or customers.
2. Call `get_launch_options` for the next free date and today’s Instant Launch price.
3. Draft the listing:
   - Name: the product’s own name, up to 70 characters. It cannot change later.
   - Tagline: what it does and for whom, in one line of up to 130 characters. No slogans.
   - Category: ai, developer-tools, productivity, design, marketing, business or other.
   - Description: two to four short paragraphs. Say the problem, how it works, and what makes it different.
   - Logo: a square image from the site. Ask for one if the page has none.
4. Call `launch_product` with `preview` set to true, and show the maker the listing, the date and the price.
5. Submit only after a clear yes. The free plan joins the queue. The instant plan returns a payment link that the maker opens.
6. Finish with two things that help most right away: the badge on their site, worth 30 points and a dofollow link, and their referral link, where each new visitor adds a point.

Never promise traffic, sales or a rank. Never ask for a password or card number.
