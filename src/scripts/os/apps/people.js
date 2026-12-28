// People: every account, what it has on the site, its wallet and whether it can sign in.
import { accountName, act, ago, busy, data, date, el, empty, head, icon, menu, num, plural, refill, search, waiting, watch, words } from '../core.js';
import { block, changeWallet, openPerson, personMark } from '../person.js';

const state = { view: 'all', find: '', sort: 'joined', shown: 60 };
const sorts = {
  joined: ['Newest', (a, b) => Date.parse(b.joined) - Date.parse(a.joined)], seen: ['Last here', (a, b) => (Date.parse(b.last_seen) || 0) - (Date.parse(a.last_seen) || 0)],
  products: ['Most products', (a, b) => b.products - a.products], points: ['Most points', (a, b) => b.points - a.points], wallet: ['Fullest wallet', (a, b) => b.wallet - a.wallet], name: ['Name', (a, b) => accountName(a).localeCompare(accountName(b))],
};
const tests = { all: () => true, makers: person => person.products > 0, week: person => Date.parse(person.joined) > Date.now() - 7 * 86400e3, founders: person => person.founder, unconfirmed: person => !person.verified, blocked: person => person.blocked };
const labels = { all: 'Everyone', makers: 'Makers', week: 'New this week', founders: 'Founding makers', unconfirmed: 'Not confirmed', blocked: 'Blocked' };

export function open(root, { params = {} }) {
  if (params.view) Object.assign(state, { find: '', shown: 60 }, params);
  const views = people => Object.entries(labels).map(([value, label]) => [value, label, people?.filter(tests[value]).length]);
  const tabs = words('Which people', views(), state.view, value => { state.view = value; state.shown = 60; draw(); });
  const field = search('Find a person', state.find, value => { state.find = value; state.shown = 60; draw(); });
  const sort = el('select', { 'aria-label': 'Order', value: state.sort, onchange: event => { state.sort = event.target.value; draw(); } }, Object.entries(sorts).map(([value, [label]]) => el('option', { value }, label)));
  const list = el('div', { class: 'list' });
  root.append(head('People', 'Everyone with an account, and what they have on the site.'), el('div', { class: 'tools' }, tabs, el('div', { class: 'tools-ends' }, field, sort)), list);

  function draw() {
    const wait = waiting('people', 'roster');
    if (wait) { list.replaceChildren(wait); return; }
    const owned = Object.groupBy(data.roster, row => row.user_id);
    const people = data.people.map(person => ({ ...person, products: owned[person.id]?.length || 0, points: (owned[person.id] || []).reduce((sum, row) => sum + row.total_points, 0) }));
    tabs.redraw(views(people), state.view);
    const parts = state.find.split(/\s+/).filter(Boolean);
    const rows = people.filter(tests[state.view]).filter(person => { const text = [accountName(person), person.name, person.email, person.profile?.handle, person.id].join(' ').toLowerCase(); return parts.every(part => text.includes(part)); }).sort(sorts[state.sort][1]);
    refill(list, rows.length ? rows.slice(0, state.shown).map(person => el('article', { class: 'row', data: { key: person.id } },
      el('button', { type: 'button', class: 'row-main', data: { do: 'open' }, onclick: () => openPerson(person.id) }, personMark(person, 42), el('span', null, el('b', null, accountName(person)), el('small', null, person.email),
        (person.blocked || !person.verified) && el('small', { class: person.blocked ? 'is-bad' : 'is-warn' }, person.blocked ? 'Blocked' : 'Email not confirmed'))),
      el('div', { class: 'row-facts' }, el('span', null, `Joined ${date(person.joined)}`), el('span', null, person.last_seen ? `Here ${ago(person.last_seen).toLowerCase()}` : 'Never signed in')),
      el('div', { class: 'row-num' }, el('b', null, num(person.products)), el('small', null, person.products === 1 ? 'product' : 'products')),
      el('div', { class: 'row-num is-wide' }, el('b', null, num(person.wallet)), el('small', null, 'in wallet')),
      el('div', { class: 'row-ends' }, act('Give points', event => busy(event.currentTarget, () => changeWallet(person)), { data: { do: 'give' }, 'aria-label': `Give points to ${accountName(person)}` }),
        el('button', { type: 'button', class: 'plain', data: { do: 'more' }, 'aria-haspopup': 'menu', 'aria-label': `More for ${accountName(person)}`, onclick: event => menu(event.currentTarget, [
          { label: 'Open', run: () => openPerson(person.id) }, person.email && { label: 'Write an email', run: () => { location.href = 'mailto:' + person.email; } },
          person.profile?.handle && { label: 'See their profile', run: () => window.open('/@' + person.profile.handle, '_blank', 'noopener') }, { label: person.blocked ? 'Unblock sign-in' : 'Block sign-in', bad: !person.blocked, run: () => busy(null, () => block(person)) }]) }, icon('dots', 20))))) : empty('Nobody here', state.find ? 'Try another name or email.' : ''),
    rows.length > state.shown && act(`Show ${num(Math.min(60, rows.length - state.shown))} more`, () => { state.shown += 60; draw(); }), rows.length > 0 && el('p', { class: 'quiet' }, plural(rows.length, 'person', 'people')));
  }
  draw();
  return watch(draw);
}
