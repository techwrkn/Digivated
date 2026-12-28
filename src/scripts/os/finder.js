// One box for everything: open an app, find a product or a person, or say what to do ("pause orbit").
import { $, accountName, busy, data, el, icon, load, say } from './core.js';
import { APP_LIST } from './apps.js';
import { campaignLink } from './apps/numbers.js';
import { placeSponsor } from './apps/money.js';
import { record } from './apps/library.js';
import { choose as chooseTheme } from '../theme-switch.js';
import { commands, runCommand, searchText } from './listings.js';
import { block, changeWallet, openPerson, personMark } from './person.js';
import { openProduct, productMark, standing } from './product.js';

// What people type for each command. The first word of the search decides.
const verbs = { launch: 'launch', start: 'launch', move: 'schedule', schedule: 'schedule', extend: 'extend', gift: 'gift', permanent: 'gift', pause: 'pause', stop: 'pause', restore: 'restore', bring: 'restore', revive: 'revive', remove: 'remove', delete: 'remove' };
const short = { launch: 'Launch', schedule: 'Move', extend: 'Add 30 days to', gift: 'Make permanent:', pause: 'Pause', restore: 'Bring back', revive: 'Put live again:', remove: 'Remove' };
const matches = (text, parts) => parts.every(part => text.includes(part));
const rank = (name, find) => name.toLowerCase() === find ? 0 : name.toLowerCase().startsWith(find) ? 1 : name.toLowerCase().includes(find) ? 2 : 3;

export function finder({ go, refresh, leave }) {
  const box = $('#finder'), field = $('#finder-field'), list = $('#finder-list');
  let rows = [], at = 0;
  const things = [
    ['Place a sponsor', 'wallet', () => { go('money'); if (data.pulse) busy(null, () => placeSponsor()); }], ['Write an article', 'pen', () => record('resource', null)], ['Make a tracked link', 'link', () => busy(null, campaignLink)],
    ['See the change log', 'clock', () => go('settings', { view: 'log' })], ['Refresh everything', 'clock', refresh], ['Use the dark theme', 'moon', () => chooseTheme('dark')], ['Use the light theme', 'sun', () => chooseTheme('light')], ['Open the site', 'external', () => window.open('/', '_blank', 'noopener')], ['Sign out', 'logout', leave],
  ];

  function results(text) {
    const find = text.trim().toLowerCase(), parts = find.split(/\s+/).filter(Boolean), found = [];
    const add = (group, mark, title, note, run) => found.push({ group, mark, title, note, run });
    const apps = () => APP_LIST.filter(([, label]) => matches(label.toLowerCase(), parts)).forEach(([key, label]) => add('Go to', icon(key, 22), label, '', () => go(key)));
    if (!parts.length) { apps(); things.slice(0, 4).forEach(([title, mark, run]) => add('Do', icon(mark, 20), title, '', run)); return found; }
    const command = verbs[parts[0]], rest = parts.slice(1).filter(part => !['now', 'back', 'to'].includes(part)), name = rest.join(' ');
    const roster = data.roster || [], people = data.people || [];
    const near = (items, title, key) => items.sort((a, b) => rank(title(a), key) - rank(title(b), key));
    if (command && rest.length) near(roster.filter(row => commands[command].fits(row) && matches(searchText(row), rest)), row => row.name, name).slice(0, 5).forEach(row => add('Do', productMark(row, 32), `${short[command]} ${row.name}`, standing(row), () => runCommand(command, [row])));
    const who = person => [accountName(person), person.name, person.email, person.profile?.handle].join(' ').toLowerCase();
    if (['give', 'points', 'block', 'unblock'].includes(parts[0]) && rest.length) {
      const words = rest.filter(part => part !== 'points' && part !== 'to');
      if (words.length) near(people.filter(person => matches(who(person), words) && (parts[0] !== 'block' || !person.blocked) && (parts[0] !== 'unblock' || person.blocked)), accountName, words.join(' ')).slice(0, 5).forEach(person => add('Do', personMark(person, 32), parts[0].includes('block') ? `${person.blocked ? 'Unblock' : 'Block'} ${accountName(person)}` : `Give points to ${accountName(person)}`, person.email, () => busy(null, () => parts[0].includes('block') ? block(person) : changeWallet(person))));
    }
    apps();
    near(roster.filter(row => matches(searchText(row), parts)), row => row.name, find).slice(0, 7).forEach(row => add('Products', productMark(row, 32), row.name, standing(row), () => openProduct(row.id)));
    near(people.filter(person => matches(who(person), parts)), accountName, find).slice(0, 5).forEach(person => add('People', personMark(person, 32), accountName(person), person.email, () => openPerson(person.id)));
    things.filter(([title]) => matches(title.toLowerCase(), parts)).forEach(([title, mark, run]) => add('Do', icon(mark, 20), title, '', run));
    return found;
  }
  function mark(index) {
    at = Math.max(0, Math.min(rows.length - 1, index));
    list.querySelectorAll('[role=option]').forEach((node, place) => { node.setAttribute('aria-selected', String(place === at)); if (place === at) node.scrollIntoView({ block: 'nearest' }); });
    rows.length ? field.setAttribute('aria-activedescendant', 'found-' + at) : field.removeAttribute('aria-activedescendant');
  }
  function draw() {
    rows = results(field.value);
    const order = [...new Set(rows.map(row => row.group))];
    rows = order.flatMap(group => rows.filter(row => row.group === group));
    let last = '';
    list.replaceChildren(...rows.flatMap((row, index) => {
      const node = el('div', { role: 'option', id: 'found-' + index, class: 'found', onclick: () => pick(index), onpointermove: () => { if (at !== index) mark(index); } }, el('span', { class: 'found-mark' }, row.mark), el('span', null, el('b', null, row.title), row.note && el('small', null, row.note)));
      const heading = row.group !== last && el('p', { class: 'found-group', role: 'presentation' }, row.group);
      last = row.group;
      return heading ? [heading, node] : [node];
    }));
    if (!rows.length) list.append(el('p', { class: 'found-none' }, data.roster && data.people ? 'Nothing matches. Try a name, an email, or something like “pause” and a product.' : 'Still loading products and people.'));
    mark(0);
  }
  function pick(index) { const row = rows[index]; if (!row) return; box.close(); row.run(); }
  field.addEventListener('input', draw);
  field.addEventListener('keydown', event => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') { event.preventDefault(); mark((at + (event.key === 'ArrowDown' ? 1 : -1) + rows.length) % Math.max(1, rows.length)); }
    else if (event.key === 'Enter') { event.preventDefault(); pick(at); }
  });
  box.addEventListener('click', event => { if (event.target === box) box.close(); });
  return () => {
    if ($('dialog[open]')) return;
    field.value = '';
    draw();
    box.showModal();
    field.focus();
    if (!data.people) load('people').then(() => { if (box.open) draw(); }).catch(error => say(error.message, { bad: true }));
  };
}
