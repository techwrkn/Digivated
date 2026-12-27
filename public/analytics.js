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
    try { if (/(?:^|;\s*)digivated_referral_counted=/.test(document.cookie || '')) document.cookie = 'digivated_referral_counted=; Max-Age=0; path=/; SameSite=Lax'; } catch { /* Marker cleanup is best effort. */ }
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
      const raw = url.searchParams.get(name);
      if (!raw) continue;
      // One naming convention in GA even when a shared link was typed by hand.
      const value = raw.trim().toLowerCase().replace(/[\s-]+/g, '_').replace(/_+/g, '_').replace(/^_+|_+$/g, '');
      if (/^[a-z0-9][a-z0-9_.-]{0,79}$/.test(value)) location.searchParams.set(name, value);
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
    'launch_submit', 'signup_complete', 'login_complete', 'checkout_started', 'purchase',
    'membership_checkout', 'membership_verified', 'news_category_select', 'news_story_open',
    'news_story_share', 'news_stock_select',
    'creator_post_publish', 'creator_reply_publish', 'ai_referral', 'ai_summary_click',
    'review_complete', 'project_feedback_complete', 'badge_verified', 'badge_code_copied',
    'referral_visitor', 'sponsor_click', 'queue_joined', 'launch_live', 'launch_live_seen',
    'boost_used', 'discovery_streak_complete']);
  const categories = new Set(['all', 'ai-tech', 'markets', 'security', 'indie-building']);
  window.digivatedTrack = (name, details = {}) => {
    if (!analyticsEnabled || !events.has(name)) return;
    const parameters = {};
    if (typeof details.project_category === 'string' && /^[a-zA-Z0-9 &/+.-]{1,40}$/.test(details.project_category))
      parameters.project_category = details.project_category;
    if (categories.has(details.news_category)) parameters.news_category = details.news_category;
    if (details.media_type === 'image' || details.media_type === 'video' || details.media_type === 'text')
      parameters.media_type = details.media_type;
    if (['chatgpt', 'perplexity', 'claude', 'gemini', 'grok', 'google_ai_mode', 'copilot', 'other_ai'].includes(details.ai_source))
      parameters.ai_source = details.ai_source;
    if (['home','comparison','product','pricing','trust','guide','directory','page'].includes(details.page_type))
      parameters.page_type = details.page_type;
    if (typeof details.symbol === 'string' && /^[A-Z][A-Z0-9.-]{0,9}$/.test(details.symbol)) parameters.symbol = details.symbol;
    if (['free_queue', 'instant_launch', 'extra_project', 'active'].includes(details.launch_type)) parameters.launch_type = details.launch_type;
    if (['card', 'focus', 'listing', 'directory', 'sponsor_slot', 'sponsor_cta', 'badge_picker', 'product_page'].includes(details.placement)) parameters.placement = details.placement;
    if (['wallet_points', 'paid_points'].includes(details.boost_type)) parameters.boost_type = details.boost_type;
    if (['instant_launch', 'boost', 'wallet_topup', 'always_on_today', 'sponsor_slot', 'streak_freeze', 'membership', 'other'].includes(details.checkout_type)) parameters.checkout_type = details.checkout_type;
    if (name === 'purchase') {
      // Revenue events are validated as a whole or dropped. Only the server
      // verified payload shape is accepted: a checkout UUID transaction, a
      // sane USD value, a fixed offer type, and one fixed item.
      const itemNames = {
        instant_launch: 'Instant Launch',
        extra_project_instant_launch: 'Digivated extra project · Instant Launch',
        boost: 'Leaderboard Boost', wallet_topup: 'Prepaid Point Wallet',
        always_on_today: 'Always on Today', sponsor_slot: 'Sponsor Slot',
        streak_freeze: '7-day Discovery Streak Freeze',
      };
      const item = Array.isArray(details.items) && details.items.length === 1 ? details.items[0] : null;
      const value = details.value;
      const valid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(details.transaction_id || '') &&
        typeof value === 'number' && Number.isFinite(value) && value > 0 && value <= 10000 &&
        Math.abs(value * 100 - Math.round(value * 100)) < 1e-9 &&
        details.currency === 'USD' &&
        ['instant_launch', 'boost', 'wallet_topup', 'always_on_today', 'sponsor_slot', 'streak_freeze'].includes(details.checkout_type) &&
        item && itemNames[item.item_id] === item.item_name &&
        (item.item_id === details.checkout_type || (details.checkout_type === 'instant_launch' && item.item_id === 'extra_project_instant_launch')) &&
        item.price === value && item.quantity === 1;
      if (!valid) return;
      parameters.transaction_id = details.transaction_id.toLowerCase();
      parameters.value = value;
      parameters.currency = 'USD';
      parameters.items = [{ item_id: item.item_id, item_name: item.item_name, price: value, quantity: 1 }];
    }
    window.gtag('event', name, parameters);
  };
  document.addEventListener('click', event => {
    const target = event.target instanceof Element ? event.target.closest('a,button') : null;
    if (!target) return;
    if (target.matches('[data-ai-summary]')) window.digivatedTrack('ai_summary_click', { ai_source: target.dataset.aiService, page_type: target.dataset.aiPageType });
    if (target.matches('a.membership-checkout')) window.digivatedTrack('membership_checkout');
    if (target.matches('.wall-sponsor-slot')) window.digivatedTrack('sponsor_click', { placement: 'sponsor_slot' });
    if (target.matches('[data-sponsor]')) window.digivatedTrack('sponsor_click', { placement: 'sponsor_cta' });
    const card = target.closest('[data-project]');
    if (!card && target.matches('.wall-focus-actions a[target="_blank"]')) {
      window.digivatedTrack('project_site_visit', { placement: 'focus' });
      return;
    }
    if (target.matches('.dg-dir-visit')) {
      const project_category = card?.querySelector('.wall-tile-caption small, .wall-focus-category, .dg-meta > span:first-child')?.textContent?.trim();
      window.digivatedTrack('project_site_visit', { project_category, placement: 'directory' });
      return;
    }
    if (!card) return;
    const project_category = card.querySelector('.wall-tile-caption small, .wall-focus-category, .dg-meta > span:first-child')?.textContent?.trim();
    if (target.matches('.wall-card-open, [data-launch-id] h3 a, [data-launch-id] .dg-logo-link')) window.digivatedTrack('project_open', { project_category });
    if (target.matches('.wall-focus-actions a[target="_blank"], [data-launch-id] .dg-visit')) {
      window.digivatedTrack('project_site_visit', {
        project_category,
        placement: target.matches('.wall-focus-actions a[target="_blank"]') ? 'focus' : 'card',
      });
    }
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
  // The referral endpoint sets a short lived, code free marker only when a
  // unique referral visitor was counted. It becomes a GA event only after
  // analytics consent, then the marker is cleared. No slug or code is sent.
  try {
    if (/(?:^|;\s*)digivated_referral_counted=1(?:;|$)/.test(document.cookie || '')) {
      document.cookie = 'digivated_referral_counted=; Max-Age=0; path=/; SameSite=Lax';
      window.digivatedTrack('referral_visitor');
    }
  } catch { /* Referral marker is optional. */ }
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
