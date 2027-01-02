// Money: what came in, what is still open, and the ten sponsor slots.
import { act, ago, api, ask, busy, data, date, day, daysUntil, el, empty, face, figure, head, icon, link, load, menu, moment, money, num, panel, plural, refill, say, waiting, watch, words } from '../core.js';
import { columns } from '../charts.js';
import { openPerson } from '../person.js';
import { openProduct } from '../product.js';

export const kinds = { instant_launch: 'Instant Launch', boost: 'Boost', wallet_topup: 'Wallet points', streak_freeze: 'Streak freeze', always_on_today: 'Always on Today', sponsor_slot: 'Sponsor slot', other: 'Payment' };
const lists = [['paid', 'Payments'], ['open', 'Left unfinished'], ['subs', 'Subscriptions'], ['disputes', 'Disputes and refunds']];
let view = 'paid';

const sponsorFields = (slot = {}) => [
  { label: 'Name', name: 'name', maxlength: 70, required: true, value: slot.name || '', autofocus: true }, { label: 'Tagline', name: 'tagline', maxlength: 130, required: true, value: slot.tagline || '' },
  { label: 'Website', name: 'url', type: 'url', maxlength: 1024, required: true, value: slot.url || '', placeholder: 'https://' }, { label: 'Logo address', name: 'logo', type: 'url', maxlength: 1024, value: slot.logo || '', placeholder: 'https://' },
];
async function sponsor(command, body, text) { await api('', { action: 'sponsor-change', command, ...body }); await load('pulse'); say(text); }
export async function placeSponsor(slot) {
  const taken = new Set(data.pulse.sponsors.filter(item => item.active).map(item => item.slot));
  const free = Array.from({ length: 10 }, (_, index) => index + 1).filter(value => !taken.has(value));
  if (!free.length) { say('All ten slots are taken.', { bad: true }); return; }
  const answer = await ask({ title: 'Place a sponsor', text: 'It goes up straight away and comes down on its own. No payment is taken.', yes: 'Place it', fields: [...sponsorFields(),
    { label: 'Slot', name: 'slot', value: String(slot || free[0]), options: free.map(value => [String(value), 'Slot ' + value]) }, { label: 'Weeks', name: 'weeks', type: 'number', min: 1, max: 52, step: 1, value: 1, required: true }, { label: 'Dofollow link', name: 'dofollow', type: 'checkbox' }] });
  if (answer) await sponsor('place', { ...answer, slot: Number(answer.slot), weeks: Number(answer.weeks) }, `${answer.name} is in slot ${answer.slot}.`);
}

/** Whether these figures agree with Stripe, in one sentence. A check runs every hour. */
export function checked({ at, stripe, recorded, missing, failed } = {}) {
  if (!at) return failed ? 'Stripe couldn’t be checked yet.' : 'The first check with Stripe runs within the hour.';
  if (missing) return `${plural(missing, 'payment')} worth ${money(stripe - recorded)} in Stripe couldn’t be recorded here.`;
  const when = ago(at).replace(/^Just/, 'just');
  return failed || Date.now() - Date.parse(at) > 3 * 3600e3 ? `Last matched Stripe ${when}. The checks since then didn’t finish.` : `Matches Stripe, checked ${when}.`;
}

export function open(root) {
  const stage = el('div', { class: 'stage' }), top = el('div', { class: 'figures is-big' }), proof = el('p', { class: 'acts quiet proof' }), chart = el('div'), slots = el('div', { class: 'slots' }), list = el('div', { class: 'ledger' });
  const tabs = words('Which payments', lists, view, value => { view = value; draw(); });
  const parts = [top, proof, panel(null, chart), panel('Sponsor slots', slots), el('section', { class: 'panel' }, tabs, list)];
  root.append(head('Money', 'What came in, what is still open, and who sponsors the board.', el('button', { type: 'button', class: 'loud', onclick: event => busy(event.currentTarget, () => data.pulse ? placeSponsor() : null) }, 'Place a sponsor'),
    link('Open Stripe', 'https://dashboard.stripe.com/payments')), stage);

  function slot(number) {
    const now = data.pulse.sponsors.find(item => item.active && item.slot === number);
    if (!now) return el('button', { type: 'button', class: 'slot is-open', data: { key: 'slot-' + number }, onclick: event => busy(event.currentTarget, () => placeSponsor(number)) }, el('b', null, String(number)), el('span', null, 'Open'), el('small', null, 'Place a sponsor'));
    const left = daysUntil(now.ends_at);
    return el('article', { class: 'slot', data: { key: 'slot-' + number } }, face(now.name, now.logo, 40), el('span', null, el('b', null, now.name), el('small', null, now.tagline), el('small', null, now.paid ? `Slot ${number}, paid until ${date(now.ends_at)}` : `Slot ${number}, ends ${left <= 1 ? 'within a day' : `in ${left} days`}`)),
      el('button', { type: 'button', class: 'plain', 'aria-haspopup': 'menu', 'aria-label': `More for ${now.name}`, onclick: event => { const button = event.currentTarget; menu(button, [
        { label: 'Visit their site', run: () => window.open(now.url, '_blank', 'noopener') },
        { label: 'Edit', run: async () => { const answer = await ask({ title: `Edit ${now.name}`, yes: 'Save', fields: sponsorFields(now) }); if (answer) busy(button, () => sponsor('edit', { id: now.id, ...answer }, `${answer.name} is saved.`)); } },
        !now.paid && { label: 'Add weeks', run: async () => { const answer = await ask({ title: `Add weeks for ${now.name}`, yes: 'Add', fields: [{ label: 'Weeks', name: 'weeks', type: 'number', min: 1, max: 52, step: 1, value: 1, required: true }] }); if (answer) busy(button, () => sponsor('extend', { id: now.id, weeks: Number(answer.weeks) }, `${now.name} stays ${plural(Number(answer.weeks), 'more week', 'more weeks')}.`)); } },
        now.paid ? { label: 'Change in Stripe', run: () => window.open('https://dashboard.stripe.com/subscriptions', '_blank', 'noopener') } : { label: 'Take down', bad: true, run: async () => { if (await ask({ title: `Take down ${now.name}?`, text: 'The slot opens up straight away.', yes: 'Take down', bad: true })) busy(button, () => sponsor('stop', { id: now.id }, `Slot ${number} is open.`)); } },
      ]); } }, icon('dots', 20)));
  }

  function rows() {
    const { payments, checkouts, subscriptions, disputes } = data.pulse;
    const line = (item, title, text, amount, key) => el('div', { data: { key } }, el('button', { type: 'button', onclick: () => item.listing_id ? openProduct(item.listing_id) : item.user_id && openPerson(item.user_id) }, el('b', null, title), el('small', null, text)), el('b', { class: 'num' }, amount));
    if (view === 'paid') return payments.map(item => line(item, kinds[item.kind] + (item.listing ? ` for ${item.listing}` : ''), [item.email, moment(item.at), item.held && 'held for a dispute'].filter(Boolean).join(', '), money(item.cents), item.id));
    if (view === 'open') return checkouts.map(item => line(item, kinds[item.kind] + (item.listing ? ` for ${item.listing}` : ''), [item.email, moment(item.at), Date.parse(item.expires_at) > Date.now() ? 'still open' : 'expired'].filter(Boolean).join(', '), money(item.cents), item.id));
    if (view === 'subs') return subscriptions.map((item, index) => line(item, `Always on Today for ${item.listing}`, item.until ? `Paid until ${date(item.until)}` : `Since ${date(item.at)}`, item.status.replace(/^./, letter => letter.toUpperCase()), 'sub' + index));
    return disputes.map((item, index) => line(item, item.refund ? 'Refund' : { open: 'Open dispute', won: 'Dispute won', lost: 'Dispute lost' }[item.outcome], [item.email, item.at && 'paid ' + date(item.at)].filter(Boolean).join(', '), item.cents === null ? '' : money(item.cents), 'dispute' + index));
  }

  function draw() {
    const wait = waiting('pulse');
    if (wait) { stage.replaceChildren(wait); return; }
    if (!stage.contains(top)) stage.replaceChildren(...parts);
    const { money: sums, days, sponsors, subscriptions, checkouts, payments, disputes } = data.pulse;
    refill(top, figure('This month', money(sums.month)), figure('All time', money(sums.total), plural(sums.count, 'payment')), figure('Sponsors', `${num(sponsors.filter(item => item.active).length)} of 10`), figure('Subscriptions', num(subscriptions.filter(item => ['active', 'trialing'].includes(item.status)).length)), sums.held > 0 && figure('Held for disputes', money(sums.held)));
    refill(proof, el('span', { role: 'status' }, checked(data.pulse.stripe)), act('Check with Stripe', event => busy(event.currentTarget, async () => {
      const result = await api('', { action: 'stripe-check' }, 60000);
      await load('pulse');
      say(result.missing ? 'Some payments couldn’t be matched.' : result.repaired ? 'Fixed. Your money matches Stripe again.' : 'Your money matches Stripe.', { bad: result.missing > 0 });
    })),
    data.pulse.stripe?.paymentFailure && link('Payment attempt failed ' + ago(data.pulse.stripe.paymentFailure), 'https://dashboard.stripe.com/payments'),
    data.pulse.stripe?.webhookFailure && link('Webhook processing failed ' + ago(data.pulse.stripe.webhookFailure), 'https://dashboard.stripe.com/webhooks'),
    data.pulse.stripe?.cancels === false && [el('span', null, 'Makers have to email you to cancel a subscription, because Digivated’s Stripe key can’t change one. Edit the key and set Subscriptions to Write.'), link('Open Stripe keys', 'https://dashboard.stripe.com/apikeys')]);
    chart.replaceChildren(columns(`Money in · ${days.length} days`, days.map(item => ({ label: day(item.day), value: Number(item.cents), detail: money(item.cents) })), money));
    refill(slots, Array.from({ length: 10 }, (_, index) => slot(index + 1)));
    tabs.redraw(lists.map(([value, label]) => [value, label, { paid: payments, open: checkouts, subs: subscriptions, disputes }[value].length]), view);
    const now = rows();
    refill(list, now.length ? now : empty({ paid: 'No payments yet', open: 'No unfinished checkouts', subs: 'No subscriptions yet', disputes: 'No disputes or refunds' }[view], ''));
  }
  draw();
  return watch(name => { if (name === 'pulse') draw(); });
}
