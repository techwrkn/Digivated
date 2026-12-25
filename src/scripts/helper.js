import { ruleAnswer } from '../lib/ask-d-rules.mjs';
import { api, copyField, el, icon } from './v2-common.js';

const DRAFT = 'digivated:listing-draft';
const CATEGORY = { ai: 'AI', 'developer-tools': 'Developer tools', productivity: 'Productivity', design: 'Design', marketing: 'Marketing', business: 'Business', other: 'Other' };

/** Reads a site and drafts one task. Needs an account; see server/helper.mjs. */
export const askD = (task, url) => api('/api/helper', { auth: true, body: { task, url } });

/** A draft made in the panel waits here until its form ('listing' or 'profile') picks it up. */
export function takeDraft(task = 'listing') {
  try {
    const draft = JSON.parse(sessionStorage.getItem(DRAFT));
    if (draft?.task !== task) return null;
    sessionStorage.removeItem(DRAFT);
    return draft;
  } catch { return null; }
}
function handOver(task, draft, page) {
  try { sessionStorage.setItem(DRAFT, JSON.stringify({ ...draft, task })); } catch { /* The form still opens. */ }
  location.assign(page);
}

const panel = document.querySelector('[data-helper]');
const form = panel?.querySelector('[data-helper-form]');
const note = panel?.querySelector('[data-helper-note]');
const result = panel?.querySelector('[data-helper-result]');

function draftBox(label, text, rows) {
  const field = el('textarea', { 'aria-label': label, rows });
  field.value = text;
  const copy = el('button', { class: 'wall-btn', type: 'button', onclick: () => copyField(field, copy, 'Copy') }, 'Copy');
  return el('section', { class: 'wall-helper-draft' }, el('header', {}, el('h3', {}, label), copy), field);
}

const show = {
  listing(draft) {
    const use = el('button', { class: 'wall-btn wall-primary', type: 'button', onclick: () => handOver('listing', draft, '/submit?url=' + encodeURIComponent(draft.url)) }, 'Put this in the launch form');
    return [
      el('div', { class: 'wall-helper-card' }, logo(draft),
        el('div', {}, el('b', {}, draft.name), el('p', {}, draft.tagline), el('small', {}, CATEGORY[draft.category]))),
      draft.description && draft.description !== draft.tagline ? el('p', { class: 'wall-helper-text' }, draft.description) : null, use,
    ];
  },
  profile: draft => [
    el('div', { class: 'wall-helper-card' }, logo({ ...draft, name: draft.name || draft.headline }),
      el('div', {}, el('b', {}, draft.name || 'Your name'), el('p', {}, draft.headline))),
    draft.bio ? el('p', { class: 'wall-helper-text' }, draft.bio) : null,
    el('button', { class: 'wall-btn wall-primary', type: 'button', onclick: () => handOver('profile', draft, '/dashboard?tab=profile') }, 'Put this in my profile'),
  ],
  posts: draft => draft.posts.map(post => draftBox(post.place, post.text, 6)),
  title: draft => draft.options.length
    ? draft.options.map((option, index) => draftBox('Option ' + (index + 1), option.title + '\n\n' + option.description, 5))
    : [el('dl', { class: 'wall-helper-check' }, ...[['Title', draft.current.title, 30, 60], ['Description', draft.current.description, 110, 160]].map(([label, text, low, high]) =>
      el('div', {}, el('dt', {}, label), el('dd', {}, text || 'Missing', el('small', {}, !text ? 'Add one: search results show it.'
        : text.length < low ? text.length + ' characters. There is room to say more, up to ' + high + '.'
          : text.length > high ? text.length + ' characters. Search results cut it near ' + high + '.' : text.length + ' characters. Good length.')))))],
};

function logo(draft) {
  const frame = icon(draft.name);
  if (/^data:image\/(png|jpeg|webp|gif|svg\+xml|x-icon|vnd\.microsoft\.icon);base64,/.test(draft.logo || '')) frame.replaceChildren(el('img', { src: draft.logo, alt: '' }));
  return frame;
}

if (panel) {
  const url = form.elements.url;
  const question = form.elements.note;
  const options = form.querySelector('[data-d-options]');
  const go = form.querySelector('[data-helper-go]');
  const tabs = [...panel.querySelectorAll('[data-mode-d]')];
  const drafts = { listing: 'Product listing', profile: 'Maker profile', posts: 'Launch posts', title: 'Search title' };
  const prompts = ['How can I climb for free?', 'Review my homepage', 'Write a launch plan'];
  let task = 'listing';
  let mode = 'Ask';
  let history = '';
  let generation = 0;
  let savedQuestion = '';
  let savedTools = '';
  const choice = (label, onclick) => el('button', { type: 'button', onclick }, label);

  function clearResult() {
    generation++;
    go.disabled = false;
    panel.classList.remove('is-reading');
    note.textContent = '';
    result.hidden = true;
    result.replaceChildren();
  }

  function select(next) {
    if (mode === 'Ask') savedQuestion = question.value;
    if (mode === 'Tools') savedTools = question.value;
    clearResult();
    mode = next;
    for (const tab of tabs) tab.setAttribute('aria-pressed', String(tab.dataset.modeD === mode));
    url.hidden = mode === 'Tools' || mode === 'Rank';
    url.placeholder = mode === 'Draft' ? 'yourproduct.com' : 'Product website (optional)';
    question.hidden = mode === 'Draft' || mode === 'Rank';
    question.value = mode === 'Tools' ? savedTools : savedQuestion;
    question.maxLength = mode === 'Tools' ? 300 : 600;
    question.placeholder = mode === 'Tools' ? 'What do you need a tool for?' : history ? 'Ask a follow-up or request a rewrite…' : 'What are you working on?';
    go.textContent = { Ask: 'Ask D', Draft: 'Create draft', Rank: 'Refresh ranks', Tools: 'Find tools' }[mode];
    options.replaceChildren();
    if (mode === 'Ask') {
      options.append(...prompts.map(prompt => choice(prompt, () => {
        question.value = prompt;
        if (prompt !== prompts[0]) (prompt === prompts[1] && !url.value.trim() ? url : question).focus();
        else form.requestSubmit();
      })));
    } else if (mode === 'Draft') {
      for (const [key, label] of Object.entries(drafts)) {
        const button = choice(label, () => { task = key; select('Draft'); url.focus(); });
        button.setAttribute('aria-pressed', String(key === task));
        options.append(button);
      }
    } else if (mode === 'Rank') {
      options.append(el('p', {}, 'Estimated cost for a new product to pass each all-time rank. Ties favor older listings.'));
      form.requestSubmit();
    }
  }

  function ranks(data) {
    const rows = [];
    for (const target of [10, 5, 3, 1]) {
      const item = data.listings[target - 1];
      if (!item) continue;
      const minimum = Number(item.total_points) + 1;
      if (!Number.isSafeInteger(minimum) || minimum < 1) continue;
      const boost = minimum <= 10 ? 0 : Math.max(10, minimum - 10);
      const link = new URL('/submit?launch=instant', location.origin);
      if (boost) link.searchParams.set('boost', String(boost));
      const field = document.querySelector('#wall-launch-url');
      if (field?.value.trim()) link.searchParams.set('url', field.value.trim());
      const apply = () => {
        const amount = document.querySelector('input[data-amount]');
        if (!amount) { location.assign(link.href); return; }
        panel.close();
        document.querySelector('[data-claim] input[value=instant]').click();
        amount.value = ((10 + boost) / 10).toFixed(2);
        amount.dispatchEvent(new Event('input', { bubbles: true }));
        field.focus();
      };
      rows.push(el('div', { class: 'd-rank' }, el('b', {}, '#' + target),
        el('span', {}, item.name, el('small', {}, minimum + ' pts to pass')),
        boost > 10000 ? 'Above limit' : choice('Use $' + ((10 + boost) / 10).toFixed(2), apply)));
    }
    return rows.length ? rows : [el('p', {}, 'No scores yet. Instant launch starts at $1.')];
  }

  function answer(data, prompt) {
    history = (history + '\nMaker: ' + prompt + '\nD: ' + data.answer).slice(-1000);
    question.value = '';
    question.placeholder = 'Ask a follow-up or request a rewrite…';
    const actions = { rank: 'Rank', tools: 'Tools' };
    const links = { pricing: '/pricing', threads: '/threads' };
    const key = data.action;
    const nodes = [el('p', { class: 'd-answer' }, data.answer)];
    if (Object.hasOwn(drafts, key)) nodes.push(choice(drafts[key], () => { task = key; select('Draft'); }));
    if (Object.hasOwn(actions, key)) nodes.push(choice('Open ' + actions[key], () => select(actions[key])));
    if (Object.hasOwn(links, key)) nodes.push(el('a', { href: links[key] }, 'View ' + key));
    return nodes;
  }

  for (const tab of tabs) tab.onclick = () => select(tab.dataset.modeD);
  form.querySelector('[data-reset-d]').onclick = () => {
    history = savedQuestion = savedTools = question.value = url.value = '';
    task = 'listing';
    select('Ask');
    question.focus();
  };
  url.oninput = () => { history = ''; clearResult(); };
  question.oninput = () => { if (go.disabled) clearResult(); };
  for (const button of document.querySelectorAll('[data-helper-open]')) button.addEventListener('click', () => {
    document.getElementById('wall-mobile-menu')?.hidePopover?.();
    if (!url.value && !history) url.value = document.querySelector('#wall-launch-url')?.value || '';
    if (Object.hasOwn(drafts, button.dataset.helperOpen)) {
      task = button.dataset.helperOpen;
      select('Draft');
    }
    panel.showModal();
    if (!question.hidden) question.focus({ preventScroll: true });
  });
  panel.addEventListener('click', event => { if (event.target === panel) panel.close(); });
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (go.disabled) return;
    const prompt = question.value.trim();
    const site = url.value.trim();
    if ((mode === 'Draft' || (mode === 'Ask' && prompt === prompts[1])) && !site) {
      note.textContent = 'Add your website first.'; url.focus(); return;
    }
    if (!question.hidden && !prompt) { note.textContent = 'Type your question first.'; question.focus(); return; }
    clearResult();
    const request = generation;
    go.disabled = true;
    panel.classList.add('is-reading');
    note.textContent = mode === 'Rank' ? 'Checking The Floor…' : mode === 'Tools' ? 'Searching the directory…' : site ? 'Reading your website…' : 'Thinking…';
    let timer;
    try {
      const local = mode === 'Ask' ? ruleAnswer(prompt) : null;
      const work = local || (mode === 'Rank' ? api('/api/wall?mode=all') : mode === 'Draft' ? askD(task, site)
        : api('/api/helper', { auth: true, body: mode === 'Tools' ? { task: 'tools', note: prompt } : { task: 'coach', note: prompt, history, url: site } }));
      const data = await Promise.race([work, new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error('That took too long. Try again.')), mode === 'Rank' ? 10000 : 55000);
      })]);
      if (request !== generation) return;
      let nodes;
      if (mode === 'Rank') {
        nodes = ranks(data);
        note.textContent = 'Includes the $1 launch. Extra points are purchased separately. Rankings can change.';
      } else if (mode === 'Tools') {
        nodes = data.picks.map(pick => el('a', { href: pick.href, target: '_blank', rel: 'noopener noreferrer' }, pick.name, el('small', {}, pick.why || pick.category)));
        note.textContent = nodes.length ? 'From the Digivated directory' : 'Try a broader search.';
      } else if (mode === 'Ask') {
        nodes = answer(data, prompt);
        note.textContent = data.source || 'D replied';
      } else {
        nodes = show[task](data).filter(Boolean);
        note.textContent = data.ai ? 'AI draft. Review before using.' : 'From your website';
      }
      result.replaceChildren(...nodes);
      result.hidden = false;
      if (panel.open && result.getBoundingClientRect().bottom > panel.getBoundingClientRect().bottom) note.scrollIntoView({ block: 'start' });
    } catch (error) {
      if (request !== generation) return;
      note.textContent = error.status === 401 ? 'Sign in to use D. The rank planner is open to everyone.' : error.message;
      if (error.status === 401) note.append(' ', el('a', { href: '/login?next=' + encodeURIComponent(location.pathname) }, 'Sign in'));
    } finally {
      clearTimeout(timer);
      if (request === generation) { go.disabled = false; panel.classList.remove('is-reading'); }
    }
  });
  select('Ask');
}
