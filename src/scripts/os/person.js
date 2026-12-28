// An account's window: who they are, their products, their wallet, and what the owner can do.
import { accountName, act, api, ask, busy, data, date, ago, el, empty, face, facts, figure, link, load, num, plural, say, watch, words } from './core.js';
import { log, openProduct, productMark, standing } from './product.js';
import { openWindow } from './windows.js';

const reasons = { owner_gift: 'From you', owner_return: 'Taken back by you', wallet_topup: 'Bought points', snipe: 'Boosted a product', wallet_dispute: 'Payment dispute' };
const reason = item => (reasons[item.reason] || String(item.reason || 'Change').replace(/[_-]+/g, ' ').replace(/^./, letter => letter.toUpperCase())) + (item.listing ? `, ${item.listing}` : '');
export const block = async person => {
  const yes = person.blocked || await ask({ title: `Block ${accountName(person)}?`, text: 'They can’t sign in again until you unblock them. Their products stay where they are.', yes: 'Block sign-in', bad: true });
  if (!yes) return false;
  const back = person.blocked ? 'block' : 'unblock';
  await api('', { action: 'account-status', id: person.id, operation: person.blocked ? 'unblock' : 'block' });
  await load('people');
  say(`${accountName(person)} ${person.blocked ? 'can sign in again' : 'can’t sign in any more'}.`, { undo: () => busy(null, async () => { await api('', { action: 'account-status', id: person.id, operation: back }); await load('people'); say('Undone.'); }) });
  return true;
};
/** Gives points to a wallet, or takes back unspent ones. */
export async function changeWallet(person, take = false) {
  const answer = await ask({
    title: take ? 'Take back points' : `Give points to ${accountName(person)}`,
    text: take ? `You gave ${plural(person.gift_left, 'point')} that ${person.gift_left === 1 ? 'isn’t' : 'aren’t'} spent yet. Points they bought are never touched.` : 'They land in the wallet and can be used on any of their products. 10 points are worth $1.',
    yes: take ? 'Take back' : 'Give points', fields: [
      { label: 'Points', name: 'points', type: 'number', inputmode: 'numeric', min: 1, max: take ? person.gift_left : 5000, step: 1, value: take ? person.gift_left : 10, required: true, autofocus: true },
      { label: 'Note for your records', name: 'note', maxlength: 300 }],
  });
  if (!answer) return false;
  const points = Number(answer.points) * (take ? -1 : 1);
  await api('', { action: 'wallet-change', id: person.id, points, note: answer.note, requestId: crypto.randomUUID() });
  await load('people');
  say(take ? `Took back ${plural(-points, 'point')}.` : `Gave ${plural(points, 'point')} to ${accountName(person)}.`, {
    undo: () => busy(null, async () => { await api('', { action: 'wallet-change', id: person.id, points: -points, note: 'Undone', requestId: crypto.randomUUID() }); await load('people'); say('Undone.'); }),
  });
  return true;
}

export function openPerson(id) {
  const find = () => data.people?.find(person => person.id === id);
  const known = find() || data.roster?.find(row => row.user_id === id);
  openWindow({
    key: 'person-' + id, title: known ? known.profile?.name || known.name && find()?.name || known.maker || known.email || 'Account' : 'Account', logo: '', width: 500,
    render(body, win) {
      let person = null, failed = '', view = 'about';
      const options = [['about', 'Overview'], ['wallet', 'Wallet'], ['past', 'History']];
      const place = el('div', { class: 'win-view' });
      const tabs = words('Account', options, view, value => { view = value; tabs.redraw(options, view); draw(); });
      body.append(tabs, place);
      const read = async () => {
        failed = '';
        try { person = await api('action=person&id=' + id); win.name(accountName(person), ''); } catch (error) { failed = error.message; }
        draw();
      };
      const then = run => event => busy(event.currentTarget, async () => { if (await run()) await read(); });
      const control = (title, text, label, run, bad) => el('div', null, el('span', null, el('b', null, title), el('small', null, text)), el('button', { type: 'button', class: bad ? 'soft is-bad' : 'soft', onclick: then(run) }, label));

      function draw() {
        if (!person) { place.replaceChildren(...(failed ? [empty('This didn’t load', failed), act('Try again', read)] : [el('div', { class: 'loading' }, el('i'), el('i'))])); return; }
        const products = (data.roster || []).filter(row => row.user_id === id);
        if (view === 'past') { place.replaceChildren(person.log.length ? log(person.log) : empty('Nothing changed yet', 'Every change you make to this account is kept here.')); return; }
        if (view === 'wallet') {
          place.replaceChildren(el('div', { class: 'figures' }, figure('In the wallet', num(person.wallet)), figure('From you, unspent', num(person.gift_left))),
            el('p', { class: 'acts' }, el('button', { type: 'button', class: 'loud', onclick: then(() => changeWallet(person)) }, 'Give points'), person.gift_left > 0 && act('Take back', then(() => changeWallet(person, true)))),
            person.wallet_log.length ? el('div', { class: 'ledger' }, person.wallet_log.map(item => el('div', null, el('span', null, el('b', null, reason(item)), el('small', null, date(item.at))), el('b', { class: 'num' }, (item.points > 0 ? '+' : '−') + num(Math.abs(item.points)))))) : empty('No wallet activity', 'Points they buy, spend or get from you show up here.'));
          return;
        }
        place.replaceChildren(...[
          el('p', { class: 'lead' }, person.profile?.bio || (products.length ? `Maker of ${products.slice(0, 2).map(row => row.name).join(' and ')}${products.length > 2 ? ' and more' : ''}.` : 'No products yet.')),
          facts(person.verified ? 'Email confirmed' : el('b', null, 'Email not confirmed'), person.blocked && el('b', { class: 'is-bad' }, 'Blocked'), person.founder && 'Founding maker', person.providers.length > 0 && 'Signs in with ' + person.providers.join(', ')),
          el('p', { class: 'acts' }, person.email && link(person.email, 'mailto:' + person.email), person.profile?.handle && link('Public profile', '/@' + person.profile.handle), person.profile?.website && link('Website', person.profile.website)),
          el('div', { class: 'figures' }, figure('Wallet', num(person.wallet)), figure('Products', num(products.length)), figure('Upvotes', num(person.upvotes)), figure('Reviews', num(person.reviews))),
          products.length > 0 && el('h3', null, 'Products'),
          products.length > 0 && el('div', { class: 'mini' }, products.map(row => el('button', { type: 'button', data: { key: row.id }, onclick: () => openProduct(row.id) }, productMark(row, 36), el('span', null, el('b', null, row.name), el('small', null, standing(row))), el('span', { class: 'num' }, num(row.total_points))))),
          el('h3', null, 'What you can do'),
          el('div', { class: 'can' },
            control('Give points', 'Put points in their wallet, with a note for your records.', 'Give', () => changeWallet(person)),
            control(person.founder ? 'Remove the founding maker mark' : 'Make a founding maker', person.founder ? 'The label comes off their products.' : 'Their products show the Founding Maker label.', person.founder ? 'Remove' : 'Turn on', async () => {
              await api('', { action: 'founder-change', id, founder: !person.founder }); await load('people'); say(person.founder ? 'No longer a founding maker.' : 'Now a founding maker.'); return true;
            }),
            control(person.blocked ? 'Unblock sign-in' : 'Block sign-in', person.blocked ? 'Let them sign in again.' : 'They can’t sign in until you unblock them.', person.blocked ? 'Unblock' : 'Block', () => block(person), !person.blocked)),
          facts(`Joined ${date(person.joined)}`, person.last_seen ? `Last here ${ago(person.last_seen).toLowerCase()}` : 'Never signed in'),
        ].filter(Boolean));
      }
      draw();
      read();
      return watch(name => { if (name === 'roster' && view === 'about' && person) draw(); });
    },
  });
}
export const personMark = (person, size = 40) => face(accountName(person), '', size);
