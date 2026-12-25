// "Get in touch": one sheet that starts from a reason, writes the first message and sends it
// through the email or social account the maker put on their profile. Nothing is sent from Digivated.
import { brandFor, brandSvg } from '../lib/social-brands.mjs';
import { iconStrokes } from '../lib/card-icons.mjs';
import { introDraft, reasonById, REASONS, wantsLine } from '../lib/reasons.mjs';
import { accountData, api, busy, el, webUrl } from './v2-common.js';

const line = name => { const node = el('span', { class: 'reach-mark', 'aria-hidden': 'true' }); node.innerHTML = `<svg width="20" height="20" viewBox="0 0 24 24" fill="none">${iconStrokes[name]}</svg>`; return node; };
const mark = brand => { const node = el('span', { class: 'reach-mark', 'aria-hidden': 'true' }); node.innerHTML = brandSvg(brand.id, 19); return node; };
const EMAIL = /^[^\s@<>"'(),;:]+@[^\s@<>"'(),;:]+\.[a-z]{2,}$/i;
const account = href => { const url = new URL(href), parts = url.pathname.split('/').filter(Boolean); return (parts.length ? parts.at(-1).replace(/^@?/, '@') : url.hostname).slice(0, 32); };

/** Every way to write to someone, best first: email, then networks, then their website. */
export function channelsOf(profile) {
  const ways = [], seen = new Set();
  if (EMAIL.test(String(profile.email || '').trim())) ways.push({ kind: 'email', label: 'Email', detail: profile.email.trim() });
  for (const value of [profile.linkedin, profile.social, ...(profile.socialLinks || []), profile.github]) {
    const href = value && webUrl(value), brand = href && brandFor(href);
    if (!brand || seen.has(brand.id)) continue;
    seen.add(brand.id);
    ways.push({ kind: 'network', label: brand.name, detail: account(href), href, brand });
  }
  const site = profile.website && webUrl(profile.website);
  if (site && !brandFor(site)) ways.push({ kind: 'site', label: 'Website', detail: new URL(site).hostname.replace(/^www\./, ''), href: site });
  return ways;
}

async function copy(field) {
  try { await navigator.clipboard.writeText(field.value); return true; }
  catch { field.select(); return document.execCommand('copy'); }
}

let me;
const sender = () => me ??= Promise.all([
  api('/api/creator-profile', { auth: true }).then(data => data.profile?.name || '', () => ''),
  accountData().then(data => data?.listings?.find(item => item.status === 'active')?.name || '', () => ''),
]).then(([name, product]) => ({ name, product }));

/** Opens the sheet for a person: { id, name, logoUrl, openTo, product }, optionally with a reason or their loaded profile. */
export function reachOut(person, { reason, profile = null } = {}) {
  document.querySelector('.reach')?.remove();
  const asked = REASONS.filter(item => person.openTo?.includes(item.id)), others = REASONS.filter(item => !asked.includes(item));
  const option = item => el('option', { value: item.id, selected: item.id === (reason || asked[0]?.id || 'feedback') }, item.about);
  const first = person.name.split(' ')[0];
  const pick = el('select', { 'aria-label': 'What it is about' }, asked.length ? el('optgroup', { label: `What ${first} is looking for` }, asked.map(option)) : null, el('optgroup', { label: asked.length ? 'Something else' : 'Reasons' }, others.map(option)));
  const field = el('textarea', { rows: 9, maxlength: 1200, 'aria-label': 'Your message' });
  const note = el('p', { class: 'reach-note', role: 'status' });
  const ways = el('ul', { class: 'reach-ways', 'aria-label': `Ways to write to ${person.name}` }, el('li', { class: 'reach-wait' }, 'Finding their contact details…'));
  const ask = el('button', { type: 'button', class: 'reach-ask' }, 'Ask D to improve it');
  let from = {}, drafted = '';
  const about = () => ({ name: person.name, headline: person.headline, building: person.building, product: person.product });
  const write = () => { if (field.value === drafted) field.value = drafted = introDraft({ reason: pick.value, person: about(), me: from }); };
  pick.addEventListener('change', write);
  ask.addEventListener('click', () => busy(ask, note, async () => {
    ask.textContent = 'Writing…';
    try {
      const draft = await api('/api/helper', { auth: true, body: { task: 'intro', reason: pick.value, person: about(), me: from, note: field.value === drafted ? '' : field.value } });
      field.value = drafted = draft.message;
      note.textContent = draft.ai ? 'Read it once and make it yours before you send it.' : '';
    } finally { ask.textContent = 'Ask D to improve it'; }
  }));
  const face = el('span', { class: 'people-avatar', 'aria-hidden': 'true' }, person.name.slice(0, 1).toUpperCase());
  if (person.logoUrl && person.logoUrl !== '/community-avatar.svg') face.append(el('img', { src: person.logoUrl, alt: '', onerror: event => event.target.remove() }));
  const close = el('button', { type: 'button', class: 'wall-close', 'aria-label': 'Close', onclick: () => sheet.close() }, '✕');
  const sheet = el('dialog', { class: 'wall-dialog reach', 'aria-labelledby': 'reach-title' },
    el('header', { class: 'reach-head' }, face, el('div', {}, el('h2', { id: 'reach-title' }, 'Write to ' + person.name), asked.length ? el('p', {}, 'Looking for ' + wantsLine(person.openTo)) : null), close),
    el('label', { class: 'ask-line reach-about' }, el('span', {}, 'It’s about'), ' ', el('span', { class: 'ask-pick' }, pick)),
    el('div', { class: 'reach-paper' }, field, el('footer', {}, ask)), note, ways);
  sheet.addEventListener('click', event => { if (event.target === sheet) sheet.close(); });
  sheet.addEventListener('close', () => sheet.remove());
  document.body.append(sheet);
  write();
  sheet.showModal();
  void sender().then(found => { from = found; write(); });

  const show = found => {
    const all = channelsOf(found);
    if (!all.length) { ways.replaceChildren(el('li', { class: 'reach-wait' }, `${first} has not shared a way to write to them yet. Follow them, or leave a review on their product.`)); return; }
    ways.replaceChildren(...all.map(way => {
      const hint = el('small', {}, way.detail);
      const link = el('a', { href: way.href || 'mailto:', ...(way.kind === 'email' ? {} : { target: '_blank', rel: 'noopener noreferrer' }) },
        way.brand ? mark(way.brand) : line(way.kind === 'email' ? 'letter' : 'globe'),
        el('span', {}, el('b', {}, way.kind === 'email' ? 'Send as email' : 'Copy and open ' + way.label), hint));
      link.addEventListener('click', () => {
        if (way.kind === 'email') { link.href = `mailto:${way.detail}?subject=${encodeURIComponent(subject())}&body=${encodeURIComponent(field.value)}`; return; }
        void copy(field).then(done => { hint.textContent = done ? 'Message copied. Paste it there.' : 'Copy your message, then paste it there.'; });
      });
      return el('li', {}, link);
    }));
  };
  const subject = () => { const what = reasonById(pick.value).about; return (person.product ? person.product + ': ' : '') + what[0].toUpperCase() + what.slice(1); };
  if (profile) show(profile);
  else api('/api/creator-profile?id=' + encodeURIComponent(person.id)).then(data => show(data.profile || {}), () => show({}));
}
