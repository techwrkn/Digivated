// News: the automatic checks, and every story's words, source and state.
import { act, ago, api, ask, busy, data, el, empty, facts, figure, head, link, load, moment, num, refill, say, search, words } from '../core.js';
import { openWindow } from '../windows.js';

const topics = { 'ai-tech': 'AI and tech', markets: 'Markets', security: 'Security', 'indie-building': 'Indie building' };
const views = [['published', 'Showing'], ['review', 'To check'], ['removed', 'Removed']];
const state = { view: 'published', find: '' };
const local = value => { const at = new Date(value || NaN); return Number.isFinite(at.getTime()) ? new Date(at.getTime() - at.getTimezoneOffset() * 60e3).toISOString().slice(0, 19) : ''; };

export function open(root, { params = {} }) {
  if (params.view) state.view = params.view;
  let store = null, worker = null, ticket = 0, gone = false;
  const count = () => views.map(([value, label]) => value === 'review' && data.pulse?.news?.review ? [value, label, data.pulse.news.review] : [value, label]);
  const tabs = words('Which stories', count(), state.view, value => { state.view = value; store = null; tabs.redraw(count(), value); draw(); read(); });
  const list = el('div', { class: 'talk' }), checks = el('section', { class: 'panel checks' });
  const run = el('button', { type: 'button', class: 'loud', onclick: event => busy(event.currentTarget, async () => {
    say('Checking the sources. This can take a few minutes.');
    const reply = await api('/api/news-ingest', { action: 'run' }, 180000), report = reply.report || reply;
    if (gone) return;
    await Promise.all([read(), status()]);
    say(reply.status === 'busy' ? 'A check is already running.' : reply.status === 'paused' ? 'Checks are paused. Turn them on first.' : `Check finished. ${num(report.published)} went up, ${num(report.skipped)} skipped.`);
  }) }, 'Check sources now');
  root.append(head('News', 'Stories go up on their own when their source checks out.', run, link('See the page', '/news')), checks,
    el('div', { class: 'tools' }, tabs, el('div', { class: 'tools-ends' }, search('Find a story, source or ticker', state.find, value => { state.find = value; draw(); }))), list);

  async function status() {
    try { worker = await api('news-status'); } catch (error) { worker = { failed: error.message }; }
    if (gone) return;
    run.disabled = Boolean(worker.paused);
    const report = worker.report || {}, sources = report.sources || [];
    checks.replaceChildren(...(worker.failed ? [empty('The checks didn’t load', worker.failed)] : [
      el('div', { class: 'checks-top' }, el('p', null, el('b', { class: worker.enabled && !worker.paused ? 'is-ok' : 'is-warn' }, !worker.enabled ? 'Automatic checks are off for this site' : worker.paused ? 'Checks are paused' : worker.status === 'running' ? 'A check is running' : 'Checks are on'), el('small', null, worker.lastCheckedAt ? `Last one ${ago(worker.lastCheckedAt).toLowerCase()}, then every two hours` : 'None have run yet')),
        worker.enabled && el('button', { type: 'button', class: 'soft', onclick: event => busy(event.currentTarget, async () => { await api('', { action: 'news-pause', paused: !worker.paused }); await Promise.all([status(), load('pulse')]); say(worker.paused ? 'News checks are paused.' : 'News checks are on.'); }) }, worker.paused ? 'Turn on' : 'Pause')),
      el('div', { class: 'figures' }, figure('Went up', num(report.published)), figure('Skipped', num(report.skipped)), figure('Repeats', num(report.duplicates)), figure('Turned down', num(report.rejected))),
      sources.length > 0 && el('details', { class: 'more' }, el('summary', null, 'Each source'), el('div', { class: 'ledger' }, sources.map(source => el('div', null, el('span', null, el('b', null, source.name || source.id || 'Source'), source.error && el('small', { class: 'is-bad' }, source.error)), el('span', null, source.status || ''))))),
    ].filter(Boolean)));
  }
  async function read(more) {
    const mine = ++ticket;
    try {
      const reply = await api(`action=news-list&status=${state.view}${more && store?.next ? '&cursor=' + store.next : ''}`);
      if (mine !== ticket) return;
      store = { items: [...(more ? store.items : []), ...reply.items], next: reply.next };
    } catch (error) { if (mine !== ticket) return; if (more) say(error.message, { bad: true }); else store = { failed: error.message, items: [] }; }
    draw();
  }
  function draw() {
    if (!store) { list.replaceChildren(el('div', { class: 'loading' }, el('i'), el('i'), el('i'))); return; }
    if (store.failed) { list.replaceChildren(empty('This didn’t load', store.failed), act('Try again', () => read())); return; }
    const found = store.items.filter(item => !state.find || [item.headline, item.summary, item.sourceName, ...(item.tickers || []).map(ticker => ticker.symbol)].join(' ').toLowerCase().includes(state.find));
    refill(list, found.length ? found.map(item => el('article', { class: 'post', data: { key: item.id } }, el('p', { class: 'post-top' }, el('b', null, item.headline || 'No headline'), el('span', null, [topics[item.category], item.classification === 'breaking' && 'breaking', item.sourceName, ago(item.sourcePublishedAt)].filter(Boolean).join(', '))),
      el('p', { class: 'post-body' }, item.summary || 'No summary yet.'), el('p', { class: 'acts' }, act('Edit', () => story(item.id, () => { read(); load('pulse'); })), link('Read the source', item.sourceUrl)))) : empty(state.find ? 'No match' : 'No stories here', state.find && store.next ? 'Load more to look further back.' : ''),
    store.next && act('Load more', event => busy(event.currentTarget, () => read(true))));
  }
  draw(); read(); status();
  return () => { gone = true; ticket++; };
}

export function story(id, done = () => {}) {
  openWindow({
    key: 'story-' + id, title: 'Story', width: 560,
    render(body, win) {
      let record = null, form = null, first = '';
      const values = () => JSON.stringify([...form.elements].filter(field => field.name).map(field => field.type === 'checkbox' ? field.checked : field.value));
      win.dirty = () => Boolean(form) && values() !== first;
      const read = async () => {
        body.replaceChildren(el('div', { class: 'loading' }, el('i'), el('i')));
        let reply;
        try { reply = await api('action=news-record&id=' + id); } catch (error) { body.replaceChildren(empty('This didn’t load', error.message), act('Try again', read)); return; }
        record = reply.record;
        win.name(record.headline || 'Story');
        draw(reply.audit || []);
      };
      function draw(audit) {
        const proof = record.evidence || {}, checked = proof.verified === true && proof.headlineMatched === true && proof.summarySupported === true && proof.originalPublicationTimeConfirmed === true;
        const save = (label, status, props) => el('button', { type: 'submit', value: status, class: props?.loud ? 'loud' : 'act is-bad' }, label);
        const field = (label, name, tag, props) => el('label', { class: 'field' }, el('span', null, label), el(tag, { name, ...props }));
        const pick = (label, name, options, value) => el('label', { class: 'field' }, el('span', null, label), el('select', { name, value }, Object.entries(options).map(([key, text]) => el('option', { value: key }, text))));
        const confirm = el('input', { type: 'checkbox', name: 'verified' });
        form = el('form', { class: 'form', onsubmit: async event => {
          event.preventDefault();
          const button = event.submitter, status = button?.value || 'published', data = form.elements;
          if (status === 'removed' && !await ask({ title: 'Take this story down?', text: 'It leaves News. Its source and history are kept.', yes: 'Take down', bad: true })) return;
          busy(button, async () => {
            await api('', { action: 'news-save', record: { id, revision: record.revision, headline: data.headline.value.trim(), summary: data.summary.value.trim(), category: data.category.value, classification: data.classification.value, status,
              sourcePublishedAt: data.time.value ? data.time.value === local(record.sourcePublishedAt) ? record.sourcePublishedAt : new Date(data.time.value).toISOString() : null, reviewNote: data.note.value.trim(), verificationConfirmed: confirm.checked } });
            say(status === 'removed' ? 'The story is down.' : 'The story is up.');
            done(); await read();
          });
        } },
        field('Headline', 'headline', 'input', { value: record.headline || '', minlength: 8, maxlength: 240, required: true }), field('Summary', 'summary', 'textarea', { value: record.summary || '', maxlength: 900, rows: 5 }),
        el('div', { class: 'pair' }, pick('Topic', 'category', topics, record.category || 'ai-tech'), pick('Kind', 'classification', { update: 'Update', breaking: 'Breaking' }, record.classification || 'update')),
        field('When the source ran it, your time', 'time', 'input', { type: 'datetime-local', step: 1, value: local(record.sourcePublishedAt) }),
        field('Note for the record', 'note', 'textarea', { rows: 2, maxlength: 1200, placeholder: checked ? 'Needed when you change the words' : 'How you checked it' }),
        el('label', { class: 'tick' }, confirm, el('span', null, checked ? 'I checked my changes against the source' : 'I opened the source and it says this')),
        el('div', { class: 'form-ends' }, save(record.status === 'published' ? 'Save' : 'Put up', 'published', { loud: true }), record.status !== 'removed' && save('Take down', 'removed')));
        const evidence = record.reasons || proof.verificationReasons || [];
        body.replaceChildren(facts(el('b', { class: checked ? 'is-ok' : 'is-warn' }, checked ? 'Source checked' : 'Source not confirmed'), record.sourceName, `Source ran it ${moment(record.sourcePublishedAt) || 'at an unknown time'}`), el('p', { class: 'acts' }, link('Read the source', record.sourceUrl)), form,
          ...[evidence.length > 0 && el('details', { class: 'more' }, el('summary', null, 'What the check found'), el('ul', null, evidence.map(text => el('li', null, String(text))))),
            record.sourceText && el('details', { class: 'more' }, el('summary', null, 'The source’s words'), el('pre', null, String(record.sourceText).slice(0, 40000))),
            audit.length > 0 && el('details', { class: 'more' }, el('summary', null, 'History'), el('ol', { class: 'log' }, audit.map(item => el('li', null, el('span', null, String(item.operation || '').replace(/-/g, ' ').replace(/^./, letter => letter.toUpperCase()) + (item.note ? `: ${item.note}` : '')), el('time', null, moment(item.at))))))].filter(Boolean));
        first = values();
      }
      read();
    },
  });
}
