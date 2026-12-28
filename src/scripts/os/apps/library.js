// Library: articles, the shop's products, and launches from before the board.
import { act, ago, api, ask, busy, date, el, empty, facts, head, link, moment, refill, say, search, words } from '../core.js';
import { openWindow } from '../windows.js';
import { acceptedProjectCategories, projectCategories, resourceCategories } from '../../../data/community.mjs';

const kinds = [['resource', 'Articles'], ['product', 'Shop products'], ['submission', 'Older launches']];
const written = { draft: 'Draft', published: 'Showing', archived: 'Archived' };
const sent = { pending: 'Waiting', approved: 'Showing', featured: 'Featured', rejected: 'Turned down', archived: 'Archived' };
const named = kind => kind === 'submission' ? sent : written;
// Ways to look at older launches that aren’t a state of their own.
const marked = { 'followUp=1': 'You want to follow up', 'badge=waiting': 'Badge not there yet', 'badge=verified': 'Badge checked', 'badge=exception': 'Let through without a badge' };
const state = { kind: 'resource', status: '', find: '' };
const slug = text => text.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 90);

export function open(root, { params = {} }) {
  Object.assign(state, params);
  let store = null, ticket = 0, wait;
  const tabs = words('Which part', kinds, state.kind, value => { state.kind = value; state.status = ''; tabs.redraw(kinds, value); statuses(); read(); });
  const filter = el('select', { 'aria-label': 'State', onchange: event => { state.status = event.target.value; read(); } });
  const statuses = () => { filter.replaceChildren(...[['', 'Any state'], ...Object.entries(named(state.kind)), ...(state.kind === 'submission' ? Object.entries(marked) : [])].map(([value, label]) => el('option', { value }, label))); filter.value = state.status; fresh.hidden = state.kind === 'submission'; fresh.textContent = state.kind === 'product' ? 'New product' : 'New article'; };
  const fresh = el('button', { type: 'button', class: 'loud', onclick: () => record(state.kind, null, read) });
  const list = el('div', { class: 'list' });
  root.append(head('Library', 'Articles, shop products, and launches from before the board.', fresh), el('div', { class: 'tools' }, tabs, el('div', { class: 'tools-ends' }, search('Find by name', state.find, value => { state.find = value; clearTimeout(wait); wait = setTimeout(() => read(), 250); }), filter)), list);
  async function read(more) {
    const mine = ++ticket, before = more === true ? store : null;
    if (!before) { store = null; list.replaceChildren(el('div', { class: 'loading' }, el('i'), el('i'), el('i'))); }
    try {
      const reply = await api(`action=list&kind=${state.kind}&offset=${before?.next || 0}&${Object.hasOwn(marked, state.status) ? state.status : 'status=' + state.status}&q=${encodeURIComponent(state.find)}`);
      if (mine !== ticket) return;
      store = { items: [...(before?.items || []), ...reply.items], next: reply.next };
    } catch (error) { if (mine === ticket) list.replaceChildren(empty('This didn’t load', error.message), act('Try again', () => read())); return; }
    refill(list, store.items.length ? store.items.map(item => el('article', { class: 'row is-plain', data: { key: item.id } }, el('button', { type: 'button', class: 'row-main', onclick: () => record(state.kind, item.id, read) }, el('span', null, el('b', null, item.title || item.name), el('small', null, item.description || ''))),
      el('div', { class: 'row-facts' }, el('span', null, named(state.kind)[item.status] || item.status), el('span', null, item.category || item.label || '')), el('div', { class: 'row-ends' }, el('span', null, date(item.publishedDate || item.date)), act('Open', () => record(state.kind, item.id, read), { 'aria-label': `Open ${item.title || item.name}` }))))
      : empty(state.find || state.status ? 'No match' : 'Nothing here yet', ''), store.next && act('Load more', event => busy(event.currentTarget, () => read(true))));
  }
  statuses(); read();
  return () => { ticket++; };
}

const picture = file => new Promise((resolve, reject) => {
  if (file.size > 500 * 1024) { reject(new Error('Use a JPG, PNG or WebP image up to 500 KB.')); return; }
  const reader = new FileReader();
  reader.onload = () => resolve(reader.result); reader.onerror = () => reject(new Error('That image couldn’t be read.'));
  reader.readAsDataURL(file);
});

export function record(kind, id, done = () => {}) {
  const label = { resource: 'New article', product: 'New product' }[kind] || 'Launch';
  openWindow({
    key: `${kind}-${id || 'new'}`, title: label, width: kind === 'resource' ? 680 : 560,
    render(body, win) {
      let item = null, form = null, first = '', image = '', drop = false;
      const values = () => JSON.stringify([[...form.elements].filter(field => field.name).map(field => field.type === 'checkbox' ? field.checked : field.value), Boolean(image), drop]);
      win.dirty = () => Boolean(form) && values() !== first;
      const read = async () => {
        body.replaceChildren(el('div', { class: 'loading' }, el('i'), el('i')));
        try { item = (await api(`action=detail&kind=${kind}&id=${encodeURIComponent(id)}`)).record; } catch (error) { body.replaceChildren(empty('This didn’t load', error.message), act('Try again', read)); return; }
        win.name(item.title || item.name);
        draw();
      };
      const field = (text, name, tag = 'input', props = {}) => el('label', { class: 'field' }, el('span', null, text), el(tag, { name, value: item?.[name] ?? '', ...props }));
      const choice = (text, name, options, value) => el('label', { class: 'field' }, el('span', null, text), el('select', { name, value }, options.map(option => el('option', { value: Array.isArray(option) ? option[0] : option }, Array.isArray(option) ? option[1] : option))));

      async function save(status, button) {
        if (!form.reportValidity()) return;
        const read = Object.fromEntries([...form.elements].filter(input => input.name).map(input => [input.name, input.type === 'checkbox' ? input.checked : input.value.trim()]));
        await busy(button, async () => {
          const next = { ...read, id: id || read.id, status, revision: item?.revision || 0, ...(image ? { image } : {}), ...(drop ? { removeImage: true } : {}) };
          const reply = await api('', { action: 'save', kind, record: next });
          id = reply.record.id; item = reply.record; image = ''; drop = false;
          win.name(item.title || item.name); draw(); done();
          say(`${item.title || item.name} is ${{ published: 'showing', approved: 'showing', featured: 'featured', draft: 'saved as a draft', archived: 'archived', rejected: 'turned down', pending: 'saved' }[status]}.${reply.notification === 'sent' ? ' The maker got an email.' : ''}`);
        });
      }
      function draw() {
        const shown = item?.status, submit = (text, status, loud) => el('button', { type: 'button', class: loud ? 'loud' : 'act', onclick: event => save(status, event.currentTarget) }, text);
        const preview = el('span', { class: 'cover' });
        const show = src => { preview.replaceChildren(src ? el('img', { src, alt: '' }) : el('small', null, 'No image')); };
        const file = el('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp', 'aria-label': 'Choose an image', onchange: async event => { try { image = await picture(event.target.files[0]); drop = false; show(image); } catch (error) { say(error.message, { bad: true }); } } });
        const cover = el('div', { class: 'field' }, el('span', null, 'Image'), el('div', { class: 'cover-row' }, preview, file, item?.image && act('Remove', () => { image = ''; drop = true; show(''); })));
        show(item?.image);
        const ends = kind === 'submission' ? [
          ...(['approved', 'featured'].includes(shown) ? [submit('Save', shown, true), shown === 'approved' ? submit('Feature it', 'featured') : submit('Stop featuring', 'approved'), submit('Archive', 'archived')] : [submit('Approve and show', 'approved', true), submit('Save', shown), shown !== 'rejected' && submit('Turn down', 'rejected'), shown !== 'archived' && submit('Archive', 'archived')]),
        ] : shown === 'published' ? [submit('Save', 'published', true), submit('Back to draft', 'draft'), submit('Archive', 'archived')] : [submit('Publish', 'published', true), submit(shown === 'archived' ? 'Back to draft' : 'Save draft', 'draft')];
        const parts = kind === 'resource' ? [
          field('Title', 'title', 'input', { maxlength: 160, required: true, onblur: event => { if (!id && !form.elements.id.value) form.elements.id.value = slug(event.target.value); } }), !id && field('Address after /resources/', 'id', 'input', { pattern: '[a-z0-9][a-z0-9\\-]{0,99}', required: true, title: 'Lowercase letters, numbers and dashes' }),
          field('Summary', 'description', 'textarea', { rows: 2, maxlength: 600, required: true }), field('Article', 'content', 'textarea', { rows: 16, maxlength: 50000, required: true }),
          el('div', { class: 'pair' }, choice('Topic', 'category', resourceCategories, item?.category || resourceCategories[0]), field('Date', 'publishedDate', 'input', { type: 'date', required: true, value: item?.publishedDate || new Date().toISOString().slice(0, 10) }), field('Minutes to read', 'readingTime', 'input', { type: 'number', min: 1, max: 180, required: true, value: item?.readingTime || 5 })),
          field('Related articles, by address, with commas', 'related', 'input', { maxlength: 1200, value: (item?.related || []).join(', ') }), cover,
        ] : kind === 'product' ? [
          field('Name', 'name', 'input', { maxlength: 120, required: true, onblur: event => { if (!id && !form.elements.id.value) form.elements.id.value = slug(event.target.value); } }), !id && field('Short address', 'id', 'input', { pattern: '[a-z0-9][a-z0-9\\-]{0,99}', required: true, title: 'Lowercase letters, numbers and dashes' }),
          field('Where to buy it', 'url', 'input', { type: 'url', maxlength: 500, required: true, placeholder: 'https://' }), field('Label', 'label', 'input', { maxlength: 160 }), field('Description', 'description', 'textarea', { rows: 4, maxlength: 600, required: true }), cover,
        ] : [
          field('Name', 'name', 'input', { maxlength: 120, required: true }), field('Maker', 'creator', 'input', { maxlength: 100, required: true }), field('Description', 'description', 'textarea', { rows: 4, minlength: 20, maxlength: 600, required: true }),
          el('div', { class: 'pair' }, choice('Topic', 'category', projectCategories.includes(item.category) || !acceptedProjectCategories.includes(item.category) ? projectCategories : [item.category, ...projectCategories], item.category), field('Website', 'url', 'input', { type: 'url', maxlength: 500, required: true })),
          field('Maker’s profile address', 'socialUrl', 'input', { type: 'url', maxlength: 500 }), field('Private review note', 'reviewFeedback', 'textarea', { rows: 2, maxlength: 1500 }), el('label', { class: 'tick' }, el('input', { type: 'checkbox', name: 'pick', checked: item.pick === true }), el('span', null, 'Digivated pick')),
          item.promotion?.requested && !item.promotion.included && el('label', { class: 'tick' }, el('input', { type: 'checkbox', name: 'promotionVerified', checked: item.promotion.verified === true }), el('span', null, 'I matched this payment in Stripe')), cover,
        ];
        form = el('form', { class: 'form', onsubmit: event => event.preventDefault() }, parts.filter(Boolean), el('div', { class: 'form-ends' }, ends));
        const live = kind === 'resource' && shown === 'published' ? '/resources/read?slug=' + encodeURIComponent(id) : kind === 'submission' && item.url;
        body.replaceChildren(...[item && facts(el('b', { class: ['published', 'approved', 'featured'].includes(shown) ? 'is-ok' : null }, named(kind)[shown]), item.reviewedAt && `Changed ${ago(item.reviewedAt).toLowerCase()}`, kind === 'submission' && item.email), live && el('p', { class: 'acts' }, link(kind === 'resource' ? 'Read it on the site' : 'Visit the website', live)),
          form, kind === 'submission' && item.notes && el('details', { class: 'more' }, el('summary', null, 'The maker’s private notes'), el('p', null, item.notes)), kind === 'submission' && extras()].filter(Boolean));
        first = values();
      }
      /** What only a launch has: the follow-up note and the badge. */
      function extras() {
        const follow = el('form', { class: 'form', onsubmit: event => {
          event.preventDefault();
          busy(event.submitter, async () => { const reply = await api('', { action: 'save-follow-up', id, revision: item.revision || 0, note: follow.elements.note.value, open: follow.elements.open.checked }); item.revision = reply.revision; item.ownerFollowUp = reply.followUp; say('Follow-up saved.'); });
        } }, el('h3', null, 'Follow-up'), el('label', { class: 'field' }, el('span', null, 'Note, only for you'), el('textarea', { name: 'note', rows: 2, maxlength: 1500, value: item.ownerFollowUp?.note || '' })),
        el('div', { class: 'form-ends' }, el('button', { type: 'submit', class: 'soft' }, 'Save follow-up'), el('label', { class: 'tick' }, el('input', { type: 'checkbox', name: 'open', checked: item.ownerFollowUp?.open === true }), el('span', null, 'Still needs me'))));
        const run = (text, action, tell) => act(text, event => busy(event.currentTarget, async () => { say(tell(await api('', { action, id, revision: item.revision || 0 }, 60000))); await read(); done(); }));
        const waits = item.launch?.kind === 'free' && item.status === 'pending' && !item.badgeHold && !item.launch.badgeVerifiedAt && !item.launch.ownerApprovedAt;
        return el('div', null, follow, (waits || item.badgeHold) && el('div', null, el('h3', null, 'Badge'), el('p', { class: 'quiet' }, item.badgeHold ? 'Held until the maker adds the Digivated badge.' : `Waiting for the Digivated badge on their site. ${item.launch.scheduledAt ? `Launch day ${moment(item.launch.scheduledAt)}.` : ''}`),
          el('p', { class: 'acts' }, item.badgeHold ? act('Put it back up', async event => { const button = event.currentTarget; if (await ask({ title: `Put ${item.name} back up?`, text: 'It returns to how it was before the hold.', yes: 'Put it up' })) busy(button, async () => { await api('', { action: 'restore-legacy-badge-hold', id, revision: item.revision || 0 }); say('It’s back up.'); await read(); done(); }); })
            : [run('Check their site', 'check-project-badge', reply => reply.verified ? 'The badge is there. The launch is on.' : reply.message || 'No badge found yet.'), run('Remind the maker', 'remind-project-badge', reply => reply.sent ? 'Reminder sent.' : reply.message || 'No reminder was needed.')])));
      }
      if (id) read(); else draw();
    },
  });
}
