import { act, api, ask, busy, date, el, empty, facts, head, link, say, search, words } from '../core.js';

const statuses = {
  pending_badge: 'Awaiting badge', pending_payment: 'Awaiting payment',
  active_badge: 'Badge verified', active_paid: 'Paid',
  suspended_badge: 'Badge suspended', suspended_payment: 'Payment suspended',
  spam: 'Spam', rejected: 'Rejected',
};
const filters = [['all', 'All'], ['pending', 'Pending'], ['active', 'Live'], ['held', 'Hidden or suspended']];
const isLive = row => !row.hidden && row.status.startsWith('active_');
const matches = (row, filter) => filter === 'all'
  || (filter === 'pending' && !row.hidden && row.status.startsWith('pending_'))
  || (filter === 'active' && isLive(row))
  || (filter === 'held' && !isLive(row) && (row.hidden || !row.status.startsWith('pending_')));

export function open(root) {
  let rows = [], filter = 'all', query = '', loaded = false;
  const list = el('div', { class: 'list', 'aria-live': 'polite' });
  const tabs = words('Directory status', filters, filter, value => { filter = value; draw(); });
  const field = search('Find a directory', '', value => { query = value.toLowerCase().trim(); draw(); });
  const refresh = act('Refresh', event => busy(event.currentTarget, load));
  root.append(head('Directories', 'Review submissions to the directory catalog.', refresh),
    el('div', { class: 'tools' }, tabs, field), list);

  function draw() {
    if (!loaded) return;
    tabs.redraw(filters.map(([key, label]) => [key, label, rows.filter(row => matches(row, key)).length]), filter);
    const visible = rows.filter(row => matches(row, filter)
      && [row.name, row.domain, row.email].some(value => String(value || '').toLowerCase().includes(query)));
    list.replaceChildren(...(visible.length ? visible.map(card) : [empty('No matching directories', 'Try another search or filter.')]));
  }
  function card(row) {
    const visibility = act(row.hidden ? 'Restore visibility' : 'Hide from directory', event => busy(event.currentTarget, async () => {
      if (!row.hidden && !await ask({ title: `Hide ${row.name}?`, text: 'This removes the public listing until you restore visibility.', yes: 'Hide listing', bad: true })) return;
      const result = await api('', { action: 'directory-visibility', id: row.id, hidden: !row.hidden });
      row.hidden = result.hidden;
      draw();
      say(row.hidden ? 'Directory hidden.' : 'Visibility restored. Publication follows the listing status.');
    }));
    return el('article', { class: 'panel directory-entry' },
      el('h2', null, row.name),
      facts(row.domain, statuses[row.status] || row.status, row.hidden && 'Hidden by owner', row.createdAt && date(row.createdAt)),
      el('details', null, el('summary', null, 'Submission details'),
        facts(row.email, row.badgeVerifiedAt && 'Badge verified ' + date(row.badgeVerifiedAt),
          row.badgeFailures > 0 && `${row.badgeFailures} badge checks failed`, row.paidAt && 'Paid ' + date(row.paidAt)),
        row.badgeUrl && link('Open badge page', row.badgeUrl)),
      el('div', { class: 'directory-actions' }, link('Visit website', row.url),
        isLive(row) && link('Open public listing', '/directories/owner/' + encodeURIComponent(row.slug)), visibility));
  }
  async function load() {
    list.setAttribute('aria-busy', 'true');
    if (!loaded) list.replaceChildren(el('p', null, 'Loading directory submissions…'));
    try {
      const result = await api('directories');
      rows = result.listings;
      loaded = true;
      draw();
    } catch (error) {
      list.replaceChildren(empty('Directory submissions unavailable', error.message));
    } finally {
      list.removeAttribute('aria-busy');
    }
  }
  void load();
}
