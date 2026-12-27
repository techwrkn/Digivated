import { floorBadgePreview, floorBadgeSnippet } from '../../server/floor-badges.mjs';
import { badgeLooks } from './badge-look.js';

// Runs the picker in FloorBadgePicker.astro. Previews are the exact SVG a visitor's browser gets.
const paint = new WeakMap();

function setup(root) {
  const find = selector => root.querySelector(selector);
  const code = find('[data-badge-code]');
  const tweaks = find('[data-badge-tweaks]');
  const copied = find('[data-badge-copied]');
  const look = { dark: false, still: false };
  let timer;
  const looks = badgeLooks(look, () => update());

  const update = () => {
    const style = find('input[name=floor-badge]:checked').value;
    const rank = Number(root.dataset.rank) || null;
    root.classList.toggle('is-dark', look.dark);
    for (const stage of root.querySelectorAll('[data-badge-stage]')) {
      const image = stage.querySelector('img');
      const src = image && floorBadgePreview({ style: stage.dataset.badgeStage, ...look }, rank);
      if (image && image.getAttribute('src') !== src) image.src = src;
    }
    // A text link takes the site's own color and never moves.
    looks.classList.toggle('is-off', style === 'text');
    code.textContent = floorBadgeSnippet(root.dataset.slug, { style, ...look });
    copied.textContent = '';
  };
  paint.set(root, update);

  root.addEventListener('change', update);
  find('[data-copy-badge]').addEventListener('click', async () => {
    clearTimeout(timer);
    try {
      await navigator.clipboard.writeText(code.textContent);
      window.digivatedTrack?.('badge_code_copied', { placement: 'badge_picker' });
      copied.textContent = 'Copied. Paste it into your site’s HTML.';
    } catch {
      getSelection().selectAllChildren(code);
      copied.textContent = 'Selected. Copy it from here.';
    }
    timer = setTimeout(() => { copied.textContent = ''; }, 4000);
  });
  tweaks.append(looks);
  tweaks.hidden = false;
  find('[data-copy-badge]').hidden = false;
  update();
}

document.querySelectorAll('[data-floor-badges]').forEach(setup);

/** Show a maker's own product: their address in the code and their rank in the previews. */
export function showBadgesFor(root, { slug, rank }) {
  root.dataset.slug = slug;
  root.dataset.rank = rank || '';
  paint.get(root)?.();
}
