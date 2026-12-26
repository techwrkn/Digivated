// Cookie consent. Google Analytics (the only script that sets cookies) loads only after
// the visitor chooses "Accept". Vercel Web Analytics and the site counters are cookieless.
(() => {
  const KEY = 'digivated:consent:analytics';
  const read = () => { try { return localStorage.getItem(KEY) || ''; } catch { return ''; } };
  const save = value => { try { localStorage.setItem(KEY, value); } catch { /* Storage is optional. */ } };
  const banner = () => document.querySelector('[data-cookie-consent]');
  const hide = () => { const box = banner(); if (box) box.hidden = true; };
  const show = () => { const box = banner(); if (box) box.hidden = false; };

  let analyticsEnabled = false;
  const measurementId = 'G-BRXWQ313J5';
  const privateRoute = () => /^\/(admin|dashboard|login|account|inbox|notifications|saved|emails|email-preferences|checkout)(\/|$)/.test(window.location.pathname || '/');
  function stopAnalytics() {
    analyticsEnabled = false;
    window['ga-disable-' + measurementId] = true;
    if (window.gtag) window.gtag('consent', 'update', { analytics_storage: 'denied', ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied' });
    // Clear GA cookies on this host and parent domain variants.
    try {
      const names = document.cookie.split(';').map(part => part.trim().split('=')[0]).filter(name => name === '_ga' || name.startsWith('_ga_') || name === '_gid' || name === '_gat');
      for (const name of names) for (const domain of ['', '; domain=' + window.location.hostname, '; domain=.' + window.location.hostname]) document.cookie = name + '=; Max-Age=0; path=/' + domain + '; SameSite=Lax';
    } catch { /* Cookie cleanup is best effort. */ }
  }
  function loadAnalytics() {
  // Public GA4 measurement ID. Run only on the public production hostname.
  if (window.location.hostname !== 'digivated.com') return;
  analyticsEnabled = true;
  if (document.querySelector('script[data-digivated-analytics]')) { window['ga-disable-' + measurementId] = false; if (window.gtag) window.gtag('consent', 'update', { analytics_storage: 'granted' }); return; }
  window['ga-disable-' + measurementId] = false;
  window.dataLayer = window.dataLayer || [];
  window.gtag = window.gtag || function () { window.dataLayer.push(arguments); };
  const safeUrl = value => {
    try { const url = new URL(value); return url.origin + url.pathname; }
    catch { return ''; }
  };
  const campaignLocation = () => {
    const url = new URL(window.location.href);
    const location = new URL(url.origin + url.pathname);
    for (const name of ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content']) {
      const value = url.searchParams.get(name);
      if (value && /^[a-z0-9][a-z0-9_.-]{0,79}$/i.test(value)) location.searchParams.set(name, value);
    }
    return location.href;
  };
  window.gtag('js', new Date());
  window.gtag('config', measurementId, {
    send_page_view: !privateRoute(),
    page_location: privateRoute() ? window.location.origin + '/' : campaignLocation(),
    page_referrer: safeUrl(document.referrer),
    allow_google_signals: false,
    allow_ad_personalization_signals: false
  });
  // Keep product events intentionally small and free of account, search, or URL data.
  const events = new Set(['project_open', 'project_site_visit', 'project_feedback_open', 'project_submit',
    'launch_submit', 'signup_complete', 'login_complete', 'checkout_started', 'checkout_success_verified',
    'membership_checkout', 'membership_verified', 'news_category_select', 'news_story_open',
    'news_story_share', 'news_stock_select',
    'creator_post_publish', 'creator_reply_publish', 'ai_referral']);
  const categories = new Set(['all', 'ai-tech', 'markets', 'security', 'indie-building']);
  window.digivatedTrack = (name, details = {}) => {
    if (!analyticsEnabled || !events.has(name)) return;
    const parameters = {};
    if (typeof details.project_category === 'string' && /^[a-zA-Z0-9 &/+.-]{1,40}$/.test(details.project_category))
      parameters.project_category = details.project_category;
    if (categories.has(details.news_category)) parameters.news_category = details.news_category;
    if (details.media_type === 'image' || details.media_type === 'video' || details.media_type === 'text')
      parameters.media_type = details.media_type;
    if (['chatgpt', 'perplexity', 'claude', 'gemini', 'copilot', 'other_ai'].includes(details.ai_source))
      parameters.ai_source = details.ai_source;
    if (typeof details.symbol === 'string' && /^[A-Z][A-Z0-9.-]{0,9}$/.test(details.symbol)) parameters.symbol = details.symbol;
    if (['free_queue', 'instant_launch', 'extra_project', 'active'].includes(details.launch_type)) parameters.launch_type = details.launch_type;
    if (['instant_launch', 'boost', 'membership', 'wallet', 'sponsor', 'other'].includes(details.checkout_type)) parameters.checkout_type = details.checkout_type;
    window.gtag('event', name, parameters);
  };
  document.addEventListener('click', event => {
    const target = event.target instanceof Element ? event.target.closest('a,button') : null;
    if (!target) return;
    if (target.matches('a.membership-checkout')) window.digivatedTrack('membership_checkout');
    const card = target.closest('[data-project]');
    if (!card) return;
    const project_category = card.querySelector('.wall-tile-caption small, .wall-focus-category, .dg-meta > span:first-child')?.textContent?.trim();
    if (target.matches('.wall-card-open, [data-launch-id] h3 a, [data-launch-id] .dg-logo-link')) window.digivatedTrack('project_open', { project_category });
    if (target.matches('.wall-focus-actions a[target="_blank"], [data-launch-id] .dg-visit')) window.digivatedTrack('project_site_visit', { project_category });
    if (target.matches('[data-comment-type="project"]')) window.digivatedTrack('project_feedback_open', { project_category });
  }, { capture: true, passive: true });
  // AI referral measurement, consent gated with the rest of GA. Only the
  // source name is sent, never the referring URL, query, or page path.
  try {
    const host = document.referrer ? new URL(document.referrer).hostname.toLowerCase() : '';
    const utm = new URL(window.location.href).searchParams.get('utm_source') || '';
    const sources = [
      ['chatgpt', /(^|\.)chatgpt\.com$|(^|\.)chat\.openai\.com$/],
      ['perplexity', /(^|\.)perplexity\.ai$/],
      ['claude', /(^|\.)claude\.ai$/],
      ['gemini', /(^|\.)gemini\.google\.com$/],
      ['copilot', /(^|\.)copilot\.microsoft\.com$/],
    ];
    const found = sources.find(([name, pattern]) => pattern.test(host) || utm.toLowerCase() === name);
    if (found) {
      const key = 'digivated:ai-referral:' + found[0];
      let seen = false;
      try { seen = sessionStorage.getItem(key) === '1'; if (!seen) sessionStorage.setItem(key, '1'); } catch { /* Session storage optional. */ }
      if (!seen) window.digivatedTrack('ai_referral', { ai_source: found[0] });
    }
  } catch { /* Referrer parsing is optional. */ }
  const tag = document.createElement('script');
  tag.async = true;
  tag.src = 'https://www.googletagmanager.com/gtag/js?id=' + measurementId;
  tag.dataset.digivatedAnalytics = measurementId;
  tag.onload = () => { tag.dataset.loaded = 'true'; };
  document.head.appendChild(tag);
  }

  function decide(value) {
    save(value);
    hide();
    if (value === 'granted') loadAnalytics();
    else stopAnalytics();
  }

  function wire() {
    const box = banner();
    box?.querySelector('[data-consent-accept]')?.addEventListener('click', () => decide('granted'));
    box?.querySelector('[data-consent-decline]')?.addEventListener('click', () => decide('denied'));
    document.addEventListener('click', event => {
      if (event.target instanceof Element && event.target.closest('[data-cookie-settings]')) { event.preventDefault(); show(); }
    });
    const choice = read();
    if (choice === 'granted') loadAnalytics();
    else if (!choice && !navigator.globalPrivacyControl) show();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wire, { once: true });
  else wire();
})();
