// Keeps a half-finished form in this browser, so closing the tab in the middle never loses work.
// Pictures cannot be read back from a file box; callers pass the prepared image through `extra`.
const SKIP = new Set(['file', 'password', 'submit', 'button', 'reset', 'image']);
const FRESH_MS = 30 * 86400000;
const choice = field => field.type === 'radio' || field.type === 'checkbox';

export function keepDraft(form, key, { extra = () => ({}), onKept = () => {}, skip = [] } = {}) {
  const kept = () => [...form.elements].filter(field => field.name && !SKIP.has(field.type) && !skip.includes(field.name));
  let timer = 0;
  let on = true;
  const drop = () => { try { localStorage.removeItem(key); } catch { /* Storage can be unavailable. */ } };

  function save() {
    clearTimeout(timer);
    timer = 0;
    if (!on) return;
    const draft = { at: Date.now(), fields: kept().map(field => [field.name, field.value, choice(field) ? field.checked : null]) };
    try { localStorage.setItem(key, JSON.stringify({ ...draft, extra: extra() })); onKept(); }
    catch { try { localStorage.setItem(key, JSON.stringify(draft)); onKept(); } catch { /* Storage is full or off. */ } }
  }
  const soon = () => { clearTimeout(timer); timer = setTimeout(save, 300); };
  form.addEventListener('input', soon);
  form.addEventListener('change', soon);
  // Leaving within that short wait still counts.
  addEventListener('pagehide', () => { if (timer) save(); });

  return {
    save,
    /** Puts the draft back into the form and returns its extras, or null when there is nothing to restore. */
    restore() {
      let draft;
      try { draft = JSON.parse(localStorage.getItem(key)); } catch { return null; }
      if (!Array.isArray(draft?.fields)) return null;
      if (Date.now() - Number(draft.at) > FRESH_MS) { drop(); return null; }
      const waiting = [...draft.fields];
      for (const field of kept()) {
        const at = waiting.findIndex(([name, value]) => name === field.name && (!choice(field) || value === field.value));
        if (at < 0) continue;
        const [[, value, checked]] = waiting.splice(at, 1);
        if (choice(field)) field.checked = Boolean(checked); else field.value = value;
      }
      return draft.extra || {};
    },
    /** Brings a kept draft up to date after a change that saved itself. Without one, nothing is kept. */
    touch() { let kept = null; try { kept = localStorage.getItem(key); } catch { /* Storage can be unavailable. */ } if (kept || timer) save(); },
    /** Saved for real: forget the draft. */
    clear() { clearTimeout(timer); timer = 0; drop(); },
    /** Nothing typed after this is kept until resume(). */
    pause() { on = false; clearTimeout(timer); timer = 0; },
    resume() { on = true; },
  };
}
