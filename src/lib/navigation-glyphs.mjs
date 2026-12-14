// Navigation glyphs share the site's duotone icon set (src/lib/card-icons.mjs):
// a solid shape over a 50% layer, both in currentColor, so a row's icon follows
// its label colour (grey at rest, navy when current). Callers keep their
// existing names; this map points each one at the glyph that reads best in a menu.
import { iconStrokes } from './card-icons.mjs';

export const navigationGlyphs = {
  home: 'home', grid: 'directory', directory: 'directory', dashboard: 'dashboard',
  book: 'news', news: 'news', comment: 'comment', people: 'community', community: 'community',
  profile: 'profile', user: 'profile', bookmark: 'bookmark', sparkle: 'medal', medal: 'medal',
  more: 'more', chevron: 'chevron', plus: 'plus', layers: 'tag', tag: 'tag', chart: 'graph',
  sliders: 'sliders', tool: 'tool', info: 'question', question: 'question', rocket: 'rocket',
};

export function navigationGlyph(name) {
  const glyph = navigationGlyphs[name] || name;
  return iconStrokes[glyph] ? glyph : 'more';
}
