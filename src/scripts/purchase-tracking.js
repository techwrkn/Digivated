// GA purchase tracking for Stripe Checkout returns.
//
// The browser never decides the amount or offer. It sends the Stripe session
// id from the success URL to Digivated's authenticated verification endpoint,
// which checks Stripe and the server checkout record and returns the only
// payload that may be sent to GA. Historical purchases are not backfilled,
// and subscription renewals are not counted here: a renewal has no browser
// return, and Digivated does not store a GA client id or consent state to
// attribute it honestly. The initial subscription purchase does count.

export const CHECKOUT_TYPES = [
  'instant_launch', 'boost', 'wallet_topup',
  'always_on_today', 'sponsor_slot', 'streak_freeze',
];

export const checkoutTypeForKind = kind => CHECKOUT_TYPES.includes(kind) ? kind : 'other';

const SESSION_ID = /^cs_(?:test|live)_[A-Za-z0-9]+$/;
const TRANSACTION_ID = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const seenInMemory = new Set();
const guardKey = transactionId => 'digivated:purchase:' + transactionId;

function alreadyTracked(storage, transactionId) {
  if (seenInMemory.has(transactionId)) return true;
  try { return storage?.getItem(guardKey(transactionId)) === '1'; } catch { return false; }
}

function markTracked(storage, transactionId) {
  seenInMemory.add(transactionId);
  try { storage?.setItem(guardKey(transactionId), '1'); } catch { /* In-memory guard still applies. */ }
}

function unmarkTracked(storage, transactionId) {
  seenInMemory.delete(transactionId);
  try { storage?.removeItem?.(guardKey(transactionId)); } catch { /* Best effort. */ }
}

const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

/**
 * Handle a Stripe success return exactly once per transaction.
 * Dependencies are injectable for tests. In the browser, verify posts to the
 * authenticated endpoint, track is the consent-gated digivatedTrack, and
 * replaceUrl strips payment parameters from the address bar.
 */
export async function trackPurchaseReturn({
  search = '',
  verify,
  getTrack,
  storage = null,
  replaceUrl = () => {},
  sleep = pause,
  attempts = 6,
  trackWaitAttempts = 30,
  onPurchase = null,
} = {}) {
  const query = new URLSearchParams(search);
  const sessionId = query.get('session_id') || '';
  if (query.get('payment') !== 'success' || !SESSION_ID.test(sessionId)) return 'ignored';

  // Strip the Stripe session id from the URL before anything can send it to
  // GA. Other parameters the page still needs, such as launchId, stay.
  query.delete('payment');
  query.delete('session_id');
  replaceUrl(query);

  let purchase = null;
  for (let attempt = 0; attempt < attempts; attempt++) {
    try {
      const result = await verify(sessionId);
      if (result?.status === 'verified' && result.purchase) { purchase = result.purchase; break; }
      if (result?.status !== 'pending') return 'rejected';
    } catch (error) {
      // A brief retry covers Stripe or webhook state that is not ready yet.
      // Auth and validation failures are final.
      if (![409, 429, 500, 502, 503, 504].includes(error?.status)) return 'rejected';
    }
    if (attempt + 1 < attempts) await sleep(Math.min(1000 * 2 ** attempt, 8000));
  }
  if (!purchase || !TRANSACTION_ID.test(purchase.transaction_id || '')) return 'pending';

  const transactionId = purchase.transaction_id.toLowerCase();
  if (alreadyTracked(storage, transactionId)) {
    if (typeof onPurchase === 'function') onPurchase({ ...purchase, transaction_id: transactionId });
    return 'duplicate';
  }

  // digivatedTrack exists only after analytics consent. If the visitor is
  // still looking at the consent banner, wait briefly for their choice
  // instead of dropping a real purchase or sending it without consent.
  let send = typeof getTrack === 'function' ? getTrack() : null;
  for (let attempt = 0; typeof send !== 'function' && attempt < trackWaitAttempts; attempt++) {
    await sleep(2000);
    send = getTrack();
  }
  if (typeof send !== 'function') send = null;
  if (!send) return 'no-consent';

  markTracked(storage, transactionId);
  try {
    send('purchase', { ...purchase, transaction_id: transactionId });
  } catch {
    unmarkTracked(storage, transactionId);
    return 'pending';
  }
  if (typeof onPurchase === 'function') onPurchase({ ...purchase, transaction_id: transactionId });
  return 'tracked';
}

/** Browser wiring used by the wall and submit pages. */
export function trackPurchaseFromUrl(api) {
  return trackPurchaseReturn({
    search: location.search,
    verify: sessionId => api('/api/checkout?action=verify', { auth: true, body: { sessionId } }),
    // Read at call time so a consent choice made after the return counts.
    getTrack: () => typeof window.digivatedTrack === 'function' ? window.digivatedTrack : null,
    storage: (() => { try { return localStorage; } catch { return null; } })(),
    replaceUrl: query => {
      const rest = query.toString();
      history.replaceState(null, '', location.pathname + (rest ? '?' + rest : '') + location.hash);
    },
    onPurchase: purchase => {
      if (purchase.checkout_type !== 'boost') return;
      const key = 'digivated:boost-used:' + purchase.transaction_id;
      try {
        if (localStorage.getItem(key) === '1') return;
        localStorage.setItem(key, '1');
      } catch { /* Storage optional. */ }
      window.digivatedTrack?.('boost_used', { boost_type: 'paid_points' });
    },
  }).catch(() => 'pending');
}
