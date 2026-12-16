import { badgeAssistantPrompt } from '../data/public-answers.mjs';
import { BADGE_STYLES, COUNTED_BADGE_STYLES, BADGE_TEXT, badgePreviewCss, badgeSnippet, isCountedBadge } from '../../server/badge-snippets.mjs';

import { renderBadge } from '../../server/badge-render.mjs';

const styles = [...BADGE_STYLES, ...COUNTED_BADGE_STYLES];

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

// One preview at a time: a compact switcher picks the style, like the big launch sites do.
function styleChooser(root) {
  const group = el('div', { className: 'fl-badge-chooser', role: 'radiogroup' });
  group.setAttribute('aria-label', 'Badge style');
  styles.forEach(style => {
    const choice = el('button', { type: 'button', className: 'fl-badge-choice', textContent: style.label, role: 'radio' });
    choice.setAttribute('data-badge-choice', style.key);
    choice.style.setProperty('--badge-color', style.paper);
    choice.setAttribute('aria-checked', String(style.key === 'text'));
    choice.tabIndex = style.key === 'text' ? 0 : -1;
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
      const status = root.querySelector('.fl-badge-status');
      if (status) { status.textContent = ''; status.dataset.tone = ''; }
    };
    group.append(choice);
  });
  return group;
}

export function badgePicker(id, { label = '' } = {}) {
  const root = el('div', { className: 'fl-badges is-simple', role: 'group' });
  root.setAttribute('data-badge-picker', '');
  if (label) root.setAttribute('aria-label', label);
  root.append(styleChooser(root));
  const status = el('p', { className: 'fl-status fl-badge-status', role: 'status' });
  let reset;
  for (const style of styles) {
    const code = badgeSnippet(id, style.key);
    const preview = el('span', { className: 'listed-preview', textContent: BADGE_TEXT });
    if (isCountedBadge(style.key)) preview.innerHTML = renderBadge(style.key, 24);
    else preview.style.cssText = badgePreviewCss(style);
    const stage = el('div', { className: 'fl-badge-stage' }, preview);
    const codeNode = el('code', { textContent: code });
    const promptNode = el('span', { hidden: true });
    const summary = el('summary', { textContent: 'View embed code' });
    const manual = el('details', { className: 'fl-badge-more fl-badge-code-details' },
      summary, el('pre', { className: 'fl-badge-code' }, codeNode, promptNode));
    const actions = el('div', { className: 'fl-badge-actions' });
    for (const isPrompt of [false, true]) {
      const text = isPrompt ? aiBadgePrompt(code) : code;
      const copyLabel = isPrompt ? 'Copy AI prompt' : 'Copy code';
      const classes = isPrompt ? 'fl-badge-prompt' : 'fl-btn-primary fl-badge-copy';
      const button = el('button', { type: 'button', className: 'fl-btn fl-btn-small ' + classes, textContent: copyLabel });
      button.setAttribute(isPrompt ? 'data-copy-badge-prompt' : 'data-copy-badge', style.key);
      button.setAttribute('aria-label', isPrompt ? `Copy an AI prompt for the ${style.label} badge` : `Copy ${style.label} badge code`);
      button.onclick = async () => {
        reset?.();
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
    const card = el('article', { className: 'fl-badge-card', hidden: style.key !== 'text' }, stage, bar, manual);
    card.setAttribute('data-badge-style', style.key);
    root.append(card);
  }
  root.append(el('p', { className: 'fl-badge-hint', textContent: 'Add the code to the page you submitted. Using an AI builder? Copy the prompt instead.' }), status);
  return root;
}
