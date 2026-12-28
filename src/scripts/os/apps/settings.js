// Settings: how the workspace looks and starts, the automatic parts of the site, housekeeping, and the change log.
import { act, api, ask, busy, data, el, empty, head, link, load, moment, plural, refill, say, told, words } from '../core.js';
import { choose as chooseTheme, read as readTheme } from '../../theme-switch.js';
import { APP_LIST } from '../apps.js';
import { openPerson } from '../person.js';
import { pref, setPref } from '../prefs.js';
import { openProduct } from '../product.js';

const views = [['general', 'General'], ['log', 'Change log'], ['tidy', 'Housekeeping'], ['keys', 'Shortcuts']];
let view = 'general';
const line = (title, text, control) => el('div', null, el('span', null, el('b', null, title), text && el('small', null, text)), control);
export const keys = [['⌘ K', 'Search or do anything'], ['/', 'Search in the app you’re in'], ['1 to 9', 'Switch app'], ['Esc', 'Close the front window'], ['R', 'Refresh'], ['Shift and click', 'Tick a run of products']];

export function open(root, { params = {}, leave }) {
  if (params.view) view = params.view;
  let gone = false;
  const place = el('div', { class: 'settings' });
  const tabs = words('Settings', views, view, value => { view = value; tabs.redraw(views, value); draw(); });
  root.append(head('Settings', 'Your workspace, the automatic parts of the site, and housekeeping.'), el('div', { class: 'tools' }, tabs), place);

  function general() {
    const themes = [['light', 'Light'], ['dark', 'Dark'], ['system', 'Automatic']];
    const theme = words('Theme', themes, readTheme(), value => { chooseTheme(value); theme.redraw(themes, value); });
    const news = el('span', null, '');
    const drawNews = async () => {
      try {
        const now = await api('news-status');
        news.replaceChildren(!now.enabled ? 'Off for this site' : el('button', { type: 'button', class: 'soft', onclick: event => busy(event.currentTarget, async () => { await api('', { action: 'news-pause', paused: !now.paused }); await Promise.all([drawNews(), load('pulse')]); say(now.paused ? 'News checks are on.' : 'News checks are paused.'); }) }, now.paused ? 'Turn on' : 'Pause'));
      } catch { news.textContent = 'Didn’t load'; }
    };
    drawNews();
    return el('div', { class: 'can' }, line('Theme', 'For this device. Automatic follows its own setting.', theme),
      line('Start in', 'The app you see after signing in.', el('select', { 'aria-label': 'Start in', value: pref('start', 'home'), onchange: event => say(setPref('start', event.target.value) ? 'Saved on this device.' : 'This browser blocks saving.') }, APP_LIST.map(([value, label]) => el('option', { value }, label)))),
      line('Automatic news', 'Checks trusted sources every two hours and puts up what checks out.', news),
      line('Places you may need', 'They open in a new tab.', el('span', { class: 'acts' }, link('Stripe', 'https://dashboard.stripe.com'), link('Vercel', 'https://vercel.com/dashboard'), link('Supabase', 'https://supabase.com/dashboard'), link('Google Analytics', 'https://analytics.google.com'))),
      line('This session', 'You’re signed out on its own after 8 hours.', act('Sign out', leave)));
  }
  async function log() {
    place.replaceChildren(el('div', { class: 'loading' }, el('i'), el('i')));
    let items;
    try { ({ items } = await api('log')); } catch (error) { if (!gone) place.replaceChildren(empty('This didn’t load', error.message), act('Try again', log)); return; }
    if (gone || view !== 'log') return;
    refill(place, items.length ? el('div', { class: 'ledger' }, items.map((item, index) => {
      const known = data.roster?.some(row => row.id === item.subject), person = data.people?.some(row => row.id === item.subject);
      return el('div', { data: { key: index } }, el(known || person ? 'button' : 'span', known || person ? { type: 'button', onclick: () => known ? openProduct(item.subject) : openPerson(item.subject) } : null, el('b', null, item.listing || item.email || item.detail?.name || 'The site'), el('small', null, told(item))), el('time', null, moment(item.at)));
    })) : empty('Nothing changed yet', 'Everything you change is kept here.'));
  }
  function tidy() {
    const job = (title, text, label, run) => line(title, text, el('button', { type: 'button', class: 'soft', onclick: event => busy(event.currentTarget, run) }, label));
    return el('div', { class: 'can' },
      job('Check badges now', 'Visits the sites of older launches that are waiting for a badge.', 'Check', async () => { say('Checking their sites.'); const reply = await api('', { action: 'check-badges' }, 120000); say(`${plural(reply.verified || 0, 'badge')} found. ${reply.waiting || 0} waiting.`); }),
      job('Clear abandoned submissions', 'Older launches that were started and never finished or paid for.', 'Look', async () => {
        const { items } = await api('', { action: 'stuck-submissions' });
        if (!items.length) { say('There are none.'); return; }
        if (!await ask({ title: `Delete ${plural(items.length, 'abandoned submission')}?`, text: `${items.slice(0, 6).map(item => item.name).join(', ')}${items.length > 6 ? ` and ${items.length - 6} more` : ''}. This can’t be undone.`, yes: 'Delete', bad: true })) return;
        const { count } = await api('', { action: 'delete-stuck-submissions', ids: items.map(item => item.id) }); say(`${plural(count, 'submission')} deleted.`);
      }),
      job('Archive repeats', 'When one maker has several older launches showing, keeps the best one.', 'Look', async () => {
        const { count } = await api('', { action: 'archive-duplicate-projects' });
        if (!count) { say('There are none.'); return; }
        if (await ask({ title: `Archive ${plural(count, 'repeat')}?`, text: 'They stay in Library and can be approved again.', yes: 'Archive', bad: true })) { const reply = await api('', { action: 'archive-duplicate-projects', apply: true }); say(`${plural(reply.count, 'repeat')} archived.`); }
      }),
      job('Hide old guest comments', 'Comments from before accounts existed. The records are kept.', 'Look', async () => {
        const sweep = async apply => { let count = 0; for (let offset = 0; offset !== null;) { const reply = await api('', { action: 'legacy-guest-comments', offset, apply }); count += reply.count; offset = reply.next; } return count; };
        const count = await sweep(false);
        if (!count) { say('There are none.'); return; }
        if (await ask({ title: `Hide ${plural(count, 'old guest comment')}?`, yes: 'Hide', bad: true })) say(`${plural(await sweep(true), 'comment')} hidden.`);
      }));
  }
  function draw() {
    if (view === 'log') { log(); return; }
    place.replaceChildren(view === 'tidy' ? tidy() : view === 'keys' ? el('dl', { class: 'keys' }, keys.map(([key, text]) => el('div', null, el('dt', null, key), el('dd', null, text)))) : general());
  }
  draw();
  return () => { gone = true; };
}
