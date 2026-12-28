// Talk: comments, threads and reviews people leave, and whether each one shows.
import { act, ago, api, ask, busy, data, el, empty, head, link, load, plural, refill, say, search, waiting, watch, words } from '../core.js';
import { REPUTATION_AWARDS } from '../../../lib/reputation.mjs';
import { openPerson } from '../person.js';
import { openProduct } from '../product.js';
import { record } from './library.js';

const state = { view: 'comments', find: '' };
const places = { project: 'a product', thread: 'a thread', resource: 'an article' };
const where = { pending: 'Waiting for you', approved: 'Showing', rejected: 'Hidden', removed: 'Removed', published: 'Showing' };
export async function changeReview(item, shown) {
  await api('', { action: 'review-change', id: item.id, shown });
  await load('pulse', 'roster');
  say(shown ? 'The review shows again.' : 'The review is hidden, and its points came off.', { undo: () => busy(null, async () => { await api('', { action: 'review-change', id: item.id, shown: !shown }); await load('pulse', 'roster'); say('Undone.'); }) });
}

export function open(root, { params = {} }) {
  if (params.view) state.view = params.view;
  const store = { comments: null, threads: null };
  let ticket = 0;
  const count = () => [['comments', 'Comments', data.pulse?.commentsWaiting || undefined], ['threads', 'Threads'], ['reviews', 'Reviews', data.pulse?.reviews.length]];
  const tabs = words('What people wrote', count(), state.view, value => { state.view = value; tabs.redraw(count(), value); show(); });
  const field = search('Find words or a name', state.find, value => { state.find = value; draw(); });
  const list = el('div', { class: 'talk' });
  root.append(head('Talk', 'Comments, threads and reviews. Decide what shows.'), el('div', { class: 'tools' }, tabs, el('div', { class: 'tools-ends' }, field)), list);

  async function read(more) {
    const kind = state.view, mine = ++ticket;
    if (kind === 'reviews') return;
    const before = more ? store[kind] : null;
    try {
      const reply = await api(`action=${kind}&offset=${before?.next || 0}`);
      if (mine !== ticket) return;
      store[kind] = { ...reply, items: [...(before?.items || []), ...reply.items] };
    } catch (error) { if (mine !== ticket) return; if (more) say(error.message, { bad: true }); else store[kind] = { failed: error.message, items: [] }; }
    draw();
  }
  function show() { draw(); if (state.view !== 'reviews') read(); }

  const post = (key, title, meta, body, ...acts) => el('article', { class: 'post', data: { key } }, el('p', { class: 'post-top' }, el('b', null, title), el('span', null, meta)), el('p', { class: 'post-body' }, body), el('p', { class: 'acts' }, acts));
  const set = (label, item, status, bad) => act(label, event => busy(event.currentTarget, async () => {
    if (bad && !await ask({ title: `${label} ${item.name}’s comment?`, text: 'It won’t show on the site. This can’t be undone.', yes: label, bad: true })) return;
    await api('', { action: 'moderate-comment', id: item.id, status });
    say(status === 'approved' ? 'The comment shows now.' : 'The comment is hidden.');
    await Promise.all([read(), load('pulse')]);
  }), { bad });
  function comment(item) {
    const sample = item.purpose === 'packet-feedback', offered = item.status === 'pending';
    const product = item.type === 'project' && data.roster?.find(row => row.slug === item.itemId || row.id === item.itemId);
    return post(item.id, item.name, [where[item.status], `on ${product ? product.name : sample ? 'the prompt packet' : places[item.type] || 'the site'}`, ago(item.date)].join(', '), item.body,
      sample && !item.quoteConsent && el('span', null, 'Private. The author didn’t allow a public quote.'),
      offered && (!sample || item.quoteConsent) && set('Approve', item, 'approved'), offered && set('Decline', item, 'rejected', true),
      item.status === 'approved' && item.purpose === 'project-feedback' && set('Hide', item, 'rejected', true),
      product && act('Open product', () => openProduct(product.id)), !product && item.type === 'project' && !sample && act('Open launch', () => record('submission', item.itemId)),
      store.comments.reputation && item.visitReview && item.status === 'approved' && act('Award points', event => busy(event.currentTarget, async () => {
        const answer = await ask({ title: `Award points to ${item.name}`, text: 'For feedback you checked yourself. It counts once.', yes: 'Award', fields: [
          { label: 'What they did', name: 'reason', options: Object.entries(REPUTATION_AWARDS).filter(([key]) => key !== 'meaningful').map(([key, award]) => [key, `${award.label}, ${award.points} points`]) },
          { label: 'How you checked, for your records', name: 'evidence', type: 'area', minlength: 15, maxlength: 500, required: true }, { label: 'The maker said the design suggestion helped', name: 'helpfulDesign', type: 'checkbox' }] });
        if (answer) { const { awarded } = await api('', { action: 'verify-contribution', commentId: item.id, ...answer }); say(`Awarded ${plural(awarded, 'point')}.`); }
      })));
  }
  function thread(item) {
    const change = (label, body, done, bad) => act(label, event => busy(event.currentTarget, async () => {
      if (bad && !await ask({ title: `Hide “${item.title}”?`, text: 'It leaves Threads. You can show it again.', yes: 'Hide', bad: true })) return;
      await api('', { action: 'moderate-thread', id: item.id, ...body }); say(done); await read();
    }), { bad });
    return post(item.id, item.title, [item.status === 'removed' ? 'Hidden' : item.pinned ? 'Showing, pinned to the top' : 'Showing', `by ${item.authorName}`, ago(item.createdAt)].join(', '), item.body,
      item.status !== 'removed' && link('Open', '/threads/' + encodeURIComponent(item.slug)), item.status !== 'removed' && change(item.pinned ? 'Unpin' : 'Pin to the top', { pinned: !item.pinned }, item.pinned ? 'No longer pinned.' : 'Pinned to the top.'),
      item.status === 'removed' ? change('Show again', { status: 'published' }, 'The thread shows again.') : change('Hide', { status: 'removed' }, 'The thread is hidden.', true));
  }
  const review = item => post(item.id, `${item.listing}, ${item.rating} out of 5`, [item.shown ? 'Showing' : 'Hidden', `by ${item.name || item.email || 'someone'}`, ago(item.at)].join(', '), item.body,
    act('Open product', () => openProduct(item.listing_id)), item.user_id && act('Open reviewer', () => openPerson(item.user_id)), act(item.shown ? 'Hide' : 'Show again', event => busy(event.currentTarget, () => changeReview(item, !item.shown)), { bad: item.shown }));

  function draw() {
    tabs.redraw(count(), state.view);
    const reviews = state.view === 'reviews', source = reviews ? data.pulse && { items: data.pulse.reviews } : store[state.view];
    if (!source) { list.replaceChildren(reviews ? waiting('pulse') : el('div', { class: 'loading' }, el('i'), el('i'), el('i'))); return; }
    if (source.failed) { list.replaceChildren(empty('This didn’t load', source.failed), act('Try again', () => read())); return; }
    const found = source.items.filter(item => !state.find || Object.values(item).join(' ').toLowerCase().includes(state.find));
    const order = state.view === 'comments' ? [...found].sort((a, b) => (b.status === 'pending') - (a.status === 'pending')) : found;
    refill(list, order.length ? order.map({ comments: comment, threads: thread, reviews: review }[state.view]) : empty(state.find ? 'No match' : 'Nothing here yet', state.find && source.next ? 'Load more to look further back.' : ''),
      source.next && act('Load more', event => busy(event.currentTarget, () => read(true))));
  }
  show();
  return watch(name => { if (name === 'pulse') state.view === 'reviews' ? draw() : tabs.redraw(count(), state.view); });
}
