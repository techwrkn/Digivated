// The conversation with Pilot. The server (server/agent.mjs) streams what it is looking at, finished
// pieces as cards, then the answer. Saving, posting and paying always start with a click here.
import { accountConnection } from './account-session.js';
import { api, copyField, el } from './v2-common.js';
import { handOver } from './helper.js';
import { actions, guideLink } from './pilot-actions.js';
import { launchCard } from './pilot-launch.js';
import { richText } from './rich-text.js';

const KEEP = 'digivated:pilot:v2', WIDE = 'digivated:pilot-wide';
const CATEGORY = { ai: 'AI', 'developer-tools': 'Developer tools', productivity: 'Productivity', design: 'Design', marketing: 'Marketing', business: 'Business', other: 'Other' };
const panel = document.querySelector('[data-helper]');

const icon = path => { const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); for (const [key, value] of Object.entries({ viewBox: '0 0 24 24', width: 18, height: 18, fill: 'none', stroke: 'currentColor', 'stroke-width': 1.75, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' })) svg.setAttribute(key, value); const shape = document.createElementNS(svg.namespaceURI, 'path'); shape.setAttribute('d', path); svg.append(shape); return svg; };
const COPY = 'M9 9h10v10H9zM5 15V5h10', DONE = 'm5 12.5 4.5 4.5L19 7.5', AGAIN = 'M19 12a7 7 0 1 1-2.05-4.95L19 9M19 4.5V9h-4.5', REMOVE = 'm7 7 10 10M17 7 7 17', CHEVRON = 'm7 10 5 5 5-5';
const PROMPTS = {
  clicks: ['Explain click points', 'Why did clicks not add points?', 'M4 4l6 16 2-7 7-2zM14 14l6 6'],
  badge: ['Set up my badge', 'Walk me through installing my badge.', 'M12 3l8 3v6q0 5-8 9-8-4-8-9V6zM9 12l2 2 4-4'],
  queue: ['Check the free queue', 'How does the free queue work and where can I check availability?', 'M4 5h16v16H4zM4 10h16M8 3v4M16 3v4'],
  archive: ['Explore past rankings', 'How does the daily archive work?', 'M4 4h16v5H4zM6 9v11h12V9M10 13h4'],
  kit: ['Prepare a launch kit', 'Prepare my launch kit.', 'M3 6h18v15H3zM8 6V3h8v3M3 12h18'],
  people: ['Find collaborators', 'Find creators and discover products and discussions matching my interests.', 'M4 20v-3a6 6 0 0112 0v3M14 6a4 4 0 11-8 0 4 4 0 018 0'],
  daily: ['What should I do today?', 'What should I do today? Check my traffic and launch readiness.', 'M4 5h16v16H4zM4 10h16M8 3v4M16 3v4'],
  tools: ['Find the right tool', 'Find tools for my launch and explain how to use the one on this page.', 'M3 4h18v16H3zM9 4v16'],
  price: ['Compare launch costs', 'Compare free and instant launch pricing and recommend the cheapest fit for my goal.', 'M4 6h16v12H4zM4 10h16'],
  grow: ['Grow my rank', 'Look at how my product is doing and plan my next seven days.', 'M4 18l6-6 4 4 6-9M20 7h-4.5M20 7v4.5'],
  site: ['Review my website', 'Review my website like a first-time visitor. Tell me what to fix first.', 'M4 6h16v12H4zM4 10h16'],
  posts: ['Write launch posts', 'Write launch posts for X, LinkedIn and Reddit about my product.', 'M5 19h14M7 15l.8-3.2L15.5 4 18 6.5l-7.7 7.7z'],
  listing: ['Improve my listing', 'Rewrite my tagline and description from my website.', 'M5 6h14M5 11h14M5 16h8'],
  free: ['Climb for free', 'How do I climb without paying?', 'M12 19V6M6 12l6-6 6 6'],
  profile: ['Fill in my profile', 'Help me complete my creator profile using my verified details and website.', 'M5 21v-3a7 7 0 0114 0v3M16 6a4 4 0 11-8 0 4 4 0 018 0'],
  launch: ['Submit my product', 'Read my website and fill in the launch form.', 'M5 5h14v14H5zM9 12h6M12 9v6'],
  plan: ['Free or $1 launch?', 'Should I use the free queue or an Instant Launch?', 'M12 4v16M5 8h14M5 8l-2 6h4zM19 8l-2 6h4z'],
  thread: ['Draft a thread', 'Draft a thread asking for feedback on my product.', 'M5 5h14v10H11l-4 4v-4H5z'],
  talk: ['What’s being discussed?', 'What are makers talking about right now?', 'M4 6h12v8H9l-3 3v-3H4zM19 10v7h-2v2.5L14.5 17H12'],
  compare: ['Compare with mine', 'How far is my product from this one, and what does it do better?', 'M7 19V9M12 19V5M17 19v-7'],
};

function start() {
  const find = name => panel.querySelector('[data-d-' + name + ']');
  const form = find('form'), box = form.elements.ask, log = find('log'), list = find('turns'), status = find('status'), send = find('send');
  const jobs = actions(panel, prompt => {
    if (running) { box.value = prompt; grow(box); ready(); }
    else void ask(prompt);
  });
  let chats = [], chat = null, turns = [], running = null, followLatest = false, owner;

  /* ---------- Kept on this device, so a page change or a new day never loses a chat ---------- */
  const keep = () => {
    if (owner === undefined) return;
    if (chat && turns.length) { chat.turns = turns.slice(-40); chat.at = Date.now(); chats = [chat, ...chats.filter(item => item !== chat)].slice(0, 20); }
    try { localStorage.setItem(KEEP, JSON.stringify({ owner, open: chat?.id || '', chats })); } catch { /* It still works for this page. */ }
  };
  const title = text => { const line = text.replace(/\s+/g, ' ').trim(); return line.length > 46 ? line.slice(0, 45).replace(/\s+\S*$/, '') + '…' : line; };
  function switchOwner(id) {
    if (id === owner) return;
    halt();
    owner = id;
    find('search').value = '';
    chats = [];
    chat = null;
    turns = [];
    box.value = '';
    list.replaceChildren();
    find('history').replaceChildren();
    status.textContent = '';
    menu(false);
    void jobs.load(id);
    try {
      const kept = JSON.parse(localStorage.getItem(KEEP));
      // Older histories have no owner. Never attribute one to the next person signing in.
      if (!kept || kept.owner !== owner) return;
      chats = (Array.isArray(kept?.chats) ? kept.chats : []).filter(item => item && Array.isArray(item.turns)).map(item => ({ ...item, title: String(item.title || 'Chat'), turns: item.turns.filter(turn => turn && ['maker', 'd'].includes(turn.role)) }));
      // A chat left open today carries on. An older one waits in the list.
      chat = chats.find(item => item.id === kept.open && Date.now() - Number(item.at) < 6 * 3600e3) || null;
      turns = chat?.turns || [];
    } catch { /* Start fresh. */ }
  }

  /* ---------- Cards ---------- */
  const go = (label, onclick, main = false) => el('button', { type: 'button', class: main ? 'wall-btn wall-primary' : 'pilot-quiet', onclick }, label);
  const row = (label, was, now) => now === was || !now ? null : el('div', { class: 'pilot-change' }, el('dt', {}, label), was ? el('dd', { class: 'pilot-was' }, el('span', { class: 'sr-only' }, 'Now: '), was) : null, el('dd', {}, el('span', { class: 'sr-only' }, 'New: '), now));

  const cards = {
    listing(card) {
      const note = el('p', { class: 'pilot-note', role: 'status' });
      const body = values => ({ edit: card.id, tagline: values.tagline, description: values.description, category: values.category });
      const save = go('', async () => {
        const undo = card.saved;
        save.disabled = true; note.textContent = '';
        try {
          await api('/api/listings', { auth: true, body: body(undo ? card.now : card.next) });
          card.saved = !undo; keep(); paint();
          note.textContent = undo ? 'Back to how it was.' : 'Listing changes saved.';
          document.dispatchEvent(new CustomEvent('digivated:listing-saved', { detail: { id: card.id } }));
        } catch (error) { note.textContent = error.message; }
        save.disabled = false;
      }, true);
      const paint = () => { save.textContent = card.saved ? 'Undo' : 'Save to ' + card.name; save.className = card.saved ? 'pilot-quiet' : 'wall-btn wall-primary'; };
      paint();
      return el('section', { class: 'pilot-card', 'aria-label': 'New wording for ' + card.name }, el('h3', {}, card.name),
        el('dl', {}, row('Tagline', card.now.tagline, card.next.tagline), row('Description', card.now.description, card.next.description), row('Category', CATEGORY[card.now.category], CATEGORY[card.next.category])),
        el('footer', {}, save), note);
    },
    launch: card => launchCard(card, CATEGORY[card.category], keep, owner),
    profile: card => el('section', { class: 'pilot-card', 'aria-label': 'Profile draft' }, el('h3', {}, 'Your profile'), el('dl', {}, row('Name', '', card.name), row('Website', '', card.url), row('Social', '', card.social), row('GitHub', '', card.github), row('LinkedIn', '', card.linkedin), row('Headline', '', card.headline), row('Bio', '', card.bio), row('Building', '', card.building), row('Skills', '', card.skills.join(', '))),
      el('footer', {}, go('Open in my profile', () => handOver('profile', { ...card, ai: true }, '/dashboard?tab=profile', owner), true))),
    thread: card => el('section', { class: 'pilot-card', 'aria-label': 'Thread draft' }, el('h3', {}, card.title), el('p', { class: 'pilot-copy' }, card.body),
      el('footer', {}, go('Open in the composer', () => handOver('thread', card, '/threads/new?from=pilot', owner), true))),
    drafts: card => el('section', { class: 'pilot-card pilot-drafts', 'aria-label': 'Drafts' }, card.drafts.map(draft => {
      const field = el('textarea', { 'aria-label': draft.label, rows: 1 });
      field.value = draft.text;
      field.addEventListener('input', () => { draft.text = field.value; grow(field); keep(); });
      const copy = go('Copy', () => copyField(field, copy, 'Copy'));
      return el('article', {}, el('header', {}, el('h3', {}, draft.label), copy), field);
    })),
    links: card => el('section', { class: 'pilot-card pilot-links', 'aria-label': card.title }, el('h3', {}, card.title), el('ul', {}, card.links.map(link => {
      const outside = !link.href.startsWith('/');
      return el('li', {}, el('a', { href: link.href, ...(outside ? { target: '_blank', rel: 'noopener noreferrer' } : {}) }, link.name), el('span', {}, link.note));
    }))),
    page: card => el('p', { class: 'pilot-page' }, guideLink(card.href, card.label, () => panel.close())),
  };
  const safeHref = href => typeof href === 'string' && (/^\/(?!\/)/.test(href) || /^https:\/\//.test(href));
  const draw = card => Object.hasOwn(cards, card?.kind) && !(card.links || (card.href ? [card] : [])).some(link => !safeHref(link.href)) ? cards[card.kind](card) : null;
  const grow = field => { field.style.height = 'auto'; field.style.height = field.scrollHeight + 2 + 'px'; };

  /* ---------- Turns ---------- */
  const mark = () => { const svg = panel.querySelector('.pilot-start .d-eyes').cloneNode(true); svg.classList.remove('has-flame'); svg.setAttribute('viewBox', '0 0 100 97.7'); svg.querySelector('.d-flame')?.remove(); return svg; };
  const tool = (label, path, onclick) => el('button', { type: 'button', class: 'pilot-icon', 'aria-label': label, title: label, onclick }, icon(path));
  function show(turn) {
    if (turn.role === 'maker') { const node = el('li', { class: 'pilot-me' }, el('p', {}, turn.text)); list.append(node); return { node }; }
    const now = el('span', { class: 'pilot-now' }), looked = el('ul', { hidden: true });
    const more = el('button', { type: 'button', class: 'pilot-more', 'aria-expanded': 'false', onclick: () => { looked.hidden = !looked.hidden; more.setAttribute('aria-expanded', String(!looked.hidden)); } }, now, icon(CHEVRON));
    const work = el('div', { class: 'pilot-work' }, mark(), more, looked), text = el('div', { class: 'pilot-text' }), made = el('div', { class: 'pilot-made' });
    const copy = tool('Copy', COPY, async () => { try { await navigator.clipboard.writeText(turn.text); copy.replaceChildren(icon(DONE)); setTimeout(() => copy.replaceChildren(icon(COPY)), 1600); } catch { status.textContent = 'Copying is blocked in this browser.'; } });
    const again = tool('Try again', AGAIN, () => {
      const at = turns.indexOf(turn);
      if (running || at < 1) return;
      const prompt = turns[at - 1].text;
      turns.splice(at - 1); redraw(); void ask(prompt);
    });
    const tools = el('div', { class: 'pilot-tools' }, copy, again);
    const node = el('li', { class: 'pilot-d' }, work, text, made, tools);
    let rendered = 0;
    const view = {
      node, text,
      steps() {
        const steps = turn.steps || [], working = node.classList.contains('is-working'), latest = steps.findLast(step => step.ok === undefined) || steps.at(-1);
        looked.replaceChildren(...steps.map(step => el('li', { 'data-state': step.ok === undefined ? 'now' : step.ok ? 'done' : 'missed' }, step.text + (step.ok === false ? ' (couldn’t)' : ''))));
        now.textContent = working ? steps.length ? steps.some(step => step.ok === undefined) ? latest.text : 'Putting it together' : 'Thinking' : steps.length === 1 ? latest.text : `Looked at ${steps.length} things`;
        more.disabled = !steps.length;
        work.hidden = !working && !steps.length;
      },
      words() {
        const blocks = richText(turn.text || '');
        // Leave completed paragraphs and links in place while the tail grows.
        let i = 0;
        while (i < blocks.length && text.childNodes[i]?.isEqualNode(blocks[i])) i++;
        while (text.childNodes.length > i) text.lastChild.remove();
        text.append(...blocks.slice(i));
      },
      cards() { made.append(...(turn.cards || []).slice(rendered).map(draw).filter(Boolean)); rendered = turn.cards?.length || 0; made.querySelectorAll('textarea').forEach(grow); },
      note() { if (turn.basic) text.append(el('p', { class: 'pilot-note' }, 'This is a quick answer. The full assistant couldn’t be reached, so try again in a few minutes for more.')); },
    };
    list.append(node);
    view.steps(); view.words(); view.cards(); view.note();
    return view;
  }
  function frame() {
    find('start').hidden = turns.length > 0;
    panel.classList.toggle('is-new', !turns.length);
    const query = find('search').value.trim().toLowerCase();
    const visible = query ? chats.filter(item => item.turns.some(t => t.text?.toLowerCase().includes(query))) : chats;
    panel.querySelector('.pilot-recent').textContent = query ? (visible.length ? 'Matching chats' : 'No matching chats') : 'Recent chats';
    find('history').replaceChildren(...visible.map(item => el('li', { class: item === chat ? 'is-open' : undefined },
      el('button', { type: 'button', 'aria-current': item === chat ? 'true' : undefined, onclick: () => openChat(item) }, item.title),
      el('button', { type: 'button', class: 'pilot-icon', 'aria-label': 'Delete “' + item.title + '”', onclick: () => { chats = chats.filter(other => other !== item); if (item === chat) openChat(null); else { keep(); frame(); } } }, icon(REMOVE)))));
    ready();
  }
  find('search').addEventListener('input', frame);
  const ready = () => { send.disabled = !running && !box.value.trim(); };
  function halt() { running?.abort(); running = null; panel.classList.remove('is-reading', 'is-busy'); send.setAttribute('aria-label', 'Send'); }
  function openChat(next) { jobs.show(false); halt(); chat = next; turns = next?.turns || []; menu(false); keep(); ideas(); redraw(); reveal(list.lastElementChild); if (!next) box.focus({ preventScroll: true }); }
  function menu(open) { panel.classList.toggle('has-menu', open); find('menu').setAttribute('aria-expanded', String(open)); }
  const nearEnd = () => log.scrollHeight - log.scrollTop - log.clientHeight < 90;
  const toEnd = () => { log.scrollTop = log.scrollHeight; find('down').hidden = true; };
  // Keep the start of a long reply in view instead of jumping past it to the last card.
  const reveal = node => {
    if (!node || !log.clientHeight) { find('down').hidden = true; return; }
    const top = node.getBoundingClientRect().top - log.getBoundingClientRect().top + log.scrollTop;
    log.scrollTop = Math.max(0, top - 12);
    find('down').hidden = nearEnd();
  };

  // What Pilot is told about its own earlier turns, with the pieces it made and whether they were used.
  const spoken = turn => turn.role === 'maker' ? turn.text : [turn.text, ...(turn.cards || []).map(card => ({
    listing: () => `[Suggested wording for ${card.name}. Tagline: ${card.next.tagline} Description: ${card.next.description} ${card.saved ? 'The maker saved it.' : 'Not saved yet.'}]`,
    launch: () => `[Launch draft for ${card.name} (${card.url}): ${card.tagline}. ${card.result || "Awaiting review"}]`,
    profile: () => `[Suggested profile for ${card.name || ""} ${card.url || ""}. Headline: ${card.headline} Bio: ${card.bio}]`,
    thread: () => `[Drafted a thread titled ${card.title}: ${card.body.slice(0, 600)}]`,
    drafts: () => card.drafts.map(draft => `[Draft for ${draft.label}: ${draft.text.slice(0, 900)}]`).join('\n'),
  }[card.kind]?.() || ''))].filter(Boolean).join('\n\n') || '[No answer]';

  async function currentSession() {
    try {
      const connection = await accountConnection({ optional: true });
      const session = connection && (await connection.client.auth.getSession()).data.session;
      return session || null;
    } catch { return null; }
  }

  async function ask(prompt) {
    if (running || !prompt.trim()) return;
    jobs.show(false);
    chat ||= { id: String(Date.now()), title: title(prompt), turns: [] };
    menu(false);
    const stop = new AbortController(), mine = { role: 'maker', text: prompt.trim() }, reply = { role: 'd', text: '', steps: [], cards: [] };
    running = stop;
    followLatest = false;
    turns.push(mine);
    const sent = turns.map(turn => ({ role: turn.role, text: spoken(turn) }));
    show(mine);
    turns.push(reply);
    const view = show(reply);
    view.node.classList.add('is-working');
    view.steps();
    panel.classList.add('is-reading', 'is-busy');
    send.setAttribute('aria-label', 'Stop');
    status.textContent = 'Pilot is working on it.';
    keep(); frame(); toEnd();
    const follow = draw => {
      const before = log.scrollTop;
      const stick = nearEnd() && running === stop;
      draw();
      if (running === stop && followLatest) toEnd();
      else if (stick) reveal(view.node);
      else if (running === stop && log.scrollTop !== before) log.scrollTop = before;
      if (running === stop) find('down').hidden = nearEnd();
    };
    let finished = false, access = null, slow = false;
    window.addEventListener('pagehide', keep);
    const timer = setTimeout(() => { slow = true; stop.abort(); }, 125000);
    // Network chunks can contain a whole turn. Keep one visible prefix and
    // attach tool results only after the last word, even for a done-only reply.
    const motion = matchMedia('(prefers-reduced-motion: reduce)');
    const cards = [];
    let paint = 0, boundary = false, answer = '', last = 0, basic = false;
    let settle;
    const drained = new Promise(resolve => { settle = resolve; });
    const flush = now => {
      cancelAnimationFrame(paint);
      paint = 0;
      if (running !== stop || stop.signal.aborted) return settle();
      const instant = motion.matches || document.hidden || !panel.open;
      if (!instant && last && now - last < 30) {
        paint = requestAnimationFrame(flush);
        return;
      }
      last = now;
      const start = reply.text.length;
      let end = instant ? answer.length : Math.min(answer.length, start + Math.max(4, Math.ceil(answer.length / 75)));
      if (end < answer.length && /[\uD800-\uDBFF]/.test(answer[end - 1])) end++;
      const complete = finished && end === answer.length;
      follow(() => {
        if (end > start) {
          reply.text = answer.slice(0, end);
          view.words();
        }
      });
      if (complete) settle();
      else if (end < answer.length) paint = requestAnimationFrame(flush);
    };
    const schedule = () => {
      if (document.hidden || motion.matches) flush(performance.now());
      else if (!paint) paint = requestAnimationFrame(flush);
    };
    const background = () => { if (document.hidden) flush(performance.now()); };
    document.addEventListener('visibilitychange', background);
    stop.signal.addEventListener('abort', settle, { once: true });
    const take = event => {
      if (finished || running !== stop) return;
      if (event.type === 'text') {
        if (!event.text) return;
        answer += (boundary && answer ? '\n\n' : '') + event.text;
        boundary = false;
        schedule();
        return;
      }
      // An older server may mark a tool boundary with "clear". Keep the visible answer.
      if (event.type === 'clear') { boundary = true; return; }
      follow(() => {
        if (event.type === 'step') {
          const step = reply.steps.find(item => item.id === event.id);
          if (step) step.ok = event.ok; else { reply.steps.push({ id: event.id, text: event.text }); status.textContent = event.text; }
          view.steps();
        } else if (event.type === 'card') {
          cards.push(event.card);
        } else if (event.type === 'done') {
          const final = event.text?.trim() || '';
          const shown = answer.trim();
          if (final && (!shown || final.startsWith(shown))) answer = final;
          else if (final && !shown.endsWith(final) && !shown.startsWith(final)) answer += '\n\n' + final;
          if (!answer.trim() && !cards.length) throw Error('No answer came through. Please try again.');
          finished = true;
          basic = event.basic;
          schedule();
        } else if (event.type === 'error') throw Error(event.text);
      });
      keep();
    };
    try {
      const session = await currentSession();
      if (running !== stop) return;
      if ((session?.user?.id || null) !== owner) {
        switchOwner(session?.user?.id || null);
        panel.close();
        return;
      }
      access = session?.access_token;
      const response = await fetch('/api/agent', { method: 'POST', cache: 'no-store', signal: stop.signal,
        headers: { 'Content-Type': 'application/json', ...(access ? { Authorization: 'Bearer ' + access } : {}) }, body: JSON.stringify({ turns: sent.slice(-16), page: location.pathname, tool: location.pathname.startsWith('/tools') ? location.hash.slice(1) : '', preference: jobs.preference(), tab: new URLSearchParams(location.search).get('tab') }) });
      if (!response.ok) throw Error((await response.json().catch(() => ({}))).error || 'I could not start on that. Try again in a moment.');
      const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
      let rest = '';
      for (;;) {
        const { value, done } = await reader.read();
        const lines = (rest + (value || '')).split('\n');
        rest = done ? '' : lines.pop();
        for (const line of lines) if (line.trim()) take(JSON.parse(line));
        if (done || finished) break;
      }
      if (!finished) throw Error('The connection dropped before I finished. Ask me again and I will pick it up.');
      clearTimeout(timer);
      await drained;
      stop.signal.throwIfAborted();
      if (running !== stop) return;
      follow(() => {
        reply.cards.push(...cards);
        view.cards();
        if (basic) { reply.basic = true; view.note(); }
      });
    } catch (error) {
      if (running !== stop) return;
      if (!stop.signal.aborted) reply.text = answer;
      const message = slow ? 'That took too long. Try a smaller piece of it.' : stop.signal.aborted ? 'Stopped.' : error instanceof TypeError || error instanceof SyntaxError ? 'I lost the connection. Try again in a moment.' : error.message;
      reply.text = [reply.text, message].filter(Boolean).join('\n\n');
      follow(() => { view.words(); if (slow || !stop.signal.aborted) view.text.append(el('p', { class: 'pilot-page' }, go('Try again', () => { if (running) return; turns.splice(turns.indexOf(mine)); redraw(); void ask(prompt); }))); });
    } finally {
      document.removeEventListener('visibilitychange', background);
      window.removeEventListener('pagehide', keep);
      clearTimeout(timer);
      cancelAnimationFrame(paint);
      for (const step of reply.steps) step.ok ??= false;
      view.node.classList.remove('is-working');
      view.steps();
      if (running === stop) {
        if (followLatest) toEnd();
        running = null;
        panel.classList.remove('is-reading', 'is-busy');
        send.setAttribute('aria-label', 'Send');
        ready();
        status.textContent = 'Pilot replied. ' + reply.text.slice(0, 300);
        keep();
      }
    }
  }
  function redraw() { list.replaceChildren(); for (const turn of turns) show(turn); frame(); }

  /* ---------- Opening, and what to ask first ---------- */
  function ideas() {
    const path = location.pathname.replace(/\/$/, '') || '/';
    const profile = path.startsWith('/@') || path === '/creator' || (path === '/dashboard' && new URLSearchParams(location.search).get('tab') === 'profile');
    const [headline, intro] = ({
      '/': ['What are we building?', 'Bring a product link, a rough idea or a question about The Floor.'],
      '/tools/launch-queue-tracker': ['When can you go live?', 'Check the next opening before choosing a launch date.'],
      '/categories': ['What are you looking for?', 'Explore products, meet makers or prepare your own launch.'],
      '/community': ['Start a conversation', 'Find makers, ask for feedback or draft a post.'],
      '/dashboard': ['What’s next for your launch?', 'Check your traffic, sharpen your listing or plan the week.'],
      '/pricing': ['Find your launch plan', 'Compare the free queue with going live today.'],
      '/badges': ['Let’s set up your badge', 'From the first line of HTML to verification.'],
      '/submit': ['Ready to launch?', 'Paste a public product link to start a draft you can review.'],
      '/daily': ['Explore the archive', 'See how daily results and all-time ranks fit together.'],
    })[path] || ['How can I help?', 'Ask about Digivated or share a product link to work on your launch.'];
    find('hello').textContent = headline;
    find('intro').textContent = intro;
    const keys = profile ? ['profile', 'kit', 'site', 'people']
      : path === '/tools/launch-queue-tracker' ? ['queue', 'price', 'launch', 'kit']
      : path === '/categories' || path.startsWith('/categories/') ? ['people', 'tools', 'launch', 'kit']
      : path === '/badges' ? ['badge', 'clicks', 'price', 'site']
      : path === '/daily' ? ['archive', 'clicks', 'grow', 'queue']
      : path === '/submit' ? ['launch', 'kit', 'queue', 'site']
      : path.startsWith('/threads') || path.startsWith('/community') ? ['talk', 'people', 'thread', 'posts']
      : path.startsWith('/p/') ? ['compare', 'grow', 'listing', 'people']
      : path === '/dashboard' ? ['daily', 'listing', 'profile', 'kit']
      : path === '/pricing' ? ['price', 'queue', 'launch', 'badge']
      : path.startsWith('/tools') ? ['tools', 'site', 'posts', 'kit']
      : ['launch', 'site', 'clicks', 'queue'];
    find('ideas').replaceChildren(...keys.map(key => PROMPTS[key]).map(([label, prompt, path]) => el('li', {}, el('button', { type: 'button', onclick: () => void ask(prompt) }, icon(path), el('span', {}, label)))));
  }
  // A drag only ever moves the conversation or a long message. Safari would pass the rest on to the page underneath.
  let touchY = 0;
  panel.addEventListener('touchstart', event => { touchY = event.touches[0].clientY; }, { passive: true });
  panel.addEventListener('touchmove', event => {
    if (event.touches.length > 1 || !event.cancelable) return;
    const down = event.touches[0].clientY > touchY;
    const canMove = [event.target.closest?.('textarea'), log, find('jobs'), find('chats')].some(area => area?.contains(event.target) && (down ? area.scrollTop > 0 : area.scrollTop + area.clientHeight < area.scrollHeight - 1));
    if (!canMove) event.preventDefault();
  }, { passive: false });
  // Check the session before drawing history or forwarding a prompt to the server.
  async function open(prompt) {
    jobs.show(false);
    document.getElementById('wall-mobile-menu')?.hidePopover?.();
    const session = await currentSession();
    switchOwner(session?.user?.id || null);
    if (!list.childElementCount && turns.length) redraw();
    frame(); ideas();
    find('guest').hidden = Boolean(session);
    find('member').hidden = !session;
    find('signin').href = '/login?next=' + encodeURIComponent(location.pathname + location.search);
    if (!panel.open) panel.showModal();
    for (const field of panel.querySelectorAll('textarea')) grow(field);
    reveal(list.lastElementChild);
    if (prompt) { if (running) { box.value = prompt; grow(box); } else void ask(prompt); }
    // Without this the first button opens with a focus ring around it.
    (!prompt && matchMedia('(hover:hover)').matches ? box : log).focus({ preventScroll: true });
  }
  async function checkAccount() {
    if (owner === undefined) return;
    const id = (await currentSession())?.user?.id || null;
    if (id !== owner) {
      panel.close();
      switchOwner(id);
    }
  }
  window.addEventListener('storage', event => {
    if (!event.key || /^sb-.+-auth-token$/.test(event.key)) void checkAccount();
  });
  window.addEventListener('pageshow', event => { if (event.persisted) void checkAccount(); });
  document.addEventListener('click', event => {
    const trigger = event.target.closest?.('[data-helper-open]');
    if (!trigger) return;
    event.preventDefault();
    menu(false);
    const task = trigger.dataset.helperTask;
    const link = trigger.closest('[data-profile-fill], [data-fill]')?.querySelector('input')?.value.trim();
    const prompt = Object.hasOwn(PROMPTS, task) ? PROMPTS[task][1] + (link ? ' ' + link : '') : trigger.dataset.helperPrompt;
    open(prompt);
  });
  document.addEventListener('digivated:pilot', event => open(event.detail?.prompt));
  panel.addEventListener('click', event => { if (event.target === panel) panel.close(); });
  for (const button of panel.querySelectorAll('[data-d-new]')) button.addEventListener('click', () => openChat(null));
  find('menu').addEventListener('click', () => menu(!panel.classList.contains('has-menu')));
  find('wide').addEventListener('click', () => widen(!panel.classList.contains('is-wide')));
  find('down').addEventListener('click', () => {
    if (running) { followLatest = true; toEnd(); return; }
    log.scrollTo({ top: log.scrollHeight, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  });
  log.addEventListener('scroll', () => { if (!nearEnd()) followLatest = false; find('down').hidden = nearEnd(); }, { passive: true });
  const desktop = matchMedia('(min-width: 761px)');
  let prefersWide = matchMedia('(min-width: 1024px)').matches;
  try {
    const saved = localStorage.getItem(WIDE);
    if (saved !== null) prefersWide = saved === '1';
  } catch { /* Use the viewport default. */ }
  function layout() {
    const wide = prefersWide && desktop.matches;
    panel.classList.toggle('is-wide', wide);
    find('wide').setAttribute('aria-pressed', String(wide));
    menu(false);
  }
  function widen(on) {
    prefersWide = on;
    layout();
    try { localStorage.setItem(WIDE, on ? '1' : ''); } catch { /* For this page only. */ }
  }
  desktop.addEventListener('change', layout);
  layout();
  box.addEventListener('input', () => { grow(box); ready(); });
  box.addEventListener('keydown', event => { if (!event.isComposing && event.key === 'Enter' && !event.shiftKey && !event.isComposing) { event.preventDefault(); if (!running) form.requestSubmit(); } });
  form.addEventListener('submit', event => {
    event.preventDefault();
    if (running) { running.abort(); return; }
    const prompt = box.value;
    if (!prompt.trim()) { box.focus(); return; }
    box.value = ''; grow(box);
    void ask(prompt);
    ready();
  });
}
if (panel) start();
