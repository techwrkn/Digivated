import { api } from './v2-common.js';
import { handleProblem, normalizeHandle } from '../lib/creator-handle.mjs';

const PENDING = 'digivated:pending-profile:v1';
const FRESH_MS = 2 * 86400000;

/** Remember what someone typed at sign-up until they have a session to save it with. */
export function rememberPending(state) {
  try {
    if (!state.handle && !Object.keys(state.socials || {}).length) localStorage.removeItem(PENDING);
    else localStorage.setItem(PENDING, JSON.stringify({ ...state, at: Date.now() }));
  } catch { /* Storage can be unavailable; the claim step on the submit page still works. */ }
}

export function pendingProfile() {
  try {
    const saved = JSON.parse(localStorage.getItem(PENDING) || 'null');
    return saved && Date.now() - Number(saved.at) < FRESH_MS && typeof saved.handle === 'string' ? saved : null;
  } catch { return null; }
}

export const clearPending = () => { try { localStorage.removeItem(PENDING); } catch { /* Nothing to clear. */ } };

/** Save the remembered handle and socials. A taken or invalid handle is dropped so it never loops. */
export async function applyPending(post) {
  const saved = pendingProfile();
  if (!saved?.handle) { clearPending(); return null; }
  try {
    const result = await post({ handle: saved.handle, ...(saved.socials && Object.keys(saved.socials).length ? { socials: saved.socials } : {}) });
    clearPending();
    return result;
  } catch (error) {
    if (!error.status || error.status >= 500) return null;
    clearPending();
    return null;
  }
}

/**
 * Live availability for an @handle input.
 * Returns what the caller needs to submit: the clean handle, the typed socials, and whether the handle is usable.
 */
export function mountHandleFields(root, { onChange = () => {} } = {}) {
  const input = root.querySelector('[data-handle-input]');
  const status = root.querySelector('[data-handle-status]');
  const idle = status.textContent;
  let state = 'idle';
  let sequence = 0;
  let timer;

  const set = (next, text) => {
    state = next;
    status.dataset.state = next;
    status.textContent = text;
    input.setAttribute('aria-invalid', next === 'taken' || next === 'invalid' ? 'true' : 'false');
    onChange();
  };

  const check = async () => {
    const handle = normalizeHandle(input.value);
    const mine = ++sequence;
    if (!handle) return set('idle', idle);
    const problem = handleProblem(handle);
    if (problem) return set('invalid', problem);
    set('checking', 'Checking…');
    try {
      const result = await api('/api/creator-profile?action=handle&h=' + encodeURIComponent(handle), { auth: true });
      if (mine !== sequence) return;
      if (result.available) set('available', result.mine ? `@${handle} is yours.` : `@${handle} is available. Your profile will be digivated.com/@${handle}`);
      else set('taken', result.reason || 'That handle is taken.');
    } catch {
      if (mine === sequence) set('unknown', 'Could not check that right now. We’ll try again when you save.');
    }
  };

  input.addEventListener('input', () => {
    // Tolerate a pasted @name or a capital letter, as people expect from social sites.
    const clean = input.value.replace(/^@+/, '').toLowerCase();
    if (clean !== input.value) input.value = clean;
    clearTimeout(timer);
    timer = setTimeout(check, 350);
    set(input.value ? 'checking' : 'idle', input.value ? 'Checking…' : idle);
  });

  return {
    input,
    /** The handle as typed, normalised; empty when blank. */
    handle: () => normalizeHandle(input.value),
    /** Typed socials by platform. Blank boxes are left out. */
    socials: () => Object.fromEntries([...root.querySelectorAll('[data-social-input]')]
      .map(box => [box.name, box.value.trim().replace(/^@+/, '')]).filter(([, value]) => value)),
    /** True when the handle is empty or fine; false while it is invalid or taken. */
    usable: () => !input.value || !['invalid', 'taken'].includes(state),
    check,
    focus: () => input.focus(),
  };
}
