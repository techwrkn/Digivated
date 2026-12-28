// Runs inside the chat. It asks the chat for the tool's answer, draws it, and opens links through the chat.
// Everything is set as text, so words written by other people can never become part of the page.
(() => {
  const root = document.documentElement, app = document.getElementById('app'), view = root.dataset.view;
  let host = {}, can = {};

  /* ---------- Talking to the chat ---------- */

  const waiting = new Map();
  let last = 0;
  const post = message => parent.postMessage({ jsonrpc: '2.0', ...message }, '*');
  const ask = (method, params) => new Promise((resolve, reject) => { const id = ++last; waiting.set(id, { resolve, reject }); post({ id, method, params }); });
  const HEARD = {
    'ui/notifications/tool-result': params => show(params),
    'ui/notifications/tool-cancelled': () => note('This was stopped before it finished.'),
    'ui/notifications/host-context-changed': params => dress(params),
  };
  addEventListener('message', event => {
    const message = event.data;
    if (event.source !== parent || message?.jsonrpc !== '2.0') return;
    if (!message.method) {
      const wait = waiting.get(message.id);
      waiting.delete(message.id);
      return message.error ? wait?.reject(new Error(message.error.message)) : wait?.resolve(message.result);
    }
    HEARD[message.method]?.(message.params || {});
    if (message.id !== undefined) post(['ping', 'ui/resource-teardown'].includes(message.method) ? { id: message.id, result: {} } : { id: message.id, error: { code: -32601, message: 'Method not found' } });
  });
  function dress(context = {}) {
    host = { ...host, ...context };
    root.dataset.theme = host.theme || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
    for (const [name, value] of Object.entries(context.styles?.variables || {})) if (/^--[\w-]+$/.test(name) && value) root.style.setProperty(name, value);
    const fonts = context.styles?.css?.fonts;
    if (fonts && !document.getElementById('fonts')) document.head.append(h('style', { id: 'fonts' }, fonts));
    const edge = context.safeAreaInsets;
    if (edge) document.body.style.padding = ['top', 'right', 'bottom', 'left'].map(side => 18 + (Number(edge[side]) || 0) + 'px').join(' ');
  }
  async function visit(url) {
    if (!/^https:\/\//.test(url || '')) return;
    if (can.openLinks) {
      const answer = await ask('ui/open-link', { url }).catch(() => ({ isError: true }));
      if (!answer?.isError) return;
    } else {
      const tab = window.open(url, '_blank');
      if (tab) return void (tab.opener = null);
    }
    note('The chat did not open this address. Copy it instead: ' + url, true);
  }

  /* ---------- Small parts ---------- */

  function h(tag, set, ...kids) {
    const node = document.createElement(tag);
    for (const [name, value] of Object.entries(set || {})) {
      if (value === undefined || value === null || value === false) continue;
      if (name.startsWith('on')) node.addEventListener(name.slice(2), value);
      else node.setAttribute(name, value === true ? '' : value);
    }
    node.append(...kids.flat(3).filter(kid => kid instanceof Node || kid === 0 || kid).map(kid => kid instanceof Node ? kid : String(kid)));
    return node;
  }
  const language = () => { try { return Intl.getCanonicalLocales(host.locale)[0]; } catch { return undefined; } };
  const number = value => Number(value || 0).toLocaleString(language(), { maximumFractionDigits: 1 });
  const money = value => Number(value).toLocaleString(language(), { style: 'currency', currency: 'USD', minimumFractionDigits: Number.isInteger(Number(value)) ? 0 : 2 });
  const date = value => value ? new Date(value.length === 10 ? value + 'T00:00:00Z' : value).toLocaleDateString(language(), { timeZone: 'UTC', month: 'short', day: 'numeric' }) : '';
  const many = (value, word) => `${number(value)} ${word}${Number(value) === 1 ? '' : 's'}`;
  const CATEGORY = { ai: 'AI', 'developer-tools': 'Developer tools', productivity: 'Productivity', design: 'Design', marketing: 'Marketing', business: 'Business', other: 'Other' };

  function logo(item, big) {
    const size = 'logo' + (big ? ' big' : ''), letter = () => h('span', { class: size, 'aria-hidden': 'true' }, (item.name || '?').trim().charAt(0).toUpperCase());
    if (!/^https:\/\//.test(item.logo_url || '')) return letter();
    const image = h('img', { class: size, src: item.logo_url, alt: '', width: big ? 56 : 44, height: big ? 56 : 44, loading: 'lazy', referrerpolicy: 'no-referrer' });
    image.addEventListener('error', () => image.replaceWith(letter()));
    return image;
  }
  const row = (item, { lead, value, unit, line = item.tagline }) => h('a', { class: 'row' + (lead === undefined ? ' plain' : ''), href: item.page_url, onclick: event => { event.preventDefault(); visit(item.page_url); } },
    lead !== undefined && h('span', { class: 'lead' }, lead), logo(item), h('span', { class: 'who' }, h('strong', { class: 'line' }, item.name), h('span', { class: 'lines soft small' }, line)),
    value !== undefined && h('span', { class: 'value' }, value, h('span', { class: 'soft small' }, unit)));
  const head = (title, line) => h('header', null, h('h1', null, title), line && h('p', { class: 'soft' }, line));
  const go = (label, url) => h('button', { class: 'go', type: 'button', onclick: () => visit(url) }, label);
  const quiet = (label, url) => h('button', { class: 'quiet', type: 'button', onclick: () => visit(url) }, label);
  const actions = (...kids) => h('div', { class: 'actions' }, kids);
  const figures = list => h('dl', { class: 'figures' }, list.map(([name, value, more]) => h('div', null, h('dt', null, name), h('dd', null, value, more && h('small', null, more)))));
  const facts = list => h('dl', { class: 'order' }, list.filter(([, value]) => value).map(([name, value, kind]) => h('div', { class: kind }, h('dt', null, name), h('dd', null, value))));
  function bars(list) {
    const most = Math.max(...list.map(([, value]) => value), 1);
    return h('dl', { class: 'bars' }, list.map(([name, value]) => h('div', null, h('dt', null, name), h('dd', { 'aria-hidden': 'true' }, h('i', { style: `width:${Math.max(0, value / most * 100)}%` })), h('dd', null, number(value)))));
  }

  /** Visits for each day, as columns. Pointing at a day, or the arrow keys, says its number. */
  function columns(days) {
    const most = Math.max(...days.map(day => day.visits), 1), marks = days.map(day => h('i', { style: `height:${day.visits / most * 88}%` })), tip = h('div', { class: 'tip' });
    const plot = h('div', { class: 'plot', tabindex: '0', role: 'img', 'aria-label': `Visits for each day from ${date(days[0].date)} to ${date(days.at(-1).date)}. The busiest day had ${number(most)}.` },
      h('div', { class: 'top-line', 'aria-hidden': 'true' }, number(most)), h('div', { class: 'columns', 'aria-hidden': 'true' }, marks), h('div', { class: 'days', 'aria-hidden': 'true' }, h('span', null, date(days[0].date)), h('span', null, date(days.at(-1).date))), tip);
    let at = -1;
    const point = index => {
      at = Math.max(0, Math.min(days.length - 1, index));
      marks.forEach((mark, position) => mark.classList.toggle('now', position === at));
      tip.replaceChildren(h('b', null, many(days[at].visits, 'visit')), ' on ' + date(days[at].date));
      plot.classList.add('on');
      const wide = plot.clientWidth, middle = (at + .5) / days.length * wide;
      tip.style.left = Math.max(0, Math.min(wide - tip.offsetWidth, middle - tip.offsetWidth / 2)) + 'px';
    };
    const leave = () => { at = -1; plot.classList.remove('on'); };
    const under = event => { const box = plot.getBoundingClientRect(); point(Math.floor((event.clientX - box.left) / box.width * days.length)); };
    plot.addEventListener('pointermove', under);
    plot.addEventListener('pointerdown', under);
    plot.addEventListener('pointerleave', leave);
    plot.addEventListener('blur', leave);
    plot.addEventListener('keydown', event => {
      const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
      if (step) { event.preventDefault(); point(at < 0 ? days.length - 1 : at + step); } else if (event.key === 'Escape') leave();
    });
    return [plot, h('div', { class: 'hidden' }, h('table', null, h('caption', null, 'Visits for each day'), h('tbody', null, days.map(day => h('tr', null, h('th', { scope: 'row' }, date(day.date)), h('td', null, number(day.visits)))))))];
  }
  const compared = (now, before, days) => now === before ? `The same as the ${days} days before` : `${number(Math.abs(now - before))} ${now > before ? 'more' : 'fewer'} than the ${days} days before`;

  /* ---------- One drawing for each kind of answer ---------- */

  const DRAW = {
    leaderboard(data) {
      const now = data.board === 'today', where = data.category ? ' in ' + CATEGORY[data.category] : '';
      if (!data.products.length) return [head(now ? 'Nothing on today’s board yet' : 'Nothing here yet', now ? 'Points gained since midnight UTC show up here.' : ''), actions(quiet('Open the leaderboard', 'https://digivated.com/'))];
      return [
        head((now ? 'Today on The Floor' : 'The Floor, all-time') + where, now ? 'By points gained since midnight UTC' : 'By every active point'),
        h('div', { class: 'list' }, data.products.map(item => row(item, { lead: item.position, value: number(now ? item.points_today : item.points), unit: now ? 'today' : 'points' }))),
        actions(quiet(data.total > data.products.length ? `See all ${number(data.total)} on Digivated` : 'Open the leaderboard', 'https://digivated.com/')),
      ];
    },
    products(data) {
      if (!data.products.length) return [head('No matching products', 'Try fewer or different words.'), actions(quiet('Browse every product', 'https://digivated.com/products'))];
      return [
        head('Products on Digivated', data.total > data.products.length ? `${number(data.products.length)} of ${many(data.total, 'product')}` : many(data.total, 'product')),
        h('div', { class: 'list' }, data.products.map(item => row(item, { value: number(item.points), unit: 'points' }))),
        actions(quiet('Browse every product', 'https://digivated.com/products')),
      ];
    },
    product(data) {
      const from = data.points_by_source, sources = [['Launch and bought', from.launch_and_bought], ['Daily plan', from.daily_plan], ['Badge', from.badge], ['Earned', from.earned]].filter(([, value]) => value > 0);
      return [
        h('div', { class: 'top' }, logo(data, true), head(data.name, data.tagline)),
        figures([['Rank', number(data.rank)], ['Points', number(data.points), data.points_today ? number(data.points_today) + ' today' : ''], ['Upvotes', number(data.upvotes)], ...(data.rating ? [['Rating', data.rating.average + ' of 5', many(data.rating.count, 'review')]] : [])]),
        data.description && h('p', { class: 'copy short' }, data.description),
        sources.length > 1 && [h('h2', null, 'Where the points come from'), bars(sources)],
        data.reviews.length > 0 && [h('h2', null, 'What makers say'), data.reviews.slice(0, 2).map(review => h('blockquote', null, h('p', { class: 'copy short', style: 'margin-top:0' }, review.text), h('p', { class: 'soft small' }, `${review.author || 'A maker'}, ${review.rating} of 5`)))],
        actions(go('Visit website', data.visit_url), quiet('See it on Digivated', data.page_url)),
      ];
    },
    climb(data) {
      const who = data.product ? data.product.name : 'A new launch', page = data.product?.page_url || 'https://digivated.com/submit';
      if (data.already_there) return [head(`${who} already holds rank ${number(data.target_rank)} or better`, data.product ? `It stands at rank ${number(data.product.rank)} with ${many(data.product.points, 'point')}.` : ''), actions(quiet('See it on Digivated', page))];
      return [
        head(`${who} to rank ${number(data.target_rank)}`, data.held_by ? `${data.held_by.name} holds it with ${many(data.held_by.points, 'point')}.` : ''),
        figures([['Points needed', number(data.points_needed)], ['If bought', money(data.cost_usd)]]),
        h('h2', null, 'Ways to get there'),
        h('div', { class: 'list', style: 'margin-top:4px' }, data.ways.map(way => h('div', { class: 'row words' }, h('span', null, h('strong', null, way.way), h('span', { class: 'soft small' }, way.note)), h('span', { class: 'value' }, way.points ? '+' + number(way.points) : '', h('span', { class: 'soft small' }, way.cost_usd ? money(way.cost_usd) : 'Free'))))),
        actions(quiet(data.product ? 'See it on Digivated' : 'Launch a product', page)),
      ];
    },
    'my-products'(data) {
      if (!data.products.length) return [head('No products yet', 'Send your website’s address in the chat to draft the first one.')];
      const state = item => item.status === 'live' ? (item.rank ? 'Live at rank ' + number(item.rank) : 'Live') : item.status === 'in_queue' ? `In the queue, live on ${date(item.goes_live_on)}` : 'Waiting for payment';
      return [
        head(data.products.length === 1 ? 'Your product' : 'Your products'),
        h('div', { class: 'list' }, data.products.map(item => [row(item, { value: number(item.points), unit: item.points_today ? `${number(item.points_today)} today` : 'points', line: state(item) + (item.status === 'live' ? `, ${many(item.clicks_to_website, 'visit')}` : '') }), h('p', { class: 'soft small', style: 'padding:0 0 12px 56px' }, item.next_step)])),
        actions(quiet('Open your dashboard', 'https://digivated.com/dashboard')),
      ];
    },
    stats(data) {
      const days = data.visits.by_day.length;
      return [
        head(data.product.name, `The last ${days} days, ${date(data.from)} to ${date(data.to)}`),
        figures([['Visits', number(data.visits.total), compared(data.visits.total, data.visits.previous_total, days)], ['Points gained', number(data.points.gained), compared(data.points.gained, data.points.previous_gained, days)], ['Rank now', data.now.rank ? number(data.now.rank) : 'None', many(data.now.points, 'point')]]),
        h('h2', null, 'Visits for each day'),
        data.visits.total ? columns(data.visits.by_day) : h('p', { class: 'soft' }, 'No visits in this time yet.'),
        data.points.by_source.length > 0 && [h('h2', null, 'Where the points came from'), bars(data.points.by_source.map(item => [item.source.charAt(0).toUpperCase() + item.source.slice(1), item.points]))],
        actions(quiet('Open your dashboard', 'https://digivated.com/dashboard')),
      ];
    },
    launch(data) {
      const item = data.product, pay = data.checkout;
      const [title, line] = {
        preview: ['How it will look', 'Nothing is submitted yet.'],
        in_queue: ['It’s in the queue', pay ? `Its free place is saved. Pay ${money(pay.price_usd)} to go live today instead.` : 'Its free place is saved.'],
        live: ['It’s live', pay ? 'Instant Launch keeps it up for good and adds 10 points.' : 'People can find it and upvote it now.'],
        waiting_for_payment: ['One step left', pay ? 'It goes live as soon as Stripe confirms the payment.' : data.next_step],
      }[data.status];
      const submit = h('button', { class: 'go', type: 'button', onclick: async () => {
        submit.disabled = true;
        const answer = await ask('ui/message', { role: 'user', content: [{ type: 'text', text: `This looks right. Submit ${item.name} to Digivated.` }] }).catch(() => ({ isError: true }));
        if (answer?.isError) { submit.disabled = false; note('Say “submit it” in the chat to send it.', true); }
      } }, 'Submit it');
      return [
        head(title, line),
        h('div', { class: 'top', style: 'margin-top:16px' }, logo(item, true), h('div', null, h('strong', null, item.name), h('p', null, item.tagline))),
        item.description && h('p', { class: 'copy short' }, item.description),
        facts([['Category', CATEGORY[item.category] || item.category], ['Website', (item.website_url || '').replace(/^https?:\/\//, '').replace(/\/$/, '')], ['Goes live', data.goes_live_on && date(data.goes_live_on) + ', just after midnight UTC'], ['Price', pay && money(pay.price_usd) + ' once']]),
        pay ? [actions(go('Open payment page', pay.url)), h('p', { class: 'soft small', style: 'margin-top:10px' }, 'You pay on Stripe. Nothing is charged before that.')]
          : data.status === 'preview' ? can.message ? actions(submit) : h('p', { class: 'soft', style: 'margin-top:14px' }, 'Say “submit it” in the chat when you’re happy with it.')
            : actions(quiet(data.status === 'live' ? 'See it on Digivated' : 'Open your dashboard', data.status === 'live' ? data.page_url : 'https://digivated.com/dashboard')),
      ];
    },
    checkout(data) {
      const name = { instant_launch: 'Instant Launch', boost: many(data.points, 'point'), wallet_topup: many(data.points, 'wallet point'), always_on_today: 'Always on Today', sponsor_slot: 'Sponsor spot', streak_freeze: 'Streak freeze' }[data.item] || 'Digivated';
      return [
        head(name, data.you_get),
        facts([['For', data.product?.name], ['Billed', { once: 'Once', weekly: 'Every week until you cancel', monthly: 'Every month until you cancel' }[data.billing]], ['Total', money(data.price_usd), 'total']]),
        actions(go('Open payment page', data.url)),
        h('p', { class: 'soft small', style: 'margin-top:10px' }, 'You pay on Stripe. Nothing is charged before that.'),
      ];
    },
  };

  /* ---------- Showing it ---------- */

  function note(text, under) {
    const line = h('p', { class: 'soft', role: 'status', style: under ? 'margin-top:12px' : '' }, text);
    if (!under) return app.replaceChildren(line);
    app.querySelector('[role=status]')?.remove();
    app.append(line);
  }
  function show(result) {
    const said = result.content?.find(part => part.type === 'text')?.text || '';
    // The rest of an error's text is advice for the assistant.
    if (result.isError) return note(result._meta?.['digivated/error']?.message || said || 'That did not work. Try again in a minute.');
    let data = result.structuredContent;
    if (!data) { try { data = JSON.parse(said); } catch { return note(said); } }
    try { app.replaceChildren(...DRAW[view](data).flat(3).filter(Boolean)); } catch { note('This answer could not be drawn here. It is in the chat above.'); }
  }

  dress();
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => dress());
  let tall = 0;
  new ResizeObserver(() => {
    const height = Math.ceil(document.body.getBoundingClientRect().height);
    if (height && height !== tall) post({ method: 'ui/notifications/size-changed', params: { height: tall = height } });
  }).observe(document.body);
  ask('ui/initialize', { appInfo: { name: 'Digivated', version: '1.0.0' }, appCapabilities: { availableDisplayModes: ['inline'] }, protocolVersion: '2026-01-26' }).then(answer => {
    can = answer?.hostCapabilities || {};
    dress(answer?.hostContext);
    post({ method: 'ui/notifications/initialized' });
  }).catch(() => note('This chat could not show the card.'));
})();
