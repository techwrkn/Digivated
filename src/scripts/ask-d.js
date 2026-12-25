// The conversation with D. The server (server/agent.mjs) streams what D is looking at, finished
// pieces as cards, then the answer. Saving, posting and paying always start with a click here.
import { accountConnection } from './account-session.js';
import { api, copyField, domain, el } from './v2-common.js';
import { handOver } from './helper.js';

const KEEP = 'digivated:ask-d:v1';
const CATEGORY = { ai: 'AI', 'developer-tools': 'Developer tools', productivity: 'Productivity', design: 'Design', marketing: 'Marketing', business: 'Business', other: 'Other' };
const panel = document.querySelector('[data-helper]');

function start() {
  const find = name => panel.querySelector('[data-d-' + name + ']');
  const form = find('form'), box = form.elements.ask, log = find('log'), list = find('turns'), status = find('status');
  let turns = [], running = null;

  /* ---------- Kept for this tab, so a page change never loses the thread ---------- */
  const keep = () => { try { if (turns.length) sessionStorage.setItem(KEEP, JSON.stringify(turns.slice(-30))); else sessionStorage.removeItem(KEEP); } catch { /* It still works for this page. */ } };
  try {
    const kept = JSON.parse(sessionStorage.getItem(KEEP));
    if (Array.isArray(kept)) turns = kept.filter(turn => turn && ['maker', 'd'].includes(turn.role));
  } catch { /* Start fresh. */ }

  /* ---------- Cards ---------- */
  const go = (label, onclick, main = false) => el('button', { type: 'button', class: main ? 'wall-btn wall-primary' : 'askd-quiet', onclick }, label);
  const row = (label, was, now) => now === was || !now ? null : el('div', { class: 'askd-change' }, el('dt', {}, label), was ? el('dd', { class: 'askd-was' }, el('span', { class: 'sr-only' }, 'Now: '), was) : null, el('dd', {}, el('span', { class: 'sr-only' }, 'New: '), now));

  const cards = {
    listing(card) {
      const note = el('p', { class: 'askd-note', role: 'status' });
      const body = values => ({ edit: card.id, tagline: values.tagline, description: values.description, category: values.category });
      const save = go('', async () => {
        const undo = card.saved;
        save.disabled = true; note.textContent = '';
        try {
          await api('/api/listings', { auth: true, body: body(undo ? card.now : card.next) });
          card.saved = !undo; keep(); paint();
          note.textContent = undo ? 'Back to how it was.' : 'Saved. It is live now.';
          document.dispatchEvent(new CustomEvent('digivated:listing-saved', { detail: { id: card.id } }));
        } catch (error) { note.textContent = error.message; }
        save.disabled = false;
      }, true);
      const paint = () => { save.textContent = card.saved ? 'Undo' : 'Save to ' + card.name; save.className = card.saved ? 'askd-quiet' : 'wall-btn wall-primary'; };
      paint();
      return el('section', { class: 'askd-card', 'aria-label': 'New wording for ' + card.name }, el('h3', {}, card.name),
        el('dl', {}, row('Tagline', card.now.tagline, card.next.tagline), row('Description', card.now.description, card.next.description), row('Category', CATEGORY[card.now.category], CATEGORY[card.next.category])),
        el('footer', {}, save), note);
    },
    launch: card => el('section', { class: 'askd-card', 'aria-label': 'Launch draft' }, el('h3', {}, card.name), el('p', { class: 'askd-lead' }, card.tagline), card.description && card.description !== card.tagline ? el('p', {}, card.description) : null,
      el('p', { class: 'askd-note' }, domain(card.url) + ' in ' + CATEGORY[card.category]),
      el('footer', {}, go('Put this in the launch form', () => handOver('listing', { ...card, ai: true }, '/submit?url=' + encodeURIComponent(card.url)), true))),
    profile: card => el('section', { class: 'askd-card', 'aria-label': 'Profile draft' }, el('h3', {}, 'Your profile'), el('dl', {}, row('Headline', '', card.headline), row('Bio', '', card.bio), row('Building', '', card.building), row('Skills', '', card.skills.join(', '))),
      el('footer', {}, go('Open in my profile', () => handOver('profile', { ...card, ai: true }, '/dashboard?tab=profile'), true))),
    thread: card => el('section', { class: 'askd-card', 'aria-label': 'Thread draft' }, el('h3', {}, card.title), el('p', { class: 'askd-copy' }, card.body),
      el('footer', {}, go('Open in the composer', () => handOver('thread', card, '/threads/new?from=ask-d'), true))),
    drafts: card => el('section', { class: 'askd-card askd-drafts', 'aria-label': 'Drafts' }, card.drafts.map(draft => {
      const field = el('textarea', { 'aria-label': draft.label, rows: 2 });
      field.value = draft.text;
      field.addEventListener('input', () => { draft.text = field.value; grow(field); keep(); });
      const copy = go('Copy', () => copyField(field, copy, 'Copy'));
      return el('article', {}, el('header', {}, el('h3', {}, draft.label), copy), field);
    })),
    links: card => el('section', { class: 'askd-card askd-links', 'aria-label': card.title }, el('h3', {}, card.title), el('ul', {}, card.links.map(link => {
      const outside = !link.href.startsWith('/');
      return el('li', {}, el('a', { href: link.href, ...(outside ? { target: '_blank', rel: 'noopener noreferrer' } : {}) }, link.name), el('span', {}, link.note));
    }))),
    page: card => el('p', { class: 'askd-page' }, el('a', { href: card.href }, card.label)),
  };
  const safeHref = href => typeof href === 'string' && (/^\/(?!\/)/.test(href) || /^https:\/\//.test(href));
  const draw = card => Object.hasOwn(cards, card?.kind) && !(card.links || (card.href ? [card] : [])).some(link => !safeHref(link.href)) ? cards[card.kind](card) : null;
  const grow = field => { field.style.height = 'auto'; field.style.height = field.scrollHeight + 2 + 'px'; };

  /* ---------- Turns ---------- */
  const paragraphs = text => text.split(/\n{2,}/).map(part => {
    const lines = part.split('\n').filter(Boolean);
    if (lines.length && lines.every(item => /^\d+\. /.test(item))) return el('ol', { class: 'askd-steps', start: Number.parseInt(lines[0], 10) }, lines.map(item => el('li', {}, item.replace(/^\d+\. /, ''))));
    return el('p', {}, part);
  });
  function show(turn) {
    if (turn.role === 'maker') { const node = el('li', { class: 'askd-me' }, el('p', {}, turn.text)); list.append(node); return { node }; }
    const looked = el('ul', { class: 'askd-looked' }), text = el('div', { class: 'askd-text' }), made = el('div', { class: 'askd-made' });
    const node = el('li', { class: 'askd-d' }, looked, text, made);
    const view = {
      node, text,
      steps() {
        looked.replaceChildren(...(turn.steps || []).map(step => el('li', { 'data-state': step.ok === undefined ? 'now' : step.ok ? 'done' : 'missed' }, step.text)));
        looked.hidden = !turn.steps?.length;
      },
      words() { text.replaceChildren(...paragraphs(turn.text || '')); },
      cards() { made.replaceChildren(...(turn.cards || []).map(draw).filter(Boolean)); made.querySelectorAll('textarea').forEach(grow); },
    };
    list.append(node);
    view.steps(); view.words(); view.cards();
    return view;
  }
  function frame() {
    find('start').hidden = turns.length > 0;
    find('new').hidden = !turns.length;
  }
  const nearEnd = () => log.scrollHeight - log.scrollTop - log.clientHeight < 90;
  const toEnd = () => { log.scrollTop = log.scrollHeight; };

  // What D is told about its own earlier turns, with the pieces it made and whether they were used.
  const spoken = turn => turn.role === 'maker' ? turn.text : [turn.text, ...(turn.cards || []).map(card => ({
    listing: () => `[Suggested wording for ${card.name}. Tagline: ${card.next.tagline} Description: ${card.next.description} ${card.saved ? 'The maker saved it.' : 'Not saved yet.'}]`,
    launch: () => `[Filled in the launch form for ${card.name}: ${card.tagline}]`,
    profile: () => `[Suggested profile. Headline: ${card.headline} Bio: ${card.bio}]`,
    thread: () => `[Drafted a thread titled ${card.title}: ${card.body.slice(0, 600)}]`,
    drafts: () => card.drafts.map(draft => `[Draft for ${draft.label}: ${draft.text.slice(0, 900)}]`).join('\n'),
  }[card.kind]?.() || ''))].filter(Boolean).join('\n\n') || '[No answer]';

  async function token() {
    try {
      const connection = await accountConnection({ optional: true });
      return connection && (await connection.client.auth.getSession()).data.session?.access_token;
    } catch { return null; }
  }

  async function ask(prompt) {
    if (running || !prompt.trim()) return;
    const stop = new AbortController(), mine = { role: 'maker', text: prompt.trim() }, reply = { role: 'd', text: '', steps: [], cards: [] };
    running = stop;
    turns.push(mine);
    const sent = turns.map(turn => ({ role: turn.role, text: spoken(turn) }));
    show(mine);
    turns.push(reply);
    const view = show(reply);
    view.node.classList.add('is-working');
    panel.classList.add('is-reading', 'is-busy');
    find('send').setAttribute('aria-label', 'Stop');
    status.textContent = 'D is working on it.';
    frame(); keep(); toEnd();
    const follow = draw => { const stick = nearEnd(); draw(); if (stick) toEnd(); };
    let finished = false, access = null, slow = false;
    const timer = setTimeout(() => { slow = true; stop.abort(); }, 125000);
    const take = event => follow(() => {
      if (event.type === 'step') {
        const step = reply.steps.find(item => item.id === event.id);
        if (step) step.ok = event.ok; else { reply.steps.push({ id: event.id, text: event.text }); status.textContent = event.text; }
        view.steps();
      } else if (event.type === 'card') { reply.cards.push(event.card); view.cards(); }
      else if (event.type === 'text') { reply.text += event.text; view.words(); }
      else if (event.type === 'clear') { reply.text = ''; view.words(); }
      else if (event.type === 'done') { reply.text = event.text; finished = true; view.words(); }
      else if (event.type === 'error') throw Error(event.text);
      keep();
    });
    try {
      access = await token();
      const response = await fetch('/api/agent', { method: 'POST', cache: 'no-store', signal: stop.signal,
        headers: { 'Content-Type': 'application/json', ...(access ? { Authorization: 'Bearer ' + access } : {}) }, body: JSON.stringify({ turns: sent.slice(-16), page: location.pathname }) });
      if (!response.ok) throw Error((await response.json().catch(() => ({}))).error || 'I could not start on that. Try again in a moment.');
      const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
      let rest = '';
      for (;;) {
        const { value, done } = await reader.read();
        const lines = (rest + (value || '')).split('\n');
        rest = done ? '' : lines.pop();
        for (const line of lines) if (line.trim()) take(JSON.parse(line));
        if (done) break;
      }
      if (!finished) throw Error('The connection dropped before I finished. Ask me again and I will pick it up.');
      if (!access) view.text.append(el('p', { class: 'askd-page' }, el('a', { href: '/login?next=' + encodeURIComponent(location.pathname) }, 'Sign in for more')));
    } catch (error) {
      const message = slow ? 'That took too long. Try a smaller piece of it.' : stop.signal.aborted ? 'Stopped.' : error instanceof TypeError || error instanceof SyntaxError ? 'I lost the connection. Try again in a moment.' : error.message;
      reply.text = [reply.text, message].filter(Boolean).join('\n\n');
      follow(() => { view.words(); if (slow || !stop.signal.aborted) view.text.append(el('p', { class: 'askd-page' }, go('Try again', () => { if (running) return; turns.splice(turns.indexOf(mine)); keep(); redraw(); void ask(prompt); }))); });
    } finally {
      clearTimeout(timer);
      for (const step of reply.steps) step.ok ??= false;
      view.steps();
      view.node.classList.remove('is-working');
      if (running === stop) {
        running = null;
        panel.classList.remove('is-reading', 'is-busy');
        find('send').setAttribute('aria-label', 'Send');
        status.textContent = 'D replied. ' + reply.text.slice(0, 300);
        keep();
      }
    }
  }
  function redraw() { list.replaceChildren(); for (const turn of turns) show(turn); frame(); }

  /* ---------- Opening, and what to ask first ---------- */
  function ideas() {
    const path = location.pathname;
    const first = path === '/submit' ? ['Read my site and fill in the launch form', 'Free queue or Instant Launch, which suits me?']
      : path.startsWith('/threads') || path.startsWith('/community') ? ['What are makers talking about right now?', 'Draft a thread asking for feedback on my product']
        : path.startsWith('/p/') ? ['What does this product do well on its page?', 'How far is my product from this one?']
          : path === '/dashboard' ? ['Look at how my product is doing and plan my next seven days', 'Rewrite my tagline and description from my website']
            : ['How do I climb without paying?', 'Look at how my product is doing and plan my next seven days'];
    const all = [...new Set([...first, 'Review my homepage like a first-time visitor', 'Write launch posts for X, LinkedIn and Reddit'])].slice(0, 4);
    find('ideas').replaceChildren(...all.map(text => el('li', {}, el('button', { type: 'button', onclick: () => void ask(text) }, el('span', {}, text)))));
  }
  // A drag only ever moves the conversation or a long message. Safari would pass the rest on to the page underneath.
  let touchY = 0;
  panel.addEventListener('touchstart', event => { touchY = event.touches[0].clientY; }, { passive: true });
  panel.addEventListener('touchmove', event => {
    if (event.touches.length > 1 || !event.cancelable) return;
    const down = event.touches[0].clientY > touchY;
    const canMove = [box, log].some(area => area.contains(event.target) && (down ? area.scrollTop > 0 : area.scrollTop + area.clientHeight < area.scrollHeight - 1));
    if (!canMove) event.preventDefault();
  }, { passive: false });
  function open(prompt) {
    document.getElementById('wall-mobile-menu')?.hidePopover?.();
    if (!list.childElementCount && turns.length) redraw();
    frame(); ideas();
    if (!panel.open) panel.showModal();
    for (const field of panel.querySelectorAll('textarea')) grow(field);
    toEnd();
    if (prompt) { if (running) { box.value = prompt; grow(box); } else void ask(prompt); }
    // Without this the first button, New chat, opens with a focus ring around it.
    (!prompt && matchMedia('(hover:hover)').matches ? box : log).focus({ preventScroll: true });
  }
  for (const button of document.querySelectorAll('[data-helper-open]')) button.addEventListener('click', () => open());
  document.addEventListener('digivated:ask-d', event => open(event.detail?.prompt));
  panel.addEventListener('click', event => { if (event.target === panel) panel.close(); });
  find('new').addEventListener('click', () => { running?.abort(); running = null; panel.classList.remove('is-reading', 'is-busy'); find('send').setAttribute('aria-label', 'Send'); turns = []; keep(); redraw(); ideas(); box.focus(); });
  box.addEventListener('input', () => grow(box));
  box.addEventListener('keydown', event => { if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) { event.preventDefault(); if (!running) form.requestSubmit(); } });
  form.addEventListener('submit', event => {
    event.preventDefault();
    if (running) { running.abort(); return; }
    const prompt = box.value;
    if (!prompt.trim()) { box.focus(); return; }
    box.value = ''; grow(box);
    void ask(prompt);
  });
}
if (panel) start();
