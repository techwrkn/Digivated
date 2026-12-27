import { badgeAssistantPrompt } from '../data/public-answers.mjs';
import { FLOOR_BADGES, FLOOR_BADGE_TEXT, directoryBadgeSnippet, floorBadgePreview, floorBadgeSnippet } from '../../server/floor-badges.mjs';
import { badgeLooks } from './badge-look.js';
import { glide } from './glide.js';

// The dashboard's badge picker. It offers the same badges as the Embed badge page and the product page
// (FloorBadgePicker.astro), drawn by the same code, so a maker never sees two different sets.

const el = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  children.flat().forEach(child => child != null && node.append(child));
  return node;
};

// The prompt asks for exactly what verification checks: the link and project ID kept intact,
// visible, and present in the page's HTML (the checker reads the page without running scripts).
export const aiBadgePrompt = code => `${badgeAssistantPrompt}\n\n${code}`;

/**
 * With a slug, the badge is for a product on The Floor: it links to /p/<slug> and shows the live rank.
 * Without one, it links to the project's directory page, which is the link that project's check looks for.
 */
export function badgePicker(id, { label = 'Your badge', slug = '', rank = null } = {}) {
  // Rank needs a place on The Floor. Without one it would only repeat Eyes.
  const styles = slug ? FLOOR_BADGES : FLOOR_BADGES.filter(style => style.key !== 'rank');
  const choice = { style: styles[0].key, dark: false, still: false };
  const snippet = () => slug ? floorBadgeSnippet(slug, choice) : directoryBadgeSnippet(id, choice);

  const image = el('img', { alt: '' });
  const text = el('u', { textContent: FLOOR_BADGE_TEXT });
  const looks = badgeLooks(choice, () => paint());
  const code = el('code');
  const line = el('pre', { tabIndex: 0 }, code);
  line.setAttribute('aria-label', 'Badge HTML');
  const status = el('p', { className: 'fl-status', role: 'status' });
  let reset;

  function paint() {
    reset?.();
    const plain = choice.style === 'text';
    root.classList.toggle('is-dark', choice.dark && !plain);
    // A text link takes the site's own color and never moves.
    looks.classList.toggle('is-off', plain);
    image.hidden = plain;
    text.hidden = !plain;
    if (!plain) image.src = floorBadgePreview(choice, rank);
    code.textContent = snippet();
    line.scrollLeft = 0;
    status.textContent = '';
  }

  const tabs = el('div', { className: 'badge-box-tabs', role: 'radiogroup' }, styles.map((style, index) => {
    const tab = el('button', { type: 'button', textContent: style.label, title: style.note, tabIndex: index ? -1 : 0 });
    tab.setAttribute('role', 'radio');
    tab.setAttribute('aria-checked', String(!index));
    tab.onclick = () => {
      choice.style = style.key;
      for (const other of tabs.children) { other.tabIndex = other === tab ? 0 : -1; other.setAttribute('aria-checked', String(other === tab)); }
      paint();
    };
    tab.onkeydown = event => {
      const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
      if (!step) return;
      event.preventDefault();
      const next = tabs.children[(index + step + styles.length) % styles.length];
      next.click();
      next.focus();
    };
    return tab;
  }));
  tabs.setAttribute('aria-label', 'Badge style');

  const copier = (name, className, write, done) => {
    const button = el('button', { type: 'button', className, textContent: name });
    button.onclick = async () => {
      reset?.();
      const words = write();
      try { await navigator.clipboard.writeText(words); }
      catch {
        code.textContent = words;
        getSelection().selectAllChildren(code);
        status.textContent = 'Selected. Press Ctrl+C (or ⌘C) to copy it.';
        return;
      }
      button.textContent = 'Copied';
      status.textContent = done;
      const timer = setTimeout(() => reset?.(), 2400);
      reset = () => { clearTimeout(timer); button.textContent = name; status.textContent = ''; reset = null; };
    };
    return button;
  };
  const copyCode = copier('Copy code', 'button primary', snippet, 'Paste it into your site’s footer and publish.');
  copyCode.setAttribute('data-copy-badge', '');
  const copyPrompt = copier('Copy AI prompt', 'button', () => aiBadgePrompt(snippet()), 'Paste it into your AI builder with your page URL.');
  copyPrompt.setAttribute('data-copy-badge-prompt', '');

  const root = el('div', { className: 'badge-pick-one', role: 'group' },
    el('div', { className: 'badge-box' }, tabs,
      el('div', { className: 'badge-box-stage' }, image, text, looks),
      el('div', { className: 'badge-line' }, line, copyCode)),
    el('div', { className: 'badge-foot' }, copyPrompt,
      slug ? el('a', { className: 'button', href: `/p/${encodeURIComponent(slug)}#badge`, textContent: 'Verify it for 30 points' }) : null, status));
  root.setAttribute('data-badge-picker', '');
  root.setAttribute('aria-label', label);
  paint();
  glide(tabs);
  return root;
}
