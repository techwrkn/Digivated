// Site icons (2026 revamp): every name resolves to a Digivated line icon (src/lib/line-icons.mjs),
// so cards, buttons, menus and pages share one outline style in light and dark.
// Each body is wrapped in a group that sets its own stroke, so any <svg viewBox="0 0 24 24"> wrapper works.
import { lineIcons } from './line-icons.mjs';

const ALIAS = {
  people: 'community', profile: 'user', arrow: 'arrow-right', save: 'bookmark', like: 'caret',
  message: 'threads', directory: 'grid', medal: 'award', question: 'help', graph: 'chart',
  letter: 'mail', gallery: 'image', tool: 'tools',
};
const NAMES = ['home', 'people', 'profile', 'calendar', 'bell', 'mail', 'lock', 'shield', 'sliders', 'clock', 'eye', 'arrow', 'external', 'book', 'cpu', 'chart', 'tool', 'layers', 'sparkle', 'save', 'like', 'comment', 'share', 'upload', 'chevron', 'menu', 'search', 'arrow-left', 'grid', 'close', 'check', 'plus', 'pin', 'user', 'bookmark', 'message', 'flame', 'more', 'info', 'directory', 'dashboard', 'news', 'community', 'medal', 'rocket', 'tag', 'question', 'graph', 'box', 'globe', 'inbox', 'pen', 'link', 'letter', 'gallery', 'flag'];
const group = body => `<g fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">${body}</g>`;

export const iconStrokes = Object.freeze(Object.fromEntries(NAMES.map(name => [name, group(lineIcons[ALIAS[name] || name])])));

export function cardIconMarkup(name) {
  return `<svg class="dg-icon" data-icon="${iconStrokes[name] ? name : ''}" viewBox="0 0 24 24" width="20" height="20" fill="none" aria-hidden="true">${iconStrokes[name] || ''}</svg>`;
}
