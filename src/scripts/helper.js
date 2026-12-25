import { api } from './v2-common.js';

const DRAFT = 'digivated:listing-draft';

/** Reads a site and drafts one task. Needs an account; see server/helper.mjs. */
export const askD = (task, url) => api('/api/helper', { auth: true, body: { task, url } });

/** A draft made with Pilot waits here until its form ('listing', 'profile' or 'thread') picks it up. */
export function takeDraft(task = 'listing') {
  try {
    const draft = JSON.parse(sessionStorage.getItem(DRAFT));
    if (draft?.task !== task) return null;
    sessionStorage.removeItem(DRAFT);
    return draft;
  } catch { return null; }
}
export function handOver(task, draft, page) {
  try { sessionStorage.setItem(DRAFT, JSON.stringify({ ...draft, task })); } catch { /* The form still opens. */ }
  location.assign(page);
}

/** Opens the conversation, with a question already on its way when one is given. The panel lives in pilot.js. */
export const openD = prompt => document.dispatchEvent(new CustomEvent('digivated:pilot', { detail: { prompt } }));
