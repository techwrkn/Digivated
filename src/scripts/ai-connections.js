// The dashboard's list of connected AI apps and personal keys: what each one may do, and one button to stop it.
import { SCOPES, markFor } from '../data/ai-apps.mjs';
import { aiMark } from '../lib/ai-marks.mjs';
import { ago, api, busy, copyField, el } from './v2-common.js';

const part = name => document.querySelector(`[data-ai-${name}]`);
const PATH = '/api/ai-apps';
/** "It can see your products and results, launch and edit them and post as you." */
const may = scopes => {
  const words = scopes.map(id => SCOPES[id].can);
  return 'It can ' + (words.length < 2 ? words[0] : words.slice(0, -1).join(', ') + ' and ' + words.at(-1)) + '.';
};
function mark({ kind, name, host }) {
  const frame = el('span', { class: 'desk-app-mark', 'aria-hidden': 'true' }), logo = kind === 'app' && aiMark(markFor(host), 24);
  if (logo) frame.innerHTML = logo; else frame.textContent = name.charAt(0).toUpperCase();
  return frame;
}

export async function mountAiApps() {
  const list = part('list'), status = part('status'), form = part('key-form'), made = part('made'), open = part('key');
  const show = connections => {
    list.hidden = !connections.length;
    list.replaceChildren(...connections.map(item => {
      const from = item.kind === 'key' ? 'Personal key' : item.host === 'localhost' ? 'On your computer' : item.host?.includes('.') ? 'Through ' + item.host : 'App on your device';
      const stop = el('button', { type: 'button', class: 'button', 'aria-label': `${item.kind === 'key' ? 'Remove' : 'Disconnect'} ${item.name}`, onclick: () => busy(stop, status, async () => {
        show((await api(PATH, { auth: true, body: { action: 'disconnect', id: item.id } })).connections);
        status.dataset.tone = 'ok';
        status.textContent = `${item.name} can no longer reach your account.`;
      }) }, item.kind === 'key' ? 'Remove' : 'Disconnect');
      return el('li', {}, mark(item), el('span', {}, el('strong', {}, item.name), el('small', {}, `${from}, last used ${ago(item.last_used_at)}. ${may(item.scopes)}`)), stop);
    }));
  };
  const close = () => { form.hidden = true; open.hidden = false; form.reset(); };
  open.addEventListener('click', () => { made.hidden = true; form.hidden = false; open.hidden = true; form.elements.name.focus(); });
  part('key-cancel').addEventListener('click', () => { close(); open.focus(); });
  form.addEventListener('submit', event => {
    event.preventDefault();
    void busy(form.querySelector('[type=submit]'), status, async () => {
      const { created, connections } = await api(PATH, { auth: true, body: { action: 'key', name: form.elements.name.value, scopes: [...form.querySelectorAll('[name=scope]:checked')].map(input => input.value) } });
      status.textContent = '';
      close();
      show(connections);
      made.querySelector('input').value = created.key;
      made.hidden = false;
      made.querySelector('input').select();
    });
  });
  const copy = made.querySelector('button');
  copy.addEventListener('click', () => copyField(made.querySelector('input'), copy, 'Copy key'));
  try { show((await api(PATH, { auth: true })).connections); }
  catch { status.textContent = 'Your connected apps could not be loaded. Refresh to try again.'; }
}
