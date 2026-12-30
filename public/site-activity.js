// A page visit is counted once per document; retries reuse the same identifier.
// No cookies, browser storage, personal details, or third-party requests.
(() => {
  if (location.hostname !== 'digivated.com') return;
  const visit = crypto.randomUUID();
  const format = new Intl.NumberFormat('en-US');
  const show = (el, value) => { if (el.dispatchEvent(new CustomEvent('digivated:metric', {detail:value, cancelable:true}))) el.textContent = value; };
  const visitPhrase = document.querySelector("[data-visit-phrase]");
  let counted = false;
  let pending = false;
  async function update() {
    if (document.visibilityState !== 'visible' || pending) return;
    pending = true;
    try {
      const response = await fetch(`/api/site-activity${counted ? '' : `?view=${visit}`}`, {
        method: 'POST', credentials: 'omit', cache: 'no-store', signal: AbortSignal.timeout(10000),
      });
      if (!response.ok) throw new Error('Unavailable');
      const data = await response.json();
      if (![data.visits, data.online].every(n => Number.isSafeInteger(n) && n >= 0)) throw new Error('Invalid counts');
      counted = true;
      if (visitPhrase) visitPhrase.hidden = false;
      document.querySelectorAll('[data-site-visits]').forEach(el => { show(el, format.format(data.visits)); });
      document.querySelectorAll('[data-site-online]').forEach(el => { show(el, format.format(data.online)); });
    } catch {
      if (visitPhrase) visitPhrase.hidden = true;
      document.querySelectorAll('[data-site-visits], [data-site-online]').forEach(el => { show(el, '—'); });
    } finally { pending = false; }
  }
  update();
  setInterval(update, visitPhrase ? 10000 : 30000);
  window.addEventListener("online", update);
  document.addEventListener('visibilitychange', update);
  window.addEventListener('pageshow', update);
})();
