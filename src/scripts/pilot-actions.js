import { api, el } from './v2-common.js';
import { readiness } from '../lib/pilot-readiness.mjs';

const steps = {
  '/submit': [['#submit-url', 'Enter your website. Choose Fill it in to draft the listing.'], ['#submit-form [name=name]', 'Review the name, category and tagline.'], ['[data-logo-input]', 'Check the logo, then choose free or paid before submitting.']],
  '/dashboard?tab=profile': [['#creator-profile-form [data-profile-url]', 'Paste a link and choose Write it.'], ['#creator-profile-form [name=name]', 'Review your display name, handle and photo.'], ['#creator-profile-form [name=bio]', 'Check your bio and public links before saving.']],
  '/dashboard?tab=analytics': [['#analytics-result', 'Compare visits and clicks, then ask Pilot for a daily plan.']],
  '/community': [['[data-hub-search]', 'Search for a topic or creator.'], ['[data-hub-tab=makers]', 'Switch to Makers to see public profiles.']],
  '/pricing': [['#price-free', 'Start here for the free listing terms.'], ['#price-instant', 'Compare an instant launch.'], ['#price-points', 'Check point pricing before buying.']],
  '/tools': [['[data-catalog]', 'Choose a tool to open its workspace.']],
};
const GUIDE = 'digivated:pilot:guide';

export function guideLink(href, label, close) {
  return el('a', { href, onclick: event => {
    if (!Object.hasOwn(steps, href) || event.ctrlKey || event.metaKey) return;
    if (location.pathname.replace(/\/$/, '') + location.search === href && !location.hash) {
      event.preventDefault();
      close();
      startGuide(href);
    } else {
      try { sessionStorage.setItem(GUIDE, href); } catch { /* Navigation still works. */ }
    }
  } }, label);
}

let stopGuide;
function startGuide(path) {
  stopGuide?.();
  const queue = [...steps[path]];
  let current, timer;
  const message = el('span', { role: 'status' });
  const next = el('button', { type: 'button', class: 'wall-text-btn' }, 'Next');
  const bar = el('aside', { class: 'pilot-guide', 'aria-label': 'Pilot walkthrough' }, message, next,
    el('button', { type: 'button', class: 'wall-text-btn', onclick: () => stopGuide() }, 'Close'));
  document.body.append(bar);
  stopGuide = () => { clearTimeout(timer); current?.classList.remove('pilot-target'); bar.remove(); };
  function advance() {
    clearTimeout(timer);
    current?.classList.remove('pilot-target');
    if (!queue.length) return stopGuide();
    const [selector, hint] = queue.shift();
    next.textContent = queue.length ? 'Next' : 'Done';
    const until = Date.now() + 6000;
    function locate() {
      current = document.querySelector(selector);
      if (!current?.getClientRects().length) {
        message.textContent = 'Waiting for this section to open…';
        if (Date.now() < until) timer = setTimeout(locate, 180);
        else message.textContent = 'This section is unavailable. Check that you’re signed in.';
        return;
      }
      current.classList.add('pilot-target');
      current.scrollIntoView({ block: 'center' });
      message.textContent = hint;
    }
    locate();
  }
  next.onclick = advance;
  advance();
}

export function actions(panel, ask) {
  try {
    const path = sessionStorage.getItem(GUIDE);
    sessionStorage.removeItem(GUIDE);
    if (Object.hasOwn(steps, path) && location.pathname.replace(/\/$/, '') + location.search === path) startGuide(path);
  } catch { /* Storage is optional. */ }
  const toggle = panel.querySelector('[data-d-actions]');
  const section = panel.querySelector('[data-d-jobs]');
  const log = panel.querySelector('[data-d-log]');
  const close = () => panel.close();
  const show = on => {
    section.hidden = !on;
    log.hidden = on;
    panel.querySelector('[data-d-down]').hidden = on || log.scrollHeight - log.scrollTop - log.clientHeight < 90;
    toggle.setAttribute('aria-expanded', String(on));
    toggle.textContent = on ? 'Chat' : 'Actions';
  };
  toggle.onclick = () => show(section.hidden);
  const task = (title, prompt) => el('button', { type: 'button', class: 'wall-text-btn', onclick: () => {
    show(false);
    ask(prompt);
  } }, title);
  const product = el('select', { name: 'product', 'aria-label': 'Preferred product' });
  const goal = el('input', { maxlength: 180, placeholder: 'Reach the top 10 without spending' });
  const interests = el('input', { maxlength: 180, placeholder: 'Design, accessibility, developer tools' });
  const notice = el('p', { role: 'status' });
  const settings = el('form', { hidden: true }, el('h3', {}, 'Remember for future chats'),
    el('label', {}, 'Product', product), el('label', {}, 'Goal and preferences', goal), el('label', {}, 'Interests', interests),
    el('p', {}, 'Saved for this account on this device and shared with Pilot when you ask.'),
    el('button', { class: 'wall-text-btn', type: 'submit' }, 'Save preferences'), ' ',
    el('button', { class: 'wall-text-btn', type: 'button', onclick: () => save(true) }, 'Forget'), notice);
  section.append(el('h3', {}, 'Do it for me'),
    task('Prepare a complete launch kit', 'Prepare my launch kit.'),
    task('Finish my profile', 'Complete my creator profile from my verified details.'),
    task('Optimize all listings', 'Optimize all my listings.'),
    task('Plan today’s work', 'What should I do today? Check my launch readiness, traffic and rank.'),
    task('Create a campaign', 'Create a marketing campaign for my product, including outreach email and social posts.'),
    task('Find collaborators', 'Find creators and discover products and discussions matching my interests.'),
    el('h3', {}, 'Walk me through it'),
    ...Object.keys(steps).map((path, i) => guideLink(path, ['Submit a product', 'Edit my profile', 'Understand analytics', 'Explore Community', 'Compare prices', 'Use free tools'][i], close)), settings);
  let key, preference = {};
  function save(clear) {
    try {
      const next = clear ? {} : { product: product.value, goal: goal.value.trim(), interests: interests.value.trim() };
      if (clear) localStorage.removeItem(key);
      else localStorage.setItem(key, JSON.stringify(next));
      preference = next;
      if (clear) product.value = goal.value = interests.value = '';
      notice.textContent = clear ? 'Preferences removed.' : 'Saved for your next question.';
    } catch { notice.textContent = 'This browser blocked storage.'; }
  }
  settings.onsubmit = event => { event.preventDefault(); save(false); };
  const suggestion = panel.querySelector('[data-d-suggestion]');
  async function load(id) {
    section.querySelector('[data-tip]')?.remove();
    notice.textContent = goal.value = interests.value = '';
    suggestion.replaceChildren();
    product.replaceChildren();
    settings.hidden = true;
    if (!id) { key = null; preference = {}; return; }
    const target = 'digivated:pilot:preferences:' + id;

    key = target;
    preference = {};
    try { preference = JSON.parse(localStorage.getItem(key)) || {}; } catch { /* Start fresh. */ }
    goal.value = preference.goal || '';
    interests.value = preference.interests || '';
    const [account, maker] = await Promise.all(['/api/wall?view=account', '/api/creator-profile'].map(path => api(path, { auth: true }).catch(() => null)));
    if (key !== target) return;
    const listings = account?.listings || [];
    product.replaceChildren(el('option', { value: '' }, 'Choose automatically'), ...listings.map(p => el('option', { value: p.slug }, p.name)));
    product.value = preference.product || '';
    settings.hidden = false;
    const item = listings.find(p => p.slug === preference.product) || listings[0];
    const profile = maker?.profile;
    const missing = maker && [['name', 'name'], ['handle', 'handle'], ['hasLogo', 'photo'], ['bio', 'bio']].filter(([k]) => !profile?.[k]).map(([, label]) => label);
    const report = item && readiness({ ...item, category: item.category_slug, has_logo: item.logo_url });
    const tip = missing?.length ? task('Complete your profile — missing ' + missing.join(', '), 'Complete my creator profile.')
      : item ? task(item.name + ' — ' + report.score + '% complete. ' + (report.missing[0] || 'See today’s growth plan'), 'What should I do today? Check my launch readiness and rank for ' + item.name + '.')
      : account ? task('Start your first launch with one link', 'Prepare my launch kit.') : null;
    suggestion.replaceChildren(...(tip ? [tip] : []));
    if (tip) section.prepend(el('div', { 'data-tip': '', class: 'pilot-suggestion' },
      el('button', { type: 'button', class: 'wall-text-btn', onclick: () => tip.click() }, tip.textContent)));
  }
  return { show, load, preference: () => preference };
}
