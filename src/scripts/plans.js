// The dashboard's list of subscriptions: what each one costs, when it renews or ends, and one button to cancel or keep it.
import { contactEmailHref } from '../lib/contact.mjs';
import { api, busy, el, icon, price } from './v2-common.js';

const PATH = '/api/checkout?action=plans';
const KINDS = { always_on_today: 'Always on Today', sponsor_slot: 'Sponsor slot' };
const LABELS = { renews: 'Cancel', late: 'Cancel now', ends: 'Keep it' };
const part = name => document.querySelector(`[data-plans${name}]`);
const day = value => new Date(value).toLocaleDateString('en-US', { month: 'long', day: 'numeric' });
const title = plan => KINDS[plan.kind] + (plan.listing.name ? ' for ' + plan.listing.name : '');
/** How it stands, and what a change just did. */
const words = plan => ({
  renews: [`${price(plan.cents)} a ${plan.every}. Renews ${day(plan.until)}.`, `${title(plan)} goes on, and renews ${day(plan.until)}.`],
  ends: [`On until ${day(plan.until)}. You won’t be charged again.`, `Canceled. ${title(plan)} stays on until ${day(plan.until)}.`],
  late: [`The last payment of ${price(plan.cents)} didn’t go through. Your card may be tried again until you cancel.`],
  ended: ['Canceled. You won’t be charged again.', `${title(plan)} is canceled.`],
})[plan.state];

export async function mountPlans() {
  const section = part(''), list = part('-list'), status = part('-status');
  let canChange = true;
  /** Keeps the keyboard where it was after a row is drawn again. */
  const focus = id => {
    const item = [...list.children].find(node => node.dataset.plan === id), control = item?.querySelector('a, button');
    if (item && !control) item.tabIndex = -1;
    (control || item)?.focus();
  };
  /** The one thing to do about a plan: a button, or an email while the site can't change plans itself. */
  function choice(plan, changed) {
    const cancels = plan.state === 'renews' || plan.state === 'late', label = LABELS[plan.state];
    if (!cancels && !plan.can_keep) return null;
    if (!canChange) return cancels && el('a', { class: 'button', href: `${contactEmailHref}?subject=${encodeURIComponent('Please cancel ' + title(plan))}`, 'aria-label': `Email us to cancel, ${title(plan)}` }, 'Email us to cancel');
    const button = el('button', { type: 'button', class: 'button', 'aria-label': `${label}, ${title(plan)}`, onclick: () => busy(button, status, async () => {
      status.dataset.tone = 'error';
      try { changed((await api(PATH, { auth: true, body: { id: plan.id, renew: !cancels } })).plan); }
      catch (error) {
        if (error.status !== 401) { await load().catch(() => {}); focus(plan.id); }
        throw error;
      }
    }) }, label);
    return button;
  }
  const row = plan => {
    const item = el('li', { 'data-plan': plan.id }, icon(plan.listing.name || KINDS[plan.kind], plan.listing.logo_url), el('span', {}, el('strong', {}, title(plan)), el('small', {}, words(plan)[0])),
      choice(plan, now => {
        item.replaceWith(row({ ...plan, ...now }));
        focus(plan.id);
        status.dataset.tone = 'ok';
        status.textContent = words({ ...plan, ...now })[1];
      }));
    return item;
  };
  async function load() {
    const { plans, can_change: allowed } = await api(PATH, { auth: true });
    canChange = allowed;
    list.replaceChildren(...plans.map(row));
    list.hidden = section.hidden = !plans.length;
  }
  try { await load(); }
  catch {
    section.hidden = false;
    status.dataset.tone = 'error';
    status.textContent = 'Your subscriptions could not be loaded. Refresh to try again.';
  }
}
