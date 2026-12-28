// The approval page for AI apps: who is asking, what for, and the maker's answer.
import { markFor } from '../data/ai-apps.mjs';
import { accountSession } from './account-session.js';
import { api, el } from './v2-common.js';

const page = document.querySelector('[data-consent]');
const get = name => page.querySelector(`[data-consent-${name}]`);
const form = get('form'), params = new URLSearchParams(location.search), request = params.get('request') || '';
const login = () => location.replace('/login?next=' + encodeURIComponent('/oauth/consent?request=' + request));

function say(title, lead) {
  get('title').textContent = title;
  get('lead').textContent = lead;
  document.title = title + ' | Digivated';
}
function stop(title, lead) {
  page.classList.remove('is-waiting');
  page.classList.add('is-stopped');
  form.hidden = true;
  get('help').hidden = false;
  say(title, lead);
}
const broken = reason => ['The app’s request was not complete', `Nothing was shared. Update your AI app and connect again. If it keeps happening, its makers need to know this: ${reason}`];
const PROBLEMS = {
  app: ['This app is not known here', 'Remove Digivated from your AI app, add it again and connect once more.'],
  address: ['This request does not match the app', 'It would send your answer somewhere the app did not register, so nothing was shared. Start again from your AI app.'],
  busy: ['That did not work just now', 'Nothing was shared. Wait a minute, then connect again from your AI app.'],
  pkce: broken('Digivated needs PKCE with S256.'),
  type: broken('Digivated needs response_type=code.'),
  resource: broken('the resource it asked for is not Digivated.'),
  state: broken('the state it sent is too long.'),
  twice: broken('it sent the same field twice.'),
};

/** The logo is only used for a place that proves who is asking. Everything else gets its first letter. */
function draw({ app, host, returns_to: place }) {
  const mark = page.querySelector(`[data-mark="${markFor(host || place)}"]`), letter = get('letter');
  if (mark) mark.hidden = false;
  else { letter.textContent = app.charAt(0).toUpperCase(); letter.hidden = false; }
}
const permission = scope => el('label', { class: 'consent-scope' },
  el('input', { type: 'checkbox', name: 'scope', value: scope.id, checked: true, disabled: scope.required }),
  el('span', {}, el('strong', {}, scope.label), el('small', {}, scope.detail)));

async function start() {
  const problem = params.get('problem');
  if (Object.hasOwn(PROBLEMS, problem)) return stop(...PROBLEMS[problem]);
  if (!/^[A-Za-z0-9_-]{20,60}$/.test(request)) return stop('Connect an AI app', 'Start from your AI app. It brings you here to say what it may do.');
  let ask, who;
  try { [ask, who] = await Promise.all([api('/api/ai-apps?request=' + encodeURIComponent(request)), accountSession()]); }
  catch (error) { return error.status === 410 ? stop('This request has expired', 'Nothing was shared. Start again from your AI app.') : stop(...PROBLEMS.busy); }
  if (['signed-out', 'unverified'].includes(who.state)) return login();
  if (who.state !== 'signed-in') return stop(...PROBLEMS.busy);
  draw(ask);
  page.classList.remove('is-waiting');
  const place = ask.returns_to.includes('.') ? ask.returns_to : 'the app on this device';
  say(`Connect ${ask.app} to Digivated`, ask.host && ask.host !== ask.returns_to ? `It says it is from ${ask.host}, and your answer goes to ${place}.` : `Your answer goes to ${place}.`);
  get('account').textContent = who.email;
  get('scopes').append(...ask.scopes.map(permission));
  get('local').hidden = !ask.local;
  form.hidden = false;
  get('title').focus({ preventScroll: true });

  const answer = async allow => {
    const buttons = [get('allow'), get('deny'), get('switch')];
    buttons.forEach(button => { button.disabled = true; });
    get('error').textContent = '';
    try {
      const scopes = [...form.querySelectorAll('[name=scope]:checked')].map(input => input.value);
      const { redirect } = await api('/api/ai-apps', { auth: true, body: { action: 'answer', request, allow, scopes } });
      form.hidden = true;
      page.classList.add(allow ? 'is-joined' : 'is-stopped');
      say(allow ? `${ask.app} is connected` : 'Nothing was shared', allow ? 'You can close this page once the app shows it.' : `${ask.app} has no access to your account.`);
      get('back').href = redirect;
      get('after').hidden = false;
      // An app link leaves this page open, so it already says how it went.
      setTimeout(() => location.assign(redirect), allow ? 650 : 0);
    } catch (error) {
      if (error.status === 410) return stop('This request has expired', 'Nothing was shared. Start again from your AI app.');
      if (error.status === 401) return login();
      get('error').textContent = error.message;
      buttons.forEach(button => { button.disabled = false; });
    }
  };
  form.addEventListener('submit', event => { event.preventDefault(); void answer(true); });
  get('deny').addEventListener('click', () => void answer(false));
  get('switch').addEventListener('click', async () => {
    await who.client.auth.signOut({ scope: 'local' }).catch(() => {});
    login();
  });
}
void start();
