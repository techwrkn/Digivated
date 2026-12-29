// A launch link opens the launch form with a listing already filled in. It is only an address, so any AI chat can write one,
// connected or not. Opening it sends nothing: the maker signs in, checks the listing and submits it.

/** What a link can hold, in the order of the form. The API calls the first and the last one website and plan, and a link may too. */
export const LINK_FIELDS = {
  url: 'The product’s website. The form reads the logo there, and whatever the link leaves out.',
  name: 'Up to 70 characters.',
  tagline: 'What it does, in one line of up to 130 characters.',
  category: '`ai`, `developer-tools`, `productivity`, `design`, `marketing`, `business` or `other`.',
  description: 'Plain text. Up to 1,000 characters fit in a link, and up to 4,000 in the form.',
  launch: '`free` for the daily queue, or `instant` to go live today.',
};
const FORM = 'https://digivated.com/submit';
/** The same as a URI template (RFC 6570), for programs and models. */
export const LAUNCH_LINK = `${FORM}{?${Object.keys(LINK_FIELDS).join()}}`;
/** The same with the free queue already chosen. */
export const FREE_LAUNCH_LINK = `${FORM}?launch=free{&${Object.keys(LINK_FIELDS).filter(name => name !== 'launch').join()}}`;
export const launchLink = fields => FORM + '?' + new URLSearchParams(fields);

const cut = (text, max) => text.length > max ? text.slice(0, max + 1).replace(/\s+\S*$/, '').slice(0, max) : text;
const line = max => text => cut(text.replace(/\s+/g, ' ').trim(), max);
const TEXT = {
  name: line(70), tagline: line(130), category: text => text.trim().toLowerCase().replace(/[\s_]+/g, '-'),
  description: text => cut(text.replace(/\r\n?/g, '\n').trim(), 4000),
};
/** Splits the address of the form: `listing` is the text for its fields, and `query` is everything that stays in the address. */
export function readLaunchLink(search) {
  const query = new URLSearchParams(search), listing = {};
  for (const [other, name] of [['website', 'url'], ['plan', 'launch']]) {
    if (query.has(other) && !query.has(name)) query.set(name, query.get(other));
    query.delete(other);
  }
  const url = query.get('url');
  if (url && !/^https?:\/\//i.test(url)) query.set('url', 'https://' + url.trim());
  for (const [name, tidy] of Object.entries(TEXT)) {
    const said = tidy(query.get(name) || '');
    if (said) listing[name] = said;
    query.delete(name);
  }
  return { listing, query };
}

/* ---------- Waiting through sign-in ---------- */

// The text waits in this browser while someone signs in or makes an account. It is too long to travel with every sign-in provider.
const KEY = 'digivated:launch-link', DAY = 86400000;
export const filled = listing => Object.keys(listing).length > 0;
export function keepLink(listing, url) {
  try { localStorage.setItem(KEY, JSON.stringify({ listing, url, at: Date.now() })); } catch { /* It still works for someone who is signed in. */ }
}
/** The listing of the last link, when it was for this website and opened within a day. */
export function waitingLink(url) {
  try {
    const link = JSON.parse(localStorage.getItem(KEY));
    return link.url === url && Date.now() - link.at < DAY ? link.listing : {};
  } catch { return {}; }
}
export function dropLink() {
  try { localStorage.removeItem(KEY); } catch { /* It ends by itself after a day. */ }
}
