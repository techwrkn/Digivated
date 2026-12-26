import { safeSearchHref } from './discovery-search.mjs';

export function projectFeedbackHref(id, pageUrl) {
  const path = /^\/(?:p|projects\/(?:listing\/)?)[a-z0-9][a-z0-9-]*$/.test(pageUrl || '')
    ? pageUrl
    : `/projects/listing/${encodeURIComponent(id)}`;
  return path + '#feedback';
}

// Links to a maker's own site. Every live project gets a normal followed (dofollow) link:
// no nofollow, ugc or sponsored, no redirect and no script in between.
// The referrer policy sends only "https://digivated.com/" so makers can see the visit in
// their analytics, even though the site's default policy sends no referrer.
export const PROJECT_LINK_REL = 'noopener';
export const PROJECT_LINK_REFERRER = 'strict-origin-when-cross-origin';

// Attribute string for server-rendered anchors.
export const projectLinkAttrs = () => ` target="_blank" rel="${PROJECT_LINK_REL}" referrerpolicy="${PROJECT_LINK_REFERRER}"`;

// Same attributes for anchors built in the browser.
export function setProjectLink(anchor, href) {
  anchor.href = href;
  anchor.target = '_blank';
  anchor.rel = PROJECT_LINK_REL;
  anchor.referrerPolicy = PROJECT_LINK_REFERRER;
  return anchor;
}

// Visit buttons on the board and directory add ?ref=digivated for makers who track it.
// Launch pages link to the exact URL the maker submitted.
export function projectVisitHref(value) {
  try {
    const url = new URL(safeSearchHref(value));
    if (!/^https?:$/.test(url.protocol)) return '';
    if (!url.searchParams.has('ref')) url.searchParams.set('ref', 'digivated');
    return url.href;
  } catch {
    return '';
  }
}
