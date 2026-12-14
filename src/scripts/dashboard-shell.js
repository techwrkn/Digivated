// Keeps the dashboard chrome in step with the open dashboard tab:
// sidebar section links and the breadcrumb. It never changes account data.
const labels = { projects: 'Overview', analytics: 'Analytics', profile: 'Profile', settings: 'Settings' };
import { lineIconMarkup } from '../lib/line-icons.mjs';
const crumbs = document.querySelector('.crumbs');
const lede = document.getElementById('dash-lede');
const signedIn = document.getElementById('account-signed-in');

function setTab(name) {
  if (!labels[name]) return;
  for (const link of document.querySelectorAll('[data-account-link]')) {
    if (link.dataset.accountLink === name) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
  if (!crumbs) return;
  crumbs.querySelectorAll('[data-dash-crumb]').forEach(node => node.remove());
  const current = crumbs.querySelector('[aria-current="page"]');
  if (!current) return;
  if (name === 'projects') { current.hidden = false; return; }
  // Home › Dashboard › Analytics, with Dashboard linking back to the overview.
  current.hidden = true;
  const link = Object.assign(document.createElement('a'), { href: '/dashboard', textContent: 'My launches' });
  const separator = document.createElement('span');
  separator.className = 'crumb-sep';
  separator.innerHTML = lineIconMarkup('chevron-right', 14);
  separator.setAttribute('aria-hidden', 'true');
  const section = Object.assign(document.createElement('span'), { textContent: labels[name] });
  section.setAttribute('aria-current', 'page');
  for (const node of [link, separator, section]) { node.dataset.dashCrumb = ''; crumbs.append(node); }
}

document.addEventListener('dg:account-tab', event => setTab(event.detail));
const selected = document.querySelector('[data-account-tab][aria-selected="true"]');
if (selected && signedIn && !signedIn.hidden) setTab(selected.dataset.accountTab);

// Sidebar section links switch tabs in place once the dashboard is open.
document.addEventListener('click', event => {
  const link = event.target.closest?.('a[data-account-link]');
  if (!link || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  const tab = document.querySelector(`[data-account-tab="${link.dataset.accountLink}"]`);
  if (!tab || !signedIn || signedIn.hidden) return;
  event.preventDefault();
  tab.click();
  const menu = link.closest('details[open]');
  if (menu) menu.open = false;
  window.scrollTo({ top: 0 });
});

document.addEventListener('dg:account-ready', () => {
  if (lede) lede.hidden = true; // The signed-in line under the heading takes its place.
  const open = document.querySelector('[data-account-tab][aria-selected="true"]');
  if (open) setTab(open.dataset.accountTab);
});
