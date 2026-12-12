// Follow / Following buttons for places that show a creator by name (comments, thread pages).
// One shared module: every button for the same person stays in sync, and follow state for all
// visible authors is fetched in a single request. The server still decides everything; this only
// reads state and calls the same follow action the profile page uses.
import '../styles/follow-controls.css';

const PROFILE = /^\/creator\?id=([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i;
const buttons = new Map();   // person id -> Set of buttons
const known = new Map();     // person id -> following?
const pending = new Set();
let viewer = null;           // { token, id } or false when signed out
let timer = 0;

const plus = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M12 5v14M5 12h14" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>';
const check = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="m5 12.5 4.2 4.2L19 7" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>';

async function who() {
  if (viewer !== null) return viewer;
  try {
    const { accountSession } = await import('./account-session.js');
    const current = await accountSession({ optional: true });
    viewer = current.state === 'signed-in' ? { token: current.session.access_token, id: current.session.user?.id || '' } : false;
  } catch { viewer = false; }
  return viewer;
}

function paint(button, on) {
  const name = button.dataset.name || 'this member';
  button.classList.toggle('is-following', on);
  button.setAttribute('aria-pressed', String(on));
  button.setAttribute('aria-label', `${on ? 'Unfollow' : 'Follow'} ${name}`);
  button.innerHTML = on
    ? `<span class="dg-follow-on">${check}Following</span><span class="dg-follow-off">Unfollow</span>`
    : `${plus}<span>Follow</span>`;
}

function sync(id, on) {
  known.set(id, on);
  for (const button of buttons.get(id) || []) {
    if (!button.isConnected) { buttons.get(id).delete(button); continue; }
    paint(button, on);
  }
}

async function load() {
  timer = 0;
  const ids = [...pending]; pending.clear();
  const me = await who();
  if (!ids.length) return;
  let followed = new Set();
  if (me) {
    try {
      const response = await fetch('/api/creator-profile?action=follow-status&ids=' + ids.join(','), { headers: { Authorization: `Bearer ${me.token}` }, cache: 'no-store' });
      if (response.ok) followed = new Set((await response.json()).following || []);
    } catch { /* buttons stay hidden rather than showing a wrong state */ return; }
  }
  for (const id of ids) {
    sync(id, followed.has(id));
    for (const button of buttons.get(id) || []) button.hidden = Boolean(me && me.id === id);
  }
}

async function toggle(button, id) {
  const me = await who();
  if (!me) { location.href = '/login?next=' + encodeURIComponent(location.pathname + location.search); return; }
  const next = !known.get(id);
  const group = [...(buttons.get(id) || [])];
  for (const item of group) item.disabled = true;
  try {
    const response = await fetch('/api/creator-profile?action=follow', {
      method: 'POST', headers: { Authorization: `Bearer ${me.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, operation: next ? 'follow' : 'unfollow' }),
    });
    const reply = await response.json().catch(() => ({}));
    if (!response.ok) throw Error(reply.error || 'Could not update follow.');
    sync(id, Boolean(reply.following));
  } catch (error) {
    button.title = error.message;
  } finally {
    for (const item of group) item.disabled = false;
  }
}

// Returns a button for a comment or thread author, or null when they have no public profile.
export function followButton(profileUrl, name, { size = 'sm' } = {}) {
  const id = PROFILE.exec(profileUrl || '')?.[1];
  if (!id) return null;
  const button = document.createElement('button');
  button.type = 'button';
  button.className = `dg-follow dg-follow--${size}`;
  button.dataset.name = name || '';
  button.hidden = true;
  paint(button, Boolean(known.get(id)));
  button.addEventListener('click', event => { event.preventDefault(); toggle(button, id); });
  if (!buttons.has(id)) buttons.set(id, new Set());
  buttons.get(id).add(button);
  if (known.has(id)) {
    who().then(me => {
      // Searching or rotating the spotlight replaces previously rendered controls.
      for (const other of buttons.get(id)) {
        if (other !== button && !other.isConnected) buttons.get(id).delete(other);
      }
      button.hidden = Boolean(me && me.id === id);
    });
  } else {
    pending.add(id);
    if (!timer) timer = setTimeout(load, 60);
  }
  return button;
}
