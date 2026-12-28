import { returnPath } from '../lib/return-path.mjs';
import { accountConnection } from './account-session.js';
import { api, el } from './v2-common.js';
import { burst } from './burst.js';
import { makerReady, makerStep } from './maker-step.js';

const get = name => document.querySelector(`[${name}]`);
const { path, submit, community, connect } = returnPath(new URLSearchParams(location.search).get('next'));
const next = path === '/welcome' ? '' : path;
const access = get('data-welcome-access');
const stage = get('data-welcome');
const photo = get('data-card-photo');
const blank = [...photo.childNodes];
if (next) get('data-welcome-later').href = next;

function paint(maker) {
  photo.replaceChildren(...(maker.photo ? [el('img', { src: maker.photo, alt: '' })] : blank));
  get('data-card-name').textContent = maker.name || 'Your name';
  get('data-card-handle').textContent = maker.handle || 'yourname';
  get('data-card-bio').textContent = maker.bio || 'What you make, in a line or two.';
}

function finished(profile) {
  const done = get('data-done');
  get('data-done-title').textContent = 'Nice to meet you, ' + profile.name + '.';
  get('data-done-profile').href = '/@' + profile.handle;
  if (next && !next.startsWith('/dashboard')) {
    const go = get('data-done-next');
    go.href = next;
    go.textContent = submit || next === '/launch' ? 'Continue to your launch' : connect ? 'Finish connecting your AI app' : 'Continue where you left off';
    get('data-done-text').textContent = submit || next === '/launch' ? 'Your profile is live. Your launch is waiting where you left it.' : community ? 'Your profile is live. Now join the conversation.' : connect ? 'Your profile is live. One click left to connect your AI app.' : 'Your profile is live.';
  }
  done.hidden = false;
  stage.classList.add('is-done');
  done.focus();
  burst(done.querySelector('.d-eyes'));
}

(async () => {
  // Preview deployments have no accounts of their own: the step opens to look at, and nothing is sent.
  const lookOnly = document.documentElement.hasAttribute('data-preview');
  let profile = null, id = 'preview', known = null;
  try {
    const connection = await accountConnection({ optional: true });
    const session = connection && (await connection.client.auth.getSession()).data.session;
    if (session) {
      ({ profile, id } = await api('/api/creator-profile', { auth: true }));
      const about = session.user?.user_metadata || {};
      known = { name: about.full_name || about.name || '', handle: about.user_name || '' };
    }
    else if (connection || !lookOnly) { location.replace('/login?mode=signup&next=%2Fwelcome'); return; }
  } catch (error) {
    if (error.status === 401) { location.replace('/login?mode=signup&next=%2Fwelcome'); return; }
    access.textContent = 'Your profile could not be opened. Refresh to try again.';
    return;
  }
  // Nothing left to ask.
  if (makerReady(profile)) { location.replace(next || '/dashboard?tab=profile'); return; }
  access.hidden = id !== 'preview';
  if (id === 'preview') access.textContent = 'This is a preview, so nothing you enter is saved.';
  stage.hidden = false;
  makerStep(get('data-maker-step'), { key: 'digivated:maker-draft:' + id, profile, id, known, onChange: paint, onSaved: finished });
})();
