// The people in Community: their picture, their product, and how to start talking to them.
// Reads the public profile list and The Floor. Nobody is shown as a bare name: a maker without a profile
// is introduced by the product they made, and a member with neither only turns up in a search.
import { reasonById, wantsLine } from '../lib/reasons.mjs';
import { followButton } from './follow-controls.js';
import { reachOut } from './reach-out.js';
import { el } from './v2-common.js';

const TONES = ['#526c89', '#a06936', '#397373', '#715a92', '#2f765c', '#b0562f', '#386981', '#666489'];
const NEUTRAL = ['Community member', 'Part of the Digivated community.'];
const products = new Map(); // maker address or @handle -> their best-ranked product
const byId = new Map();

const picture = url => /^(?:\/(?!\/)|https:\/\/)/.test(url || '') && url !== '/community-avatar.svg' ? url : '';
export const idHref = person => '/creator?id=' + encodeURIComponent(person.id);
export const hrefOf = person => /^\/creator\/[a-z0-9][a-z0-9-]*$/.test(person.path || '') ? person.path : idHref(person);
export const productOf = person => products.get(idHref(person)) || (person.handle && products.get('/@' + person.handle.toLowerCase())) || null;
export const aboutOf = person => [person.headline, person.bio].find(text => text && !NEUTRAL.includes(text)) || '';
export const productHref = product => '/p/' + encodeURIComponent(product.slug);
export const isBare = person => !aboutOf(person) && !productOf(person);
/** Someone who only has a handle and a product is better known by the product. */
export const nameOf = person => !aboutOf(person) && productOf(person) && person.name === person.handle ? productOf(person).name : person.name;

export function addPeople(list) {
  for (const person of list) if (person?.id && person.name && !byId.has(person.id)) byId.set(person.id, person);
}
export function addProducts(list) {
  for (const item of list) {
    const address = String(item?.maker?.url || ''), key = address.startsWith('/@') ? address.toLowerCase() : address;
    if (key && item.slug && item.name && Number.isInteger(item.rank) && !(products.get(key)?.rank < item.rank)) products.set(key, item);
  }
}
export const people = () => [...byId.values()];
export function makerOf(product) {
  const address = String(product.maker?.url || ''), id = /^\/creator\?id=([0-9a-f-]{36})$/i.exec(address)?.[1];
  const handle = address.startsWith('/@') ? address.slice(2).toLowerCase() : '';
  return (id && byId.get(id)) || (handle && people().find(person => person.handle?.toLowerCase() === handle)) || null;
}

export function logo(product, size = 48) {
  const url = picture(product.logo_url), box = el('span', { class: 'hub-logo', 'aria-hidden': 'true', style: `--size:${size}px` }, String(product.name).trim().slice(0, 1).toUpperCase());
  if (url) box.append(el('img', { src: url, alt: '', loading: 'lazy', decoding: 'async', width: size, height: size, onerror: event => event.target.remove() }));
  return box;
}
/** Their photo, or the logo of what they made, in the shape of the D. */
export function face(person, className = '') {
  const product = productOf(person), url = picture(person.logoUrl) || picture(product?.logo_url);
  const tone = TONES[[...String(person.id)].reduce((sum, ch) => (sum * 31 + ch.charCodeAt(0)) >>> 0, 7) % TONES.length];
  const box = el('span', { class: `people-avatar ${className}`.trim(), 'aria-hidden': 'true', style: '--tone:' + tone }, nameOf(person).trim().slice(0, 1).toUpperCase());
  if (url) box.append(el('img', { src: url, alt: '', loading: 'lazy', decoding: 'async', onerror: event => event.target.remove() }));
  return box;
}
export const follow = (person, size = 'lg') => followButton(idHref(person), person.name, { size });
export const wants = person => wantsLine(person.openTo);
export function writeButton(person, { reason, label = 'Get in touch', className = 'wall-btn' } = {}) {
  if (!person.reach?.length) return null;
  return el('button', { type: 'button', class: className, 'aria-label': `${label}: ${person.name}`, onclick: () => reachOut({ ...person, product: productOf(person)?.name || '' }, { reason: reasonById(reason)?.id }) }, label);
}

/** "Maker of Slowth" right above Slowth says nothing new. */
const adds = (about, product) => !product || about.toLowerCase().replace(/[^a-z0-9]/g, '') !== ('makerof' + product.name.toLowerCase().replace(/[^a-z0-9]/g, ''));

/** A maker as a calling card: who, what they made, what they want, and the one next step. */
export function makerCard(person, { reason } = {}) {
  const product = productOf(person), about = aboutOf(person), name = nameOf(person), looking = wants(person);
  const line = name !== person.name ? 'by ' + person.name : adds(about, product) && about || (person.role === 'browser' ? 'Early adopter' : '');
  const same = product && name === product.name;
  return el('li', { class: 'mk-card' },
    el('a', { class: 'mk-who', href: hrefOf(person) }, face(person), el('span', {}, el('strong', { title: person.name }, name), line ? el('span', { class: 'mk-about' }, line) : null)),
    product ? el('a', { class: 'mk-made', href: productHref(product) }, same ? null : logo(product, 34),
      el('span', {}, same ? null : el('b', {}, product.name), el('span', {}, product.tagline || '')), el('em', { title: 'Rank on The Floor' }, '#' + product.rank)) : el('span', { class: 'mk-made is-none' }),
    el('div', { class: 'mk-end' }, looking ? el('p', { class: 'mk-wants' }, 'Looking for ', el('b', {}, looking)) : null,
      el('div', { class: 'mk-do' }, writeButton(person, { reason }), follow(person))));
}
