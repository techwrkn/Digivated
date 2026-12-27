// Finishes a link started in "Your socials", then goes straight back to the profile being edited.
import { accountConnection } from './account-session.js';
import { api } from './v2-common.js';
import { ARRIVED } from './social-links.js';

const root = document.querySelector('[data-connect]');
const title = root.querySelector('[data-connect-title]');
const note = root.querySelector('[data-connect-note]');
const names = JSON.parse(title.dataset.names);
const { network = '', back = '', grant = '', state = '', issuer = '', token = '', error = '', code = '', detail = '' } = window.digivatedConnect || {};
const name = names[network];
const wait = ms => new Promise(done => setTimeout(done, ms));

function leave(news, id) {
  try { sessionStorage.setItem(ARRIVED, JSON.stringify({ network, at: Date.now(), ...news })); } catch { /* The profile still shows the link. */ }
  location.replace(back === 'creator' && id ? `/creator?id=${encodeURIComponent(id)}#edit` : '/dashboard?tab=profile');
}

async function finish() {
  root.querySelector(`[data-mark="${network}"]`).hidden = false;
  title.textContent = `Linking your ${name}`;
  document.title = `Linking your ${name} | Digivated`;
  const connection = await accountConnection().catch(() => null);
  const session = (await connection?.client.auth.getSession())?.data.session;
  if (!session) { location.replace('/login?next=' + encodeURIComponent('/dashboard?tab=profile')); return; }
  const id = session.user?.id;
  // Coming back opens a second session for the same person. It is not needed, so it is closed.
  if (token && token !== session.access_token) void fetch(`${connection.config.url}/auth/v1/logout?scope=local`, { method: 'POST', headers: { apikey: connection.config.key, Authorization: 'Bearer ' + token }, keepalive: true }).catch(() => {});
  if (code === 'identity_already_exists' && /another user/i.test(detail)) {
    leave({ type: true, message: `That ${name} account already belongs to someone else’s Digivated sign-in. You can still type your name.` }, id);
    return;
  }
  if (error && code !== 'identity_already_exists') {
    leave(/denied|declin|cancel/i.test(error + detail) ? { message: `You came back before linking ${name}. Nothing changed.` } : { type: true, message: `${name} did not finish. Type your name instead.` }, id);
    return;
  }
  const beat = wait(500);
  try {
    const answer = await api('/api/creator-profile?action=connect', { auth: true, body: { network, returned: true, ...(grant ? { grant, state, issuer } : {}) } });
    await beat;
    root.classList.add('is-linked');
    title.textContent = `Linked as ${answer.name}`;
    note.textContent = 'Taking you back to your profile.';
    await wait(900);
    leave({ ok: true }, id);
  } catch (failed) {
    leave({ type: true, message: failed.status ? failed.message : `${name} did not finish. Try once more, or type your name.` }, id);
  }
}

if (name) void finish();
else location.replace('/dashboard?tab=profile');
