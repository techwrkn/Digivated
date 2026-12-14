// "Week 51 · 6d 8h left": the current launch week and the time until the next board opens.
import { launchBounds } from '../lib/launch-calendar.mjs';

function isoWeek(stamp) {
  const date = new Date(stamp);
  const day = (date.getUTCDay() + 6) % 7;
  const thursday = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate() - day + 3);
  const yearStart = Date.UTC(new Date(thursday).getUTCFullYear(), 0, 1);
  return 1 + Math.floor((thursday - yearStart) / 604800000);
}
function left(ms) {
  if (!(ms > 0)) return '';
  const h = Math.floor(ms / 3600000), d = Math.floor(h / 24);
  return d ? `${d}d ${h % 24}h left` : h ? `${h}h ${Math.floor(ms / 60000) % 60}m left` : `${Math.max(1, Math.floor(ms / 60000))}m left`;
}
function render() {
  const now = Date.now();
  const { start, end } = launchBounds('current', now);
  for (const pill of document.querySelectorAll('[data-week-pill]')) {
    const label = pill.querySelector('[data-week-label]'), rest = pill.querySelector('[data-week-left]');
    const week = `Week ${isoWeek(start + 3 * 86400000)}`;
    if (label) label.textContent = week;
    if (rest) rest.textContent = left(end - now);
    pill.setAttribute('aria-label', `${week} launches${rest?.textContent ? `, ${rest.textContent}` : ''}`);
  }
}
render();
setInterval(render, 60000);
