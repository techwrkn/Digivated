// Runs inside the chat. It asks the chat for the tool's answer, draws it, and opens links through the chat.
// views.mjs puts this file and draw.js into the card as one script.
import { h, makeDrawings } from './draw.js';

const root = document.documentElement, app = document.getElementById('app'), view = root.dataset.view;
let host = {}, can = {};

/* ---------- Talking to the chat ---------- */

const waiting = new Map();
let last = 0;
const post = message => parent.postMessage({ jsonrpc: '2.0', ...message }, '*');
const ask = (method, params) => new Promise((resolve, reject) => { const id = ++last; waiting.set(id, { resolve, reject }); post({ id, method, params }); });
const HEARD = {
  'ui/notifications/tool-result': params => show(params),
  'ui/notifications/tool-cancelled': () => note('This was stopped before it finished.'),
  'ui/notifications/host-context-changed': params => dress(params),
};
addEventListener('message', event => {
  const message = event.data;
  if (event.source !== parent || message?.jsonrpc !== '2.0') return;
  if (!message.method) {
    const wait = waiting.get(message.id);
    waiting.delete(message.id);
    return message.error ? wait?.reject(new Error(message.error.message)) : wait?.resolve(message.result);
  }
  HEARD[message.method]?.(message.params || {});
  if (message.id !== undefined) post(['ping', 'ui/resource-teardown'].includes(message.method) ? { id: message.id, result: {} } : { id: message.id, error: { code: -32601, message: 'Method not found' } });
});
function dress(context = {}) {
  host = { ...host, ...context };
  root.dataset.theme = host.theme || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  for (const [name, value] of Object.entries(context.styles?.variables || {})) if (/^--[\w-]+$/.test(name) && value) root.style.setProperty(name, value);
  const fonts = context.styles?.css?.fonts;
  if (fonts && !document.getElementById('fonts')) document.head.append(h('style', { id: 'fonts' }, fonts));
  const edge = context.safeAreaInsets;
  if (edge) document.body.style.padding = ['top', 'right', 'bottom', 'left'].map(side => 18 + (Number(edge[side]) || 0) + 'px').join(' ');
}
async function visit(url) {
  if (!/^https:\/\//.test(url || '')) return;
  if (can.openLinks) {
    const answer = await ask('ui/open-link', { url }).catch(() => ({ isError: true }));
    if (!answer?.isError) return;
  } else {
    const tab = window.open(url, '_blank');
    if (tab) return void (tab.opener = null);
  }
  note('The chat did not open this address. Copy it instead: ' + url, true);
}

/* ---------- Showing it ---------- */

function note(text, under) {
  const line = h('p', { class: 'soft', role: 'status', style: under ? 'margin-top:12px' : '' }, text);
  if (!under) return app.replaceChildren(line);
  app.querySelector('[role=status]')?.remove();
  app.append(line);
}
async function say(text) {
  const answer = await ask('ui/message', { role: 'user', content: [{ type: 'text', text }] }).catch(() => ({ isError: true }));
  if (answer?.isError) note('Say “submit it” in the chat to send it.', true);
  return !answer?.isError;
}
function show(result) {
  const said = result.content?.find(part => part.type === 'text')?.text || '';
  // The rest of an error's text is advice for the assistant.
  if (result.isError) return note(result._meta?.['digivated/error']?.message || said || 'That did not work. Try again in a minute.');
  let data = result.structuredContent;
  if (!data) { try { data = JSON.parse(said); } catch { return note(said); } }
  const draw = makeDrawings({ locale: () => host.locale, visit, send: can.message ? say : null })[view];
  try { app.replaceChildren(...draw(data).flat(3).filter(Boolean)); } catch { return note('This answer could not be drawn here. It is in the chat above.'); }
  if (result._meta?.['digivated/test']) app.append(h('p', { class: 'soft small', style: 'margin-top:16px' }, 'Test mode. This data is made up.'));
}

dress();
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => dress());
let tall = 0;
new ResizeObserver(() => {
  const height = Math.ceil(document.body.getBoundingClientRect().height);
  if (height && height !== tall) post({ method: 'ui/notifications/size-changed', params: { height: tall = height } });
}).observe(document.body);
ask('ui/initialize', { appInfo: { name: 'Digivated', version: '1.0.0' }, appCapabilities: { availableDisplayModes: ['inline'] }, protocolVersion: '2026-01-26' }).then(answer => {
  can = answer?.hostCapabilities || {};
  dress(answer?.hostContext);
  post({ method: 'ui/notifications/initialized' });
}).catch(() => note('This chat could not show the card.'));
