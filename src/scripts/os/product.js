// A product's window: how it is doing, everything that can be changed, its words, its points and its past.
import { act, api, ask, busy, categories, data, date, day, el, empty, face, facts, figure, icon, link, load, makerName, missing, missingText, moment, num, onDay, plural, say, states, told, watch, words } from './core.js';
import { bars, columns } from './charts.js';
import { commands, runCommand } from './listings.js';
import { openPerson } from './person.js';
import { openWindow } from './windows.js';

export const buckets = { base: 'Launch', bought: 'Boosts', wallet_spend: 'Spent from a wallet', daily_sub: 'Always on Today', referral_visit: 'Visitors sent here', referral_buyer: 'Buyers sent here', feedback: 'Reviews written', badge_bonus: 'Badge on their site', streak_bonus: 'Discovery streak', upvote: 'Upvotes' };
const explain = {
  launch: 'Skip the queue. It goes on the board now.', schedule: 'Pick another launch day with an open spot.', extend: 'Keep a free listing up for another month.',
  gift: 'No end date, a dofollow link and 10 permanent points, without paying.', ungift: 'Back to a free launch with 30 days left.',
  pause: 'Take it off the site for now.', restore: 'Undo the last pause or removal.', revive: 'Put it back on the board.', remove: 'Take it off the site. You can bring it back.',
};
/** Where a listing stands, in a few words. */
export function standing(row) {
  if (row.status === 'queued') return row.queue_release_date ? `Launches ${onDay(row.queue_release_date)}` : 'In the queue';
  if (row.status === 'paused') return row.extra_project && !row.is_paid ? 'Waiting for payment' : 'Paused';
  if (row.status === 'deleted') return 'Removed';
  if (row.is_paid) return 'Live, permanent';
  return row.free_expires_at ? `Live until ${date(row.free_expires_at)}` : 'Live';
}
export const publicPage = row => '/p/' + encodeURIComponent(row.slug);

export function openProduct(id, tab = 'about') {
  const find = () => data.roster?.find(row => row.id === id);
  const first = find();
  if (!first) { say('That product isn’t in the list any more. Refresh and try again.', { bad: true }); return; }
  openWindow({
    key: 'product-' + id, title: first.name, logo: first.logo_url || '', width: 540,
    render(body, win) {
      let record = null, failed = '', edit = null, view = tab;
      const taking = new Set();
      const place = el('div', { class: 'win-view' });
      const tabs = words('Product', [['about', 'Overview'], ['words', 'Edit'], ['points', 'Points'], ['past', 'History']], view, value => {
        if (value === view) return;
        view = value; tabs.redraw([['about', 'Overview'], ['words', 'Edit'], ['points', 'Points'], ['past', 'History']], view); draw(); win.body.scrollTop = 0;
      });
      body.append(tabs, place);
      const read = async () => {
        failed = '';
        try { record = await api('action=listing&id=' + id); } catch (error) { failed = error.message; }
        if (view !== 'words') draw();
      };
      const run = async (command, button) => busy(button, async () => { if (await runCommand(command, [find()])) await read(); });
      win.dirty = () => Boolean(edit?.dirty());

      function about(row) {
        const can = Object.keys(commands).filter(name => name === 'ungift' ? record?.gifted : commands[name].fits(row));
        const need = missing(row);
        return [
          el('p', { class: 'lead' }, row.tagline || 'No tagline yet.'),
          facts(states[row.status] === 'Live' ? el('b', { class: 'is-ok' }, standing(row)) : el('b', null, standing(row)), categories[row.category_slug] || 'Other', row.is_dofollow ? 'Dofollow link' : null, row.badge_active ? 'Badge on their site' : null),
          need.length > 0 && el('p', { class: 'flag' }, missingText(row)),
          record?.checkout_open && el('p', { class: 'flag' }, 'The maker has a checkout open. Changes wait until it finishes or expires.'),
          el('p', { class: 'acts' }, row.status === 'active' && link('Open its page', publicPage(row)), link('Visit the website', row.url), act('Copy link', () => copy(location.origin + publicPage(row)))),
          el('div', { class: 'figures' }, figure('Points', num(row.total_points)), figure('Today', num(row.today_points)), figure('Clicks sent', num(row.clicks)),
            figure('Rating', row.rating_count ? Number(row.rating_avg).toFixed(1) : 'None', row.rating_count ? plural(row.rating_count, 'review') : null)),
          el('button', { type: 'button', class: 'person-line', onclick: () => openPerson(row.user_id) }, face(makerName(row), '', 40),
            el('span', null, el('b', null, makerName(row)), el('small', null, row.email || 'No email')), el('span', { class: 'go' }, 'Open')),
          record && el('div', null, columns('Clicks to the website', record.clicks.map(item => ({ label: day(String(item.day).slice(0, 10)), value: item.clicks, detail: plural(item.clicks, 'click') })))),
          el('h3', null, 'What you can do'),
          el('div', { class: 'can' }, can.map(name => el('div', { data: { key: name } }, el('span', null, el('b', null, commands[name].label), el('small', null, explain[name])),
            el('button', { type: 'button', class: commands[name].bad ? 'soft is-bad' : 'soft', 'aria-label': `${commands[name].label}: ${row.name}`, onclick: event => run(name, event.currentTarget) }, commands[name].verb)))),
          facts(`Submitted ${date(row.created_at)}`, row.launched_at && `Launched ${date(row.launched_at)}`),
        ];
      }

      function points() {
        const live = record.points.filter(item => !item.revoked && !(item.expires_at && Date.parse(item.expires_at) < Date.now()));
        const sums = Object.entries(Object.groupBy(live, item => item.bucket)).map(([bucket, items]) => ({ name: buckets[bucket] || bucket, value: items.reduce((sum, item) => sum + item.points, 0) })).sort((a, b) => b.value - a.value);
        const chosen = record.points.filter(item => taking.has(item.id));
        const total = chosen.reduce((sum, item) => sum + item.points, 0);
        const change = async (items, take, note = '') => {
          await api('', { action: 'points-change', id, entries: items.map(item => item.id), take, note });
          taking.clear();
          await Promise.all([read(), load('roster')]);
        };
        return [
          el('h3', null, 'Where the points come from'), bars(sums, { empty: 'No points yet.' }),
          el('h3', null, 'Every entry'),
          el('p', { class: 'quiet' }, 'Tick entries that aren’t genuine to take them off. Nothing is deleted, and you can put them back.'),
          chosen.length > 0 && el('p', { class: 'acts is-stuck' }, el('b', null, plural(total, 'point') + ' chosen'),
            act('Take off', async event => {
              const button = event.currentTarget;
              const answer = await ask({ title: `Take off ${plural(total, 'point')}?`, text: 'The product’s rank changes straight away.', yes: 'Take off', bad: true, fields: [{ label: 'Why, for your records', name: 'note', maxlength: 300, placeholder: 'Bot traffic' }] });
              if (answer) busy(button, async () => { await change(chosen, true, answer.note); say(`Took off ${plural(total, 'point')}.`, { undo: () => busy(null, async () => { await change(chosen, false); say('Points put back.'); }) }); });
            }, { bad: true }), act('Clear', () => { taking.clear(); draw(); })),
          record.points.length ? el('div', { class: 'ledger' }, record.points.map(item => {
            const over = item.expires_at && Date.parse(item.expires_at) < Date.now();
            const text = [el('span', null, el('b', null, buckets[item.bucket] || item.bucket), el('small', null, item.revoked ? item.taken ? 'You took this off' : 'No longer counts' : over ? `Ended ${date(item.expires_at)}` : [date(item.at), item.expires_at && 'until ' + date(item.expires_at)].filter(Boolean).join(', '))), el('b', { class: 'num' }, '+' + num(item.points))];
            if (item.taken) return el('div', { class: 'is-off', data: { key: item.id } }, text, act('Put back', event => busy(event.currentTarget, async () => { await change([item], false); say('Points put back.'); })));
            if (item.revoked || over || item.bucket === 'base') return el('div', { class: item.revoked || over ? 'is-off' : null, data: { key: item.id } }, text);
            return el('label', { data: { key: item.id } }, el('input', { type: 'checkbox', checked: taking.has(item.id), 'aria-label': `${buckets[item.bucket]}, ${plural(item.points, 'point')}`, onchange: event => { event.target.checked ? taking.add(item.id) : taking.delete(item.id); draw(); } }), text);
          })) : empty('No points yet', 'Points show up here as they are earned or bought.'),
        ];
      }

      function draw() {
        const row = find();
        if (!row) return;
        win.name(row.name, row.logo_url || '');
        if (view === 'words') { if (!edit) { edit = editor(id, win, read); place.replaceChildren(edit.node); } else if (!place.contains(edit.node)) place.replaceChildren(edit.node); return; }
        if (view === 'about') { place.replaceChildren(...about(row).filter(Boolean)); return; }
        if (!record) { place.replaceChildren(failed ? empty('This didn’t load', failed) : el('div', { class: 'loading' }, el('i'), el('i'))); if (failed) place.append(act('Try again', read)); return; }
        place.replaceChildren(...(view === 'points' ? points() : [record.log.length ? log(record.log) : empty('Nothing changed yet', 'Every change you make to this product is kept here.')]).filter(Boolean));
      }
      draw();
      read();
      return watch(name => { if (name === 'roster' && view === 'about') draw(); });
    },
  });
}
export const log = items => el('ol', { class: 'log' }, items.map(item => el('li', null, el('span', null, told(item)), el('time', null, moment(item.at)))));
export async function copy(text) {
  try { await navigator.clipboard.writeText(text); say('Copied.'); }
  catch { say('Copying is off in this browser. Select the text and copy it instead.', { bad: true }); }
}

/** The product's own words. Unsaved edits survive a change of tab. */
function editor(id, win, done) {
  const node = el('div', { class: 'loading' }, el('i'), el('i'));
  let saved = null, form = null;
  const names = ['name', 'tagline', 'description', 'category_slug', 'url', 'logo_url'];
  const now = () => Object.fromEntries(names.map(name => [name, form.elements[name].value.trim()]));
  const patch = () => { const values = now(); return Object.fromEntries(names.filter(name => values[name] !== (saved.record[name] || '')).map(name => [name, values[name]])); };
  const open = async () => {
    try { saved = await api('action=wall-queue-detail&id=' + id); draw(); }
    catch (error) { node.className = ''; node.replaceChildren(empty('This didn’t load', error.message), act('Try again', open)); }
  };
  function draw() {
    const { record } = saved;
    const save = el('button', { type: 'submit', class: 'loud', disabled: true }, 'Save changes');
    const answer = el('div', { class: 'answer-box', 'aria-live': 'polite' });
    const field = (label, name, limit, props = {}, tag = 'input') => el('label', { class: 'field' }, el('span', null, label), el(tag, { name, maxlength: limit, value: record[name] || '', ...props }));
    const help = (label, task) => act(label, event => busy(event.currentTarget, async () => {
      answer.replaceChildren(el('p', { class: 'quiet' }, 'Reading the saved copy…'));
      let reply;
      try { reply = (await api('', { action: 'desk-review', id, revision: saved.revision, task }, 60000)).answer; }
      catch (error) { answer.replaceChildren(); throw error; }
      const text = reply.replace(/^["“]|["”]$/g, '');
      answer.replaceChildren(el('p', null, text), task === 'rewrite'
        ? act('Use as the tagline', () => { form.elements.tagline.value = text.slice(0, 130); form.dispatchEvent(new Event('input')); form.elements.tagline.focus(); })
        : act('Copy', () => copy(text)));
    }));
    form = el('form', { class: 'form', oninput: () => { save.disabled = !Object.keys(patch()).length; }, onsubmit: event => {
      event.preventDefault();
      busy(save, async () => {
        const reply = await api('', { action: 'wall-queue-save', id, revision: saved.revision, patch: patch() });
        saved = { ...saved, ...reply };
        await load('roster');
        draw();
        win.name(saved.record.name, saved.record.logo_url || '');
        say(`${saved.record.name} is saved.`);
        done();
      });
    } },
    field('Name', 'name', 70, { required: true }), field('Tagline', 'tagline', 130, { required: true }), field('Description', 'description', 4000, { rows: 7 }, 'textarea'),
    el('label', { class: 'field' }, el('span', null, 'Category'), el('select', { name: 'category_slug', value: record.category_slug, onchange: () => form.dispatchEvent(new Event('input')) }, Object.entries(categories).map(([value, name]) => el('option', { value }, name)))),
    field('Website', 'url', 1024, { type: 'url', required: true }), field('Logo address', 'logo_url', 1024, { type: 'url', placeholder: 'https://' }),
    el('div', { class: 'form-ends' }, save, act('Put back', () => { draw(); })));
    node.className = '';
    node.replaceChildren(...(record.status === 'deleted' ? [empty('This product is removed', 'Bring it back from Overview to edit it.')] : [form,
      el('h3', null, 'A second pair of eyes'), el('p', { class: 'quiet' }, 'Reads the saved copy and suggests. Nothing changes until you save.'),
      el('p', { class: 'acts' }, help('Check the copy', 'review'), help('Suggest a tagline', 'rewrite'), help('Draft a note to the maker', 'reply')), answer]));
  }
  open();
  return { node, dirty: () => Boolean(form && saved) && saved.record.status !== 'deleted' && Object.keys(patch()).length > 0 };
}
export const productMark = (row, size = 40) => face(row.name, row.logo_url, size);
export const openIcon = () => icon('chevron-right', 18);
