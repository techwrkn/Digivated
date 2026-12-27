import { badgeAssistantPrompt } from '../data/public-answers.mjs';
import { FLOOR_BADGES, FLOOR_BADGE_TEXT, directoryBadgeSnippet, floorBadgePreview, floorBadgeSnippet } from '../../server/floor-badges.mjs';

// The dashboard's badge picker. It offers the same badges as the Embed badge page and the product page
// (FloorBadgePicker.astro), drawn by the same code, so a maker never sees two different sets.

const el = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  children.flat().forEach(child => child != null && node.append(child));
  return node;
};
async function copyText(text, fallbackNode) {
  try { await navigator.clipboard.writeText(text); return true; }
  catch {
    const disclosure = fallbackNode.closest('.fl-badge-code-details');
    if (disclosure) disclosure.open = true;
    const range = document.createRange(); range.selectNodeContents(fallbackNode);
    const selection = getSelection(); selection.removeAllRanges(); selection.addRange(range);
    return false;
  }
}

// The prompt asks for exactly what verification checks: the link and project ID kept intact,
// visible, and present in the page's HTML (the checker reads the page without running scripts).
export const aiBadgePrompt = code => `${badgeAssistantPrompt}\n\n${code}`;

// One preview at a time: a compact switcher picks the style.
function styleChooser(root, styles) {
  const group = el('div', { className: 'fl-badge-chooser', role: 'radiogroup' });
  group.setAttribute('aria-label', 'Badge style');
  styles.forEach((style, index) => {
    const choice = el('button', { type: 'button', className: 'fl-badge-choice', textContent: style.label, role: 'radio' });
    choice.setAttribute('data-badge-choice', style.key);
    choice.setAttribute('aria-checked', String(index === 0));
    choice.tabIndex = index === 0 ? 0 : -1;
    choice.onkeydown = event => {
      const delta = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
      if (!delta) return;
      event.preventDefault();
      const options = [...group.children];
      const next = options[(options.indexOf(choice) + delta + options.length) % options.length];
      next.click();
      next.focus();
    };
    choice.onclick = () => {
      root.querySelectorAll('[data-badge-style]').forEach(card => { card.hidden = card.dataset.badgeStyle !== style.key; });
      group.querySelectorAll('.fl-badge-choice').forEach(button => { button.tabIndex = button === choice ? 0 : -1; button.setAttribute('aria-checked', String(button === choice)); });
      // A text link takes the site's own color and never moves.
      const looks = root.querySelector('.fl-badge-looks');
      looks.classList.toggle('is-off', style.key === 'text');
      looks.querySelectorAll('input').forEach(input => { input.disabled = style.key === 'text'; });
      const status = root.querySelector('.fl-badge-status');
      if (status) { status.textContent = ''; status.dataset.tone = ''; }
    };
    group.append(choice);
  });
  return group;
}

/**
 * With a slug, the badge is for a product on The Floor: it links to /p/<slug> and shows the live rank.
 * Without one, it links to the project's directory page, which is the link that project's check looks for.
 */
export function badgePicker(id, { label = '', slug = '', rank = null } = {}) {
  // Rank needs a place on The Floor. Without one it would only repeat Eyes.
  const styles = slug ? FLOOR_BADGES : FLOOR_BADGES.filter(style => style.key !== 'rank')
    .map(style => style.key === 'climb' ? { ...style, note: 'A line on the way up' } : style);
  const snippet = choice => slug ? floorBadgeSnippet(slug, choice) : directoryBadgeSnippet(id, choice);
  const root = el('div', { className: 'fl-badges is-simple', role: 'group' });
  root.setAttribute('data-badge-picker', '');
  if (label) root.setAttribute('aria-label', label);
  root.append(styleChooser(root, styles));
  const look = { dark: false, still: false };
  const paints = [];
  const status = el('p', { className: 'fl-status fl-badge-status', role: 'status' });
  let reset;
  for (const style of styles) {
    let code;
    const image = style.key === 'text' ? null : el('img', { alt: '' });
    const preview = el('span', { className: 'listed-preview' }, image || el('u', { textContent: FLOOR_BADGE_TEXT }));
    const stage = el('div', { className: 'fl-badge-stage' }, preview);
    const codeNode = el('code');
    const promptNode = el('span', { hidden: true });
    const summary = el('summary', { textContent: 'View embed code' });
    paints.push(() => {
      code = snippet({ style: style.key, ...look });
      codeNode.textContent = code;
      if (image) image.src = floorBadgePreview({ style: style.key, ...look }, rank);
    });
    const manual = el('details', { className: 'fl-badge-more fl-badge-code-details' },
      summary, el('pre', { className: 'fl-badge-code' }, codeNode, promptNode));
    const actions = el('div', { className: 'fl-badge-actions' });
    for (const isPrompt of [false, true]) {
      const copyLabel = isPrompt ? 'Copy AI prompt' : 'Copy code';
      const classes = isPrompt ? 'fl-badge-prompt' : 'fl-btn-primary fl-badge-copy';
      const button = el('button', { type: 'button', className: 'fl-btn fl-btn-small ' + classes, textContent: copyLabel });
      button.setAttribute(isPrompt ? 'data-copy-badge-prompt' : 'data-copy-badge', style.key);
      button.setAttribute('aria-label', isPrompt ? `Copy an AI prompt for the ${style.label} badge` : `Copy ${style.label} badge code`);
      button.onclick = async () => {
        reset?.();
        const text = isPrompt ? aiBadgePrompt(code) : code;
        const showPrompt = show => {
          promptNode.hidden = !show;
          codeNode.hidden = show;
          summary.textContent = show ? 'View AI prompt' : 'View embed code';
        };
        if (isPrompt) promptNode.textContent = text;
        showPrompt(isPrompt);
        const copied = await copyText(text, isPrompt ? promptNode : codeNode);
        status.dataset.tone = copied ? 'ok' : '';
        if (!copied) {
          status.textContent = (isPrompt ? 'Prompt' : 'Code') + ' selected. Press Ctrl+C (or ⌘C) to copy it.';
          return;
        }
        showPrompt(false);
        button.textContent = 'Copied ✓';
        button.classList.add('is-copied');
        status.textContent = isPrompt ? 'Prompt copied. Paste it into your AI builder with your page URL.' : 'Badge copied. Paste it into your site and publish.';
        const timer = setTimeout(() => reset?.(), 2400);
        reset = () => {
          clearTimeout(timer);
          button.textContent = copyLabel;
          button.classList.remove('is-copied');
          reset = null;
        };
      };
      actions.append(button);
    }
    const name = el('div', {}, el('strong', { textContent: style.label }), el('span', { textContent: style.note }));
    const bar = el('div', { className: 'fl-badge-bar' }, name, actions);
    const card = el('article', { className: 'fl-badge-card', hidden: style !== styles[0] }, stage, bar, manual);
    card.setAttribute('data-badge-style', style.key);
    root.append(card);
  }
  const paint = () => { root.classList.toggle('is-dark', look.dark); paints.forEach(run => run()); };
  const looks = el('div', { className: 'fl-badge-looks' }, [['dark', 'My site is dark'], ['still', 'Keep it still']].map(([key, text]) => {
    const input = el('input', { type: 'checkbox', onchange: () => { reset?.(); look[key] = input.checked; paint(); } });
    return el('label', {}, input, ' ' + text);
  }));
  const hint = el('p', { className: 'fl-badge-hint', textContent: slug ? 'Paste the code into your site’s footer and publish. ' : 'Add the code to the page you submitted. Using an AI builder? Copy the prompt instead.' });
  if (slug) hint.append(el('a', { href: `/p/${encodeURIComponent(slug)}#badge`, textContent: 'Verify it on your product page' }), ' for 30 points.');
  root.append(looks, hint, status);
  paint();
  return root;
}
