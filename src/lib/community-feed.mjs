// The rules behind the Community feed. No network, and nothing is made up: every item is a real thread,
// a real launch, or something a maker says on their own profile that they are looking for.
import { THREAD_BODY_MAX, THREAD_TITLE_MAX, THREAD_TITLE_MIN } from '../data/forums.mjs';

const HOUR = 3_600_000;
const flat = text => String(text ?? '').replace(/\s+/g, ' ').trim();

/** People write one post. Threads are stored as a title and details, so the first line becomes the title. */
export function splitPost(text) {
  const whole = String(text ?? '').replace(/\r\n?/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  if (flat(whole).length < THREAD_TITLE_MIN) return { problem: 'Say a little more so people can answer.' };
  if (whole.length > THREAD_BODY_MAX) return { problem: `Keep it under ${THREAD_BODY_MAX} characters.` };
  const [first, ...others] = whole.split('\n');
  const rest = others.join('\n').trim();
  if (flat(first).length >= THREAD_TITLE_MIN && flat(first).length <= THREAD_TITLE_MAX && (!rest || rest.length >= 10)) return { title: flat(first), body: rest };
  const line = flat(whole);
  if (line.length <= THREAD_TITLE_MAX) return { title: line, body: '' };
  const cut = line.slice(0, THREAD_TITLE_MAX - 1), space = cut.lastIndexOf(' ');
  return { title: (space > 40 ? cut.slice(0, space) : cut).replace(/[\s,;:.]+$/, '') + '…', body: whole };
}

/** A title cut from the start of its own post would say the same words twice. */
export const titleRepeats = (title, body) => String(title).endsWith('…') && flat(body).startsWith(String(title).slice(0, -1));

/** Conversations stay near the top for longer than launches, and longer still while people answer. */
export const feedTime = item => Date.parse(item.at) + (item.kind === 'thread' ? 7 * 24 * HOUR + Math.min(24, item.thread.comments * 2 + item.thread.votes) * 6 * HOUR : 0);

/** Threads and launches in one order, with someone to meet after every few items. */
export function mixFeed({ threads = [], launches = [], asks = [], every = 5, first = 2 } = {}) {
  const items = [
    ...threads.map(thread => ({ kind: 'thread', id: 't-' + thread.id, at: thread.createdAt, thread })),
    ...launches.map(product => ({ kind: 'launch', id: 'l-' + product.id, at: product.created_at, product })),
  ].filter(item => Number.isFinite(Date.parse(item.at)))
    .sort((a, b) => Number(Boolean(b.thread?.pinned)) - Number(Boolean(a.thread?.pinned)) || feedTime(b) - feedTime(a));
  const waiting = [...asks], mixed = [];
  gather(items).forEach((item, index) => {
    if (index >= first && (index - first) % every === 0 && waiting.length) { const person = waiting.shift(); mixed.push({ kind: 'ask', id: 'a-' + person.id, person }); }
    mixed.push(item);
  });
  return mixed;
}

/** A busy day shows its two strongest launches and keeps the rest together, so twelve launches never read as twelve posts. */
function gather(items) {
  const days = new Map(), day = item => item.at.slice(0, 10);
  for (const item of items) if (item.kind === 'launch') days.set(day(item), [...(days.get(day(item)) || []), item]);
  const shelved = new Map();
  for (const [date, launches] of days) {
    if (launches.length < 5) continue;
    const ranked = [...launches].sort((a, b) => (b.product.total_points || 0) - (a.product.total_points || 0));
    shelved.set(date, ranked.slice(2));
  }
  const left = new Map([...days].map(([date, launches]) => [date, launches.length]));
  return items.flatMap(item => {
    const rest = item.kind === 'launch' && shelved.get(day(item));
    if (!rest) return [item];
    left.set(day(item), left.get(day(item)) - 1);
    const shelf = left.get(day(item)) ? [] : [{ kind: 'shelf', id: 's-' + day(item), at: item.at, products: rest.map(entry => entry.product) }];
    return rest.includes(item) ? shelf : [item, ...shelf];
  });
}

/** The same order for everyone all day, and a new one tomorrow. */
export function dayOrder(items, now = Date.now()) {
  const day = Math.floor(now / 86_400_000);
  const seed = id => [...String(id) + day].reduce((sum, ch) => Math.imul(sum ^ ch.charCodeAt(0), 16777619) >>> 0, 2166136261);
  return [...items].sort((a, b) => seed(a.id) - seed(b.id));
}
