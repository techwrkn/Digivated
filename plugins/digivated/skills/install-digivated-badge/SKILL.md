---
name: install-digivated-badge
description: Add a product’s Digivated badge to its website code and verify it for 30 leaderboard points and a dofollow link. Use in a coding project when someone mentions the Digivated badge, their rank badge, free points or a free dofollow link.
---

# Add the Digivated badge to a website

1. Get the code with `get_badge` from the MCP server at https://digivated.com/mcp. It gives HTML and JSX. Pick `dark` when the badge sits on a dark background.
   Without the server, the HTML is `<a href="https://digivated.com/p/SLUG"><img src="https://digivated.com/badge/SLUG.svg?style=rank" alt="Find us on Digivated" height="30"></a>`.
2. Put it in a visible place that every visitor can reach. The footer works well.
3. Keep the link as it is: no nofollow, no redirect, no hidden styles.
4. It has to be in the page’s first HTML. In React, Vue or Svelte apps, render it on the server or put it in the HTML template, because a badge added later by JavaScript is not found.
5. If the site has a Content Security Policy, allow `https://digivated.com` in `img-src`.
6. Show the change, let the maker publish it, then call `verify_badge`. It adds 30 points and a dofollow link at once. Digivated checks the page daily, and both stay while the badge does.
