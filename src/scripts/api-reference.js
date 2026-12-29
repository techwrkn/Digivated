// The developer pages: one choice of language for every example, and requests that run right on the page. What needs an
// account runs in test mode, so it never touches a real one.
import './copy.js';
import './glide.js';
import './reading.js';
import { TEST_KEY } from '../../server/mcp/limits.mjs';
import { codeFor, LANGUAGES, requestUrl, tint } from '../lib/api-code.mjs';

const KEPT = 'digivated:code-language';
const switcher = document.querySelector('[data-language]');
const requests = [...document.querySelectorAll('[data-request]')].map(box => ({ code: box.querySelector('code'), request: JSON.parse(box.dataset.request) }));

function show(language) { for (const { code, request } of requests) code.innerHTML = tint(codeFor(language, request)); }
if (switcher) {
  switcher.hidden = false;
  let kept = '';
  try { kept = localStorage.getItem(KEPT); } catch {}
  if (kept !== 'curl' && Object.hasOwn(LANGUAGES, kept || '')) { switcher.querySelector(`[value="${kept}"]`).checked = true; show(kept); }
  switcher.addEventListener('change', event => {
    show(event.target.value);
    try { localStorage.setItem(KEPT, event.target.value); } catch {}
  });
}

for (const button of document.querySelectorAll('[data-run]')) {
  const place = button.closest('[data-try]'), request = JSON.parse(place.querySelector('[data-request]').dataset.request), { method, body, key, sandbox } = request, { pathname, search } = new URL(requestUrl(request)), answer = place.querySelector('.op-answer');
  button.hidden = false;
  button.addEventListener('click', async () => {
    button.disabled = true;
    button.textContent = 'Running';
    const started = performance.now();
    let note, text, data;
    try {
      const response = await fetch(pathname + search, {
        method, body: body && JSON.stringify(body), headers: { ...(key ? { Authorization: 'Bearer ' + TEST_KEY } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) },
      });
      data = await response.json();
      text = JSON.stringify(data, null, 2);
      note = `${key || sandbox ? 'Test' : 'Live'} answer, ${response.status} in ${Math.round(performance.now() - started)} ms`;
    } catch { note = 'No answer. Check your connection and run it again.'; }
    button.disabled = false;
    button.textContent = 'Run it again';
    answer.querySelector('summary,figcaption').textContent = note;
    if (text) answer.querySelector('code').innerHTML = tint(text);
    answer.hidden = false;
    if ('open' in answer) answer.open = Boolean(text);
    place.dispatchEvent(new CustomEvent('answer', { detail: data }));
  });
}
