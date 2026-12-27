import { launchCaption } from '../lib/launch-summary.mjs';
import { mountDiscussion } from './discussion.js';
import { followButton } from './follow-controls.js';
import { projectLogo, resolveProjectLogo } from './project-logo.js';
import { directoryBadgeSnippet } from '../../server/floor-badges.mjs';
import { paintMakerBadges } from './maker-badges-view.js';

const comments = document.querySelector('[data-project-comments]');
// The server renders a placeholder; the discussion replaces it once scripts run.
if (comments) {
  const id = comments.dataset.projectComments;
  const discussion = mountDiscussion(comments, { type: 'project', id });
  document.addEventListener('digivated:project-feedback-posted', event => {
    if (event.detail?.id === id) discussion.reload({ keepComposer: true }).catch(() => {});
  });
}
const status = document.querySelector('[data-share-status]');
const url = location.origin + location.pathname;
function markCopied(button) {
  button?.classList.add('is-copied');
  setTimeout(() => button?.classList.remove('is-copied'), 1600);
}
document.querySelector('[data-copy-link]')?.addEventListener('click',async event=>{
  try { await navigator.clipboard.writeText(url); status.textContent='Link copied.'; markCopied(event.currentTarget); }
  catch { status.replaceChildren(document.createTextNode('Copy this link: '));const input=document.createElement('input');input.value=url;input.readOnly=true;input.setAttribute('aria-label','Project link');status.append(input);input.focus();input.select(); }
});
document.querySelector('[data-copy-badge]')?.addEventListener('click', async event => {
  const id = document.querySelector('[data-like-type="project"][data-like-id]')?.dataset.likeId;
  if (!id) { status.textContent = 'Embed code is not available for this page.'; return; }
  try { await navigator.clipboard.writeText(directoryBadgeSnippet(id)); status.textContent = 'Embed code copied.'; markCopied(event.currentTarget); }
  catch { status.textContent = 'Copy the embed code from your project dashboard.'; }
});
document.querySelector('[data-share-sheet]')?.addEventListener('click', () => openShareSheet());
function openShareSheet() {
  document.querySelector('.share-sheet')?.remove();
  const name = document.querySelector('.launch-hero h1')?.textContent?.trim() || document.title;
  const tagline = document.querySelector('[data-launch-description]')?.textContent?.trim() || '';
  const caption = launchCaption({name,tagline});
  const votes = document.querySelector('[data-like-count]')?.textContent?.trim() || '';
  const count = /^\d+$/.test(votes) ? `${votes} upvote${votes === '1' ? '' : 's'}` : '';
  const logo = document.querySelector('.launch-identity img')?.getAttribute('src') || '';
  const art = document.querySelector('meta[property="og:image"]')?.content || '';
  const dialog = document.createElement('dialog');
  dialog.className = 'share-sheet';
  dialog.setAttribute('aria-label', 'Share this project');
  const card = document.createElement('div');
  card.className = 'share-card';
  if (art) { const image = document.createElement('img'); image.src = art; image.alt = name; card.append(image); }
  const copy = document.createElement('div');
  copy.className = 'share-card-copy';
  if (logo) { const mark = document.createElement('img'); mark.src = logo; mark.alt = name; mark.width = 48; mark.height = 48; copy.append(mark); }
  const title = document.createElement('strong'); title.textContent = name; copy.append(title);
  if (tagline) { const line = document.createElement('p'); line.textContent = tagline; copy.append(line); }
  if (count) { const line = document.createElement('p'); line.className = 'share-card-votes'; line.textContent = count; copy.append(line); }
  card.append(copy);
  const links = document.createElement('div');
  links.className = 'share-links';
  const x = document.createElement('a'); x.href = `https://twitter.com/intent/tweet?text=${encodeURIComponent(caption)}&url=${encodeURIComponent(url)}`; x.target = '_blank'; x.rel = 'noopener noreferrer'; x.textContent = 'Share on X';
  const linkedin = document.createElement('a'); linkedin.href = `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(url)}`; linkedin.target = '_blank'; linkedin.rel = 'noopener noreferrer'; linkedin.textContent = 'Share on LinkedIn';
  const close = document.createElement('button'); close.type = 'button'; close.textContent = 'Close'; close.addEventListener('click', () => dialog.close());
  links.append(x, linkedin, close);
  if (navigator.share) {
    const native = document.createElement('button'); native.type = 'button'; native.textContent = 'More ways to share';
    native.addEventListener('click', async () => { try { await navigator.share({ title: name, text: caption, url }); } catch (error) { if (error.name !== 'AbortError') status.textContent = 'Sharing is unavailable. Use Copy link instead.'; } });
    links.append(native);
  }
  dialog.append(card, links);
  dialog.addEventListener('close', () => dialog.remove());
  document.body.append(dialog);
  dialog.showModal();
}
const cover = document.querySelector('.launch-cover img');
if (cover) {
  if (cover.complete && !cover.naturalWidth) cover.remove();
  else cover.addEventListener('error', () => cover.remove(), { once: true });
}

const reel = document.querySelector('[data-launch-reel]');
const dots = document.querySelector('[data-launch-dots]');
if (reel) {
  const slides = [...reel.querySelectorAll('.launch-shot')];
  const buttons = dots ? [...dots.querySelectorAll('button')] : [];
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const indexOf = () => Math.max(0, Math.min(slides.length - 1, Math.round(reel.scrollLeft / (reel.clientWidth || 1))));
  const mark = () => buttons.forEach((button, index) => { if (index === indexOf()) button.setAttribute('aria-current', 'true'); else button.removeAttribute('aria-current'); });
  reel.addEventListener('scroll', () => requestAnimationFrame(mark), { passive: true });
  buttons.forEach((button, index) => button.addEventListener('click', () => {
    reel.scrollTo({ left: index * reel.clientWidth, behavior: reducedMotion.matches ? 'auto' : 'smooth' });
  }));
  reel.addEventListener('keydown', event => {
    if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
    event.preventDefault();
    const next = event.key === 'ArrowRight' ? Math.min(slides.length - 1, indexOf() + 1) : Math.max(0, indexOf() - 1);
    reel.scrollTo({ left: next * reel.clientWidth, behavior: 'auto' });
    buttons[next]?.focus();
  });
}

for (const image of document.querySelectorAll('.launch-shot img')) {
  const showUnavailable = () => {
    const note = document.createElement('p');
    note.className = 'launch-shot-unavailable';
    note.textContent = 'Screenshot currently unavailable.';
    image.replaceWith(note);
  };
  if (image.complete && !image.naturalWidth) showUnavailable();
  else image.addEventListener('error', showUnavailable, { once: true });
}

const identity = document.querySelector('.launch-identity');
if (identity) resolveProjectLogo(identity);

const relatedPanel = document.querySelector('[data-launch-related]');
function loadRelatedProjects() {
  const list = relatedPanel.querySelector('ul');
  if (list?.children.length) return;
  const { launchRelated: currentId, category } = relatedPanel.dataset;
  fetch('/api/projects', { signal: AbortSignal.timeout(8000) })
    .then(response => response.ok ? response.json() : null)
    .then(data => {
      if (!Array.isArray(data?.items)) return;
      const projects = data.items.filter(project => project.id !== currentId && project.category === category
        && /^\/(?:p|projects\/(?:listing\/)?)[a-z0-9][a-z0-9-]*$/.test(project.pageUrl || '')).slice(0, 4);
      if (!projects.length) return;
      const list = relatedPanel.querySelector('ul');
      for (const project of projects) {
        const row = document.createElement('li');
        const link = document.createElement('a');
        link.href = project.pageUrl;
        link.setAttribute('aria-label', project.name);
        const art = projectLogo(project, 'launch-related-art');
        const copy = document.createElement('span');
        const name = document.createElement('strong');
        name.textContent = project.name;
        const description = document.createElement('small');
        const summary = String(project.description || '').trim().replace(/\s+/g, ' ');
        description.textContent = summary.length > 100 ? summary.slice(0, 99).trimEnd() + '…' : summary;
        copy.append(name, description);
        link.append(art, copy);
        row.append(link);
        list.append(row);
      }
      list.hidden = false;
    }).catch(() => {});
}

if (relatedPanel && 'IntersectionObserver' in window) {
  const observer = new IntersectionObserver(entries => {
    if (entries.some(entry => entry.isIntersecting)) {
      observer.disconnect();
      loadRelatedProjects();
    }
  }, { rootMargin: '250px' });
  observer.observe(relatedPanel);
} else if (relatedPanel) {
  loadRelatedProjects();
}

// Maker card: live follower count, Maker/Browser label and a Follow button (hidden on your own project).
// A creator photo that fails to load falls back to the initial underneath it.
for (const photo of document.querySelectorAll('.launch-creator-avatar img')) {
  if (photo.complete && !photo.naturalWidth) photo.remove();
  else photo.addEventListener('error', () => photo.remove(), { once: true });
}
const makerCard = document.querySelector('[data-launch-maker]');
if (makerCard) {
  const makerId = makerCard.dataset.launchMaker;
  const avatarImage = makerCard.querySelector('.launch-maker-avatar img');
  if (avatarImage) {
    if (avatarImage.complete && !avatarImage.naturalWidth) avatarImage.remove();
    else avatarImage.addEventListener('error', () => avatarImage.remove(), { once: true });
  }
  const compact = value => new Intl.NumberFormat('en-US', { notation: 'compact' }).format(Math.max(0, Number(value) || 0));
  (async () => {
    try {
      const response = await fetch('/api/creator-profile?id=' + encodeURIComponent(makerId), { cache: 'no-store' });
      if (!response.ok) return;
      const data = await response.json();
      const profile = data.profile || {};
      let followers = Number(data.followers) || 0;
      const projects = Array.isArray(data.projects) ? data.projects.length : 0;
      const meta = makerCard.querySelector('[data-maker-meta]');
      const role = makerCard.querySelector('[data-maker-role]');
      if (role) { const browser = profile.role === 'browser'; role.textContent = browser ? 'Browser' : 'Maker'; role.dataset.role = browser ? 'browser' : 'maker'; role.hidden = false; }
      paintMakerBadges(makerCard.querySelector('.launch-maker-name'), data.badges);
      const paintMeta = () => {
        const parts = [];
        if (profile.headline) parts.push(profile.headline);
        parts.push(`${compact(followers)} follower${followers === 1 ? '' : 's'}`);
        if (projects) parts.push(`${projects} project${projects === 1 ? '' : 's'}`);
        meta.replaceChildren(...parts.flatMap((part, index) => {
          const item = document.createElement('span'); item.textContent = part;
          if (!index) return [item];
          return [' ', item];
        }));
      };
      paintMeta();
      const button = followButton('/creator?id=' + makerId, profile.name || makerCard.querySelector('strong')?.textContent, { size: 'lg' });
      if (button) {
        makerCard.querySelector('[data-maker-actions]').prepend(button);
        // Keep the follower count honest when the visitor themselves follows or unfollows.
        let before = null;
        button.addEventListener('click', () => { before = button.getAttribute('aria-pressed') === 'true'; }, true);
        new MutationObserver(() => {
          if (before === null) return;
          const now = button.getAttribute('aria-pressed') === 'true';
          if (now !== before) { followers = Math.max(0, followers + (now ? 1 : -1)); paintMeta(); before = null; }
        }).observe(button, { attributes: true, attributeFilter: ['aria-pressed'] });
      }
    } catch { /* The card still links to the profile. */ }
  })();
}

const siteHeader = document.querySelector('[data-site-header]');
const startOwnerTools = () => {
  if (siteHeader?.getAttribute('data-account') !== 'signed-in' || document.documentElement.dataset.ownerTools) return;
  document.documentElement.dataset.ownerTools = '1';
  import('./launch-owner.js').then(mod => mod.mountOwnerTools()).catch(() => {});
};
if (siteHeader) {
  startOwnerTools();
  new MutationObserver(startOwnerTools).observe(siteHeader, { attributes: true, attributeFilter: ['data-account'] });
}
