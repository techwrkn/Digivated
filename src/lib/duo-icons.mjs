// Duotone menu icons: the site's line icon over one soft tone of the same colour.
// Each tone is the solid part of the drawing, so an icon follows its label at rest, on hover and when current.
import { lineIcons } from './line-icons.mjs';

// A fuller wrench than the line set's, which closes up at menu size.
const WRENCH = 'M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.3-3.3a5.5 5.5 0 0 1-7.3 7.3l-6.4 6.4a2.1 2.1 0 0 1-3-3l6.4-6.4A5.5 5.5 0 0 1 18 3Z';
const LINES = { ...lineIcons, tools: `<path d="${WRENCH}"/>` };

const TONES = {
  trophy: '<path d="M8 4.5h8v5a4 4 0 0 1-8 0Z"/><path d="M10 17h4v3h-4Z"/>',
  calendar: '<rect x="4" y="5.5" width="16" height="14" rx="2"/>',
  threads: '<path d="M5 6.5A2.5 2.5 0 0 1 7.5 4h9A2.5 2.5 0 0 1 19 6.5v6a2.5 2.5 0 0 1-2.5 2.5H11l-4 4v-4a2 2 0 0 1-2-2Z"/>',
  community: '<circle cx="9" cy="8.5" r="3"/><path d="M3.5 19a5.5 5.5 0 0 1 11 0Z"/>',
  news: '<path d="M5 5h11v14H7a2 2 0 0 1-2-2Z"/>',
  tools: `<path d="${WRENCH}"/>`,
  moon: '<path d="M19.5 14.5A7.5 7.5 0 0 1 9.5 4.5a7.5 7.5 0 1 0 10 10Z"/>',
  sun: '<circle cx="12" cy="12" r="3.5"/>',
  bell: '<path d="M6.5 16.5V11a5.5 5.5 0 0 1 11 0v5.5l1.5 1.5H5Z"/>',
  wallet: '<path d="M4 7.5v10a2 2 0 0 0 2 2h14v-10H6a2 2 0 0 1-2-2Z"/>',
  dashboard: '<rect x="4" y="4" width="7" height="9" rx="1.5"/><rect x="13" y="11" width="7" height="9" rx="1.5"/>',
  login: '<path d="M14 4h4a1.5 1.5 0 0 1 1.5 1.5v13A1.5 1.5 0 0 1 18 20h-4Z"/>',
};

export const duoIcons = Object.fromEntries(Object.entries(TONES).map(([name, tone]) =>
  [name, `<g fill="currentColor" fill-opacity=".2" stroke="none">${tone}</g>${LINES[name]}`]));
