import { launchCaption } from '../src/lib/launch-summary.mjs';
import { isPublicProfile } from './profile-visibility.mjs';
import { guestMakerFor } from './guest-makers.mjs';
import { lineIconMarkup } from '../src/lib/line-icons.mjs';
import { brandSvg } from '../src/lib/social-brands.mjs';
import { contactEmail as CONTACT_EMAIL } from '../src/lib/contact.mjs';
import { projectDisplayLogo } from './project-display-logo.mjs';
import { projectPricingOptions } from '../src/lib/project-pricing.mjs';
import { projectMarks, PROJECT_MARK_LABEL, isGoldListing } from '../src/lib/project-marks.mjs';
import { projectCategory } from '../src/lib/project-taxonomy.mjs';
import { categoryPath, clipPhrase, clipText, creatorPath, projectPathFor } from '../src/lib/public-slug.mjs';
import { thumbSrc } from '../src/lib/project-thumb.mjs';
import { readFile } from 'node:fs/promises';
import { safeUrl } from '../src/data/community.mjs';
import { projectPublic, validId, storageKey } from './admin-store.mjs';
import { idForSlug, loadProjectSlugMap } from './slug-index.mjs';
import { AdminError } from './admin-auth.mjs';
import { redisClient, validateSubmission } from './submissions.mjs';
import { launchSchemaScript } from './launch-schema.mjs';
import { rows, v2db, v2dbConfig } from './v2-store.mjs';

// The Floor listing imported from this directory project, if any.
async function wallSlugFor(legacyId) {
  if (!validId(legacyId) || !v2dbConfig()) return '';
  const listing = await rows(v2db().from('listings').select('slug').eq('legacy_ref', legacyId).in('status', ['active', 'queued']).maybeSingle());
  return /^[a-z0-9][a-z0-9-]{0,79}$/.test(listing?.slug || '') ? listing.slug : '';
}
import { projectLinkAttrs } from '../src/lib/project-links.mjs';
export const ctaLabels = ['Visit project', 'Try the app', 'Join the waitlist'];
const clean = (value, max, required = false) => {
  if (typeof value !== 'string' || value.trim().length > max || (required && !value.trim())) throw new AdminError(400, 'Check the launch page fields.');
  return value.trim();
};
export function launchFields(input, previous) {
  const page = input.page;
  if (page === undefined) return { page: previous.page, pagePublished: previous.pagePublished === true };
  if (!page || typeof page !== 'object' || Array.isArray(page)) throw new AdminError(400, 'Invalid page.');
  const bio = clean(page.bio || '', 600), alt = clean(page.alt || '', 240);
  const ctaLabel = page.ctaLabel || 'Visit project';
  const ctaUrl = safeUrl(clean(page.ctaUrl || input.url, 500, true));
  if (!ctaLabels.includes(ctaLabel) || !ctaUrl) throw new AdminError(400, 'Choose a CTA label and a valid HTTP or HTTPS destination.');
  const gallery = page.gallery ?? previous.page?.gallery ?? [];
  if (!Array.isArray(gallery) || gallery.length > 3) throw new AdminError(400, 'Use up to three gallery screenshots.');
  const images = gallery.map(item => ({ image: validateSubmission({ creator:'Image', email:'image@example.com', name:'Image', url:'https://example.com', description:'A screenshot for validation.', category:'Other', consent:true, image:item.image }).image, alt:clean(item.alt || '',240,true) }));
  if (images.some(item => !item.image)) throw new AdminError(400,'Choose a screenshot for each gallery entry.');
  const keepPublished = input.preservePublication === true;
  const publish = input.pageAction === 'publish';
  const consent = page.consent === true;
  if (!keepPublished && publish && (!consent || !['approved','featured'].includes(input.status) || ((input.image || previous.image) && !input.removeImage && !alt))) throw new AdminError(400, 'Approve the submission, confirm permission for all public page fields, and describe the screenshot before publishing.');
  return { launchVersion:1, page: { bio, alt, ctaLabel, ctaUrl, consent, gallery:images }, pagePublished: keepPublished ? previous.pagePublished === true : publish };
}
export function pageSlug(record) {
  // Full immutable submission ID prevents name collisions without a title-based URL change.
  const base = record.name.normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,45).replace(/-$/,'') || 'project';
  return `${base}-${record.id}`;
}
export function launchPublic(record, draft = false) {
  if (!record || (!draft && ((record.promotion?.requested && !record.promotion.verified) || !record.pagePublished || !record.page?.consent || !record.consent || !['approved','featured'].includes(record.status)))) return null;
  const page = record.page || {};
  return { sponsored:record.promotion?.verified === true, featured:record.status === 'featured', ...(record.plan === 'member' ? { member:true } : record.plan === 'starter' ? { starter:true } : {}), ...(record.submitterRole === 'hunter' ? { hunted:true } : {}), id:record.id, slug:record.slug || pageSlug(record), name:record.name, description:record.description, creator:record.creator, category:projectCategory(record), website:safeUrl(record.url), pricing:record.pricing, date:record.date, publishedAt:record.publishedAt, bio:page.bio || '', logo:draft ? '' : projectDisplayLogo(record), ctaLabel:page.ctaLabel || 'Visit project', ctaUrl:safeUrl(page.ctaUrl || record.url), socialUrl:safeUrl(record.socialUrl), image:record.image ? (draft ? record.image : `/api/project-page?slug=${record.slug}&asset=primary`) : '', alt:page.alt || `${record.name} screenshot`, hasPrimaryScreenshot: Boolean(record.image && page.alt), gallery:(page.gallery || []).map((item,index)=>({alt:item.alt,image:draft?item.image:`/api/project-page?slug=${record.slug}&asset=${index}`})) };
}
const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
// With " | Digivated" the whole title stays under 70 characters, so search results show it in full.
const TITLE_MAX = 58;
export function launchHeadline(item) {
  const name = String(item?.name || '').replace(/\s+/g, ' ').trim();
  const source = String(item?.bio || item?.description || '').replace(/\s+/g, ' ').trim();
  if (!name) return clipPhrase(source, TITLE_MAX) || 'Project';
  if (!source || source.toLowerCase() === name.toLowerCase()) return clipPhrase(name, TITLE_MAX);
  if (source.toLowerCase().startsWith(name.toLowerCase())) return clipPhrase(source, TITLE_MAX);
  const room = TITLE_MAX - name.length - 2;
  return room < 20 ? clipPhrase(name, TITLE_MAX) : `${name}: ${clipPhrase(source, room)}`;
}
// The maker's description, with who made it and where it is listed when there is room.
export function projectMetaDescription(item, categoryName = '') {
  const base = clipPhrase(item?.description, 155);
  if (!base || base.length >= 110) return base;
  const creator = String(item?.maker?.name || item?.creator || '').replace(/\s+/g, ' ').trim().slice(0, 60);
  const context = [creator && !item?.hunted ? `Made by ${creator}.` : '', categoryName ? `Listed in ${categoryName} on Digivated.` : 'Launched on Digivated.'].filter(Boolean).join(' ');
  return clipPhrase(`${base}${/[.!?]$/.test(base) ? '' : '.'} ${context}`, 160);
}
function relatedSummary(value) {
  const summary = String(value || '').trim().replace(/\s+/g, ' ');
  return summary.length > 100 ? `${summary.slice(0, 99).trimEnd()}…` : summary;
}
function relatedArt(item) {
  const name = String(item.name || '?');
  let tone = 0;
  for (const c of name) tone = (tone * 31 + c.codePointAt(0)) >>> 0;
  const src = thumbSrc(String(item.image || ''));
  const local = src.startsWith('/');
  return `<span class="launch-related-art dg-project-art" aria-hidden="true"><span class="dg-monogram" data-tone="${tone % 6}"${local ? ' hidden' : ''}>${escape(name.slice(0, 2).toUpperCase())}</span>${local ? `<img alt="" width="44" height="44" loading="lazy" decoding="async" src="${escape(src)}">` : ''}</span>`;
}
function relatedMarkup(related) {
  const items = Array.isArray(related) ? related.filter(item => item?.name && item?.path).slice(0, 4) : [];
  if (!items.length) return '<ul class="launch-related-list" hidden></ul>';
  return `<ul class="launch-related-list">${items.map(item => `<li><a href="${escape(item.path)}" aria-label="${escape(item.name)}">${relatedArt(item)}<span><strong>${escape(item.name)}</strong><small>${escape(relatedSummary(item.description))}</small></span></a></li>`).join('')}</ul>`;
}
/** @param {object} item @param {{draft?: boolean, origin?: string, template?: string}} [options] */
export async function renderLaunch(item, { draft = false, origin = 'https://digivated.com', template } = {}) {
  const e = escape, canonical = new URL(item.path || `/projects/${item.slug}`, origin).href;
  const screenshots = [
    ...(item.image ? [{ image: item.image, alt: item.alt, kind: 'primary' }] : []),
    ...item.gallery.map((shot, index) => ({ image: shot.image, alt: shot.alt, kind: 'gallery', index })),
  ];
  // A primary upload can be a logo. The page editor can identify it as a screenshot.
  const cover = item.hasPrimaryScreenshot ? screenshots[0] : item.gallery[0];
  const website = safeUrl(item.website || item.ctaUrl);
  const destination = safeUrl(item.ctaUrl) || website;
  // Outbound clicks from a published page count as a visit for feedback points (visit-feedback.js).
  const visitAttrs = draft || !item.id ? '' : ` data-visit-project="${e(item.id)}" data-visit-name="${e(item.name)}"${/^\/[^/]/.test(item.logo || '') ? ` data-visit-image="${e(item.logo)}"` : ''}`;
  const date = item.publishedAt || item.date;
  const listedDate = date && Number.isFinite(Date.parse(date)) ? new Date(date) : null;
  const categoryName = projectCategory({ id: item.id, name: item.name, description: item.description, category: item.category });
  const categoryHref = categoryPath(categoryName);
  const sections = [
    ['overview', 'Overview'],
    ...(screenshots.length ? [['gallery', 'Gallery']] : []),
    ['details', 'Details'],
    ...(draft ? [] : [['feedback', 'Discussion'], ['similar', 'Similar']]),
  ];
  const gold = isGoldListing(item);
  const hunted = item.hunted === true;
  const marks = projectMarks(item).map(key => `<span class="launch-mark${key === 'member' || key === 'starter' ? ' is-gold' : ''}">${e(PROJECT_MARK_LABEL[key])}</span>`).join('');
  const draftNotice = draft
    ? '<p class="launch-draft" role="status">Private draft preview. Only an explicit Publish launch page action makes this public.</p>'
    : '';
  const vote = draft ? '' : `<button type="button" class="launch-vote" data-like-type="project" data-like-id="${e(item.id)}" data-show-zero aria-pressed="false" aria-label="Upvote this project">${lineIconMarkup('caret', 18)}<span class="launch-vote-label" data-launch-vote-label>Upvote</span><span data-like-count hidden></span></button>`;
  const shareTitle = encodeURIComponent(launchCaption(item));
  const shareUrl = encodeURIComponent(canonical);
  const shareControls = draft ? '' : `<div class="launch-share">
    <a class="launch-share-btn" href="https://x.com/intent/post?text=${shareTitle}&amp;url=${shareUrl}" target="_blank" rel="noopener noreferrer" aria-label="Share on X">${brandSvg('x', 14)}<span>X</span></a>
    <a class="launch-share-btn" href="https://www.linkedin.com/sharing/share-offsite/?url=${shareUrl}" target="_blank" rel="noopener noreferrer" aria-label="Share on LinkedIn"><span>LinkedIn</span></a>
    <button type="button" class="launch-share-btn" data-save-type="project" data-save-id="${e(item.id)}">${lineIconMarkup('bookmark', 15)}<span>Save</span></button>
    <button type="button" class="launch-share-btn" data-copy-link>${lineIconMarkup('link', 15)}<span>Copy link</span></button>
    <button type="button" class="launch-share-btn" data-share-sheet>${lineIconMarkup('share', 15)}<span>Share</span></button>
    <button type="button" class="launch-share-btn" data-native-share hidden>Share</button>
    <p class="launch-share-status" role="status" data-share-status></p>
  </div>`;
  const maker = !draft && !hunted && item.maker && /^[0-9a-f-]{36}$/i.test(item.maker.id) ? item.maker : null;
  const submitter = !draft && hunted && item.submitter && /^[0-9a-f-]{36}$/i.test(item.submitter.id) ? item.submitter : null;
  const makerHref = maker ? creatorPath(maker) : '';
  const submitterHref = submitter ? creatorPath(submitter) : '';
  const socialHref = (() => { try { const u = new URL(item.socialUrl || ''); return ['https:', 'http:'].includes(u.protocol) ? u : null; } catch { return null; } })();
  const creatorName = String(item.creator || '').trim().slice(0, 60);
  const avatar = (name, logoId, hasLogo, cls = 'launch-maker-avatar') => `<span class="${cls}" aria-hidden="true"><span>${e(String(name || '?').slice(0, 1).toUpperCase())}</span>${hasLogo ? `<img src="/api/creator-profile?logo=${e(logoId)}" alt="" width="48" height="48" loading="lazy" decoding="async">` : ''}</span>`;
  const claimHref = `mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent(`Claim ${item.name} on Digivated`)}&body=${encodeURIComponent(`Hi, I made ${item.name} (${canonical}) and would like to claim the listing.`)}`;
  let personCard = '';
  if (hunted && !draft) {
    personCard = `<div class="launch-maker launch-maker--hunted">
        ${submitter ? `<a class="launch-maker-profile" href="${e(submitterHref)}">` : '<div class="launch-maker-profile">'}
          ${avatar(submitter?.name || creatorName, submitter?.id, submitter?.hasLogo)}
          <span class="launch-maker-copy">
            <span class="launch-maker-kicker">Submitted by</span>
            <span class="launch-maker-name"><strong>${e(submitter?.name || creatorName || 'A Digivated member')}</strong></span>
            <span class="launch-maker-meta">Shared this product. The maker isn’t on Digivated yet.</span>
          </span>
        ${submitter ? '</a>' : '</div>'}
        <div class="launch-maker-actions"><a class="launch-maker-view" href="${e(claimHref)}">Is this yours? Claim it</a></div>
      </div>`;
  } else if (maker) {
    personCard = `<div class="launch-maker" data-launch-maker="${e(maker.id)}">
        <a class="launch-maker-profile" href="${e(makerHref)}">
          ${avatar(maker.name, maker.id, maker.hasLogo)}
          <span class="launch-maker-copy">
            <span class="launch-maker-kicker">Made by</span>
            <span class="launch-maker-name"><strong>${e(maker.name)}</strong><span class="launch-maker-role" data-maker-role hidden></span></span>
            <span class="launch-maker-meta" data-maker-meta>${e(maker.headline || 'View profile')}</span>
          </span>
        </a>
        <div class="launch-maker-actions" data-maker-actions><a class="launch-maker-view" href="${e(makerHref)}">Profile</a></div>
      </div>`;
  } else if (!draft && creatorName) {
    personCard = `<div class="launch-maker launch-maker--guest">
        <div class="launch-maker-profile">
          ${avatar(creatorName)}
          <span class="launch-maker-copy">
            <span class="launch-maker-kicker">Made by</span>
            <span class="launch-maker-name"><strong>${e(creatorName)}</strong></span>
            <span class="launch-maker-meta">${socialHref ? e(socialHref.hostname.replace(/^www\./, '')) : 'Not on Digivated yet'}</span>
          </span>
        </div>
        ${socialHref ? `<div class="launch-maker-actions"><a class="launch-maker-view" href="${e(socialHref.href)}" target="_blank" rel="noopener noreferrer">Their profile ${lineIconMarkup('external', 14)}</a></div>` : ''}
      </div>`;
  }
  const gallery = screenshots.length ? `<section id="gallery" class="launch-panel launch-media" aria-labelledby="launch-gallery-title">
    <h2 id="launch-gallery-title">Gallery</h2>
    <div class="launch-reel" data-launch-reel tabindex="0" role="region" aria-roledescription="carousel" aria-label="Screenshots">
      ${screenshots.map(shot => `<figure class="launch-shot" data-shot-kind="${shot.kind}"${shot.kind === 'gallery' ? ` data-gallery-index="${shot.index}"` : ''}><img src="${e(shot.image)}" alt="${e(shot.alt)}" width="1200" height="750" decoding="async" loading="lazy"><figcaption>${e(shot.alt)}</figcaption></figure>`).join('')}
    </div>
    ${screenshots.length > 1 ? `<div class="launch-dots" data-launch-dots>${screenshots.map((_, index) => `<button type="button" aria-label="Screenshot ${index + 1}"${index === 0 ? ' aria-current="true"' : ''}></button>`).join('')}</div>` : ''}
  </section>` : '';
  const personFact = hunted
    ? `<div><dt>Submitted by</dt><dd>${submitter ? `<a href="${e(submitterHref)}">${e(submitter.name)}</a>` : e(creatorName || 'A Digivated member')}</dd></div>`
    : creatorName || maker ? `<div><dt>Maker</dt><dd>${maker ? `<a href="${e(makerHref)}">${e(maker.name)}</a>` : e(creatorName)}</dd></div>` : '';
  const details = `<section id="details" class="launch-panel" aria-labelledby="launch-details-title">
    <h2 id="launch-details-title">Project details</h2>
    <dl class="launch-facts">
      <div><dt>Category</dt><dd><a href="${e(categoryHref)}">${e(categoryName)}</a></dd></div>
      ${website && website !== destination ? `<div><dt>Website</dt><dd><a href="${e(website)}"${projectLinkAttrs()}${visitAttrs}>${e(new URL(website).hostname)} ${lineIconMarkup('external', 13)}</a></dd></div>` : ''}
      ${projectPricingOptions.includes(item.pricing) ? `<div><dt>Pricing</dt><dd>${e(item.pricing)}</dd></div>` : ''}
      ${listedDate ? `<div><dt>${item.publishedAt ? 'Launched' : 'Submitted'}</dt><dd><time datetime="${listedDate.toISOString().slice(0,10)}">${e(listedDate.toLocaleDateString('en-US',{dateStyle:'medium',timeZone:'UTC'}))}</time></dd></div>` : ''}
      ${personFact}
    </dl>
    ${item.bio && !hunted ? `<div class="launch-creator"><h3>From the maker</h3><p class="launch-creator-bio">${e(item.bio)}</p></div>` : ''}
    ${item.bio && hunted ? `<div class="launch-creator"><h3>Why it was shared</h3><p class="launch-creator-bio">${e(item.bio)}</p></div>` : ''}
    ${draft ? '' : `<div class="launch-badge"><div><h3>Embed a badge</h3><p>${hunted ? 'Made this? Claim the listing first, then add the badge to your site.' : 'Add it to your site so visitors can find and upvote this launch.'}</p></div><button type="button" class="btn small" data-copy-badge>${lineIconMarkup('award', 15)}Copy embed code</button></div>`}
    ${!hunted && (maker || item.socialUrl) ? `<div class="launch-creator-links">${maker ? `<a href="${e(makerHref)}">Maker profile ${lineIconMarkup('arrow-right', 14)}</a>` : ''}${item.socialUrl ? `<a href="${e(item.socialUrl)}" target="_blank" rel="noopener noreferrer">Creator profile ${lineIconMarkup('external', 13)}</a>` : ''}</div>` : ''}
  </section>`;
  const community = draft ? '' : `<section id="feedback" class="launch-panel launch-comments" data-project-comments="${e(item.id)}" aria-labelledby="launch-comments-title" tabindex="-1">
    <h2 id="launch-comments-title">Discussion</h2>
    <p data-project-comments-message role="status">Loading discussion…</p>
    <noscript><p>Turn on JavaScript to read and join the discussion.</p></noscript>
  </section>
  <section id="similar" class="launch-panel" data-launch-related="${e(item.id)}" data-category="${e(item.category)}" aria-labelledby="launch-related-title">
    <h2 id="launch-related-title">More in ${e(categoryName)}</h2>
    ${relatedMarkup(item.related)}
    <a class="launch-category-link" href="${e(categoryHref)}">Browse category ${lineIconMarkup('arrow-right', 14)}</a>
  </section>`;
  const tagline = clipPhrase(item.description, 140);
  const domain = (() => { try { return new URL(destination || website).hostname.replace(/^www\./, ''); } catch { return ''; } })();
  const body = `${draftNotice}<article class="launch-page${gold ? ' is-gold' : ''}${hunted ? ' is-hunted' : ''}">
    <nav class="launch-breadcrumb" aria-label="Breadcrumb"><a href="/discover">Directory</a>${lineIconMarkup('chevron-right', 14)}<a href="${e(categoryHref)}">${e(categoryName)}</a></nav>
    <header class="launch-panel launch-intro">
      ${cover ? `<div class="launch-cover" aria-hidden="true"><img src="${e(cover.image)}" alt="" width="1200" height="750" fetchpriority="high" decoding="async"></div>` : ''}
      <div class="launch-hero">
        <div class="launch-identity dg-project-art"><span class="dg-monogram" aria-hidden="true"${item.logo ? ' hidden' : ''}>${e(item.name.slice(0,2).toUpperCase())}</span>${item.logo ? `<img src="${e(thumbSrc(item.logo))}" alt="${e(item.name)}" width="96" height="96" decoding="async">` : ''}</div>
        <div class="launch-hero-copy">
          <h1>${e(item.name)}${gold ? `<span class="dg-verified" title="Verified paid launch">${lineIconMarkup('check-seal', 22)}<span class="sr-only">Verified paid launch</span></span>` : ''}</h1>
          <p class="launch-tagline">${e(tagline)}</p>
          <p class="launch-byline">${hunted ? `Submitted by ${submitter ? `<a href="${e(submitterHref)}">${e(submitter.name)}</a>` : e(creatorName || 'a Digivated member')}` : `By ${maker ? `<a href="${e(makerHref)}">${e(maker.name)}</a>` : e(creatorName)}`}${domain ? ` <span class="launch-domain">${lineIconMarkup('globe', 14)}${e(domain)}</span>` : ''}</p>
          <p class="launch-labels"><a class="dg-chip" href="${e(categoryHref)}">${lineIconMarkup('tag', 12)}${e(categoryName)}</a>${projectPricingOptions.includes(item.pricing) ? `<span class="dg-chip">${e(item.pricing)}</span>` : ''}${marks}</p>
        </div>
        ${vote}
      </div>
      <div class="launch-actions">
        ${destination ? `<a class="btn primary large launch-visit" href="${e(destination)}"${projectLinkAttrs()}${visitAttrs}>${e(item.ctaLabel)} ${lineIconMarkup('external', 16)}</a>` : '<p>Project link currently unavailable.</p>'}
        ${shareControls}
      </div>
      ${personCard}
    </header>
    <nav class="launch-section-nav" aria-label="On this page">${sections.map(([id, label]) => `<a href="#${id}">${label}</a>`).join('')}</nav>
    <section id="overview" class="launch-panel launch-overview" aria-labelledby="launch-about">
      <h2 id="launch-about">What is ${e(item.name)}?</h2><p data-launch-description>${e(item.description)}</p>
    </section>
    ${gallery}
    ${details}
    ${community}
  </article>`;
  let shell = template || await readFile(new URL('./generated/project.html', import.meta.url),'utf8');
  if(draft) shell=shell.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,'');
  const templateSchema=shell.match(/<script\b[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/i)?.[1]||'';
  shell=shell.replace(/<script\b[^>]*type="application\/ld\+json"[^>]*>[\s\S]*?<\/script>/i,'');
  const shareImage = !draft && (item.image || item.logo) ? new URL(item.image || item.logo, origin).href : '';
  const schema=draft?'':launchSchemaScript({ item, canonical, description:metaDescription(item.description), templateSchema,
    category: { name: categoryName, url: new URL(categoryHref, origin).href }, image: shareImage,
    author: hunted ? null : maker ? { name: maker.name, url: new URL(makerHref, origin).href } : (String(item.creator || '').trim() ? { name: String(item.creator).trim() } : null) });
  const substitutions = {
    LAUNCH_TITLE:e(launchHeadline(item)), LAUNCH_DESCRIPTION:e(projectMetaDescription(item, categoryName)),
    'launch-template':e(canonical),
    'digivated-tech-markets-banner.png':e((item.image || item.logo) && !draft ? new URL(item.image || item.logo,origin).href : `${origin}/digivated-tech-markets-banner.png`)
  };
  const shareArt = draft ? '' : canonical + '?card=launch&v=4';
  if (shareArt) shell = shell
    .replace(/(<meta\b[^>]*(?:property|name)="(?:og:image|twitter:image)"[^>]*content=")https:\/\/digivated\.com\/share\/launch\.png(?:\?v=\d+)?(")/g, (_, start, end) => `${start}${e(shareArt)}${end}`);
  const hasOgUrl = /<meta\b[^>]*property="og:url"/.test(shell);
  return shell.replace(/LAUNCH_TITLE|LAUNCH_DESCRIPTION|https:\/\/digivated(?:\.vercel\.app|\.com)\/(launch-template|digivated-tech-markets-banner\.png)(?:\/)?/g,(match, asset)=>substitutions[asset || match])
    .replace('</head>',()=>`${schema}${hasOgUrl?'':`<meta property="og:url" content="${e(canonical)}">`}${draft?'<meta name="robots" content="noindex,nofollow">':''}</head>`)
    .replace('<!--LAUNCH_BODY-->',()=>body);
}
// Search results show about 155 characters. Cut at a word boundary and do not add an ellipsis.
export function metaDescription(text, max = 155) {
  return clipText(text, max);
}
function cachePrivate(res) {
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('Vercel-CDN-Cache-Control', 'no-store');
}
function redirect(res, location) {
  res.statusCode = 301;
  res.setHeader('Location', location);
  res.setHeader('Cache-Control', 'public, max-age=3600');
  res.setHeader('Vercel-CDN-Cache-Control', 'public, s-maxage=3600');
  res.end();
}
export function makeLaunchHandler(deps = {}) {
  return async (req,res) => {
    cachePrivate(res); res.setHeader('X-Content-Type-Options','nosniff');
    const fail = (status,message) => {cachePrivate(res);res.statusCode=status;res.setHeader('Content-Type','text/html; charset=utf-8');res.end(`<!doctype html><html lang="en"><meta name="viewport" content="width=device-width"><title>Project unavailable | Digivated</title><main><h1>${message}</h1><p><a href="/">See The Floor</a></p></main></html>`);};
    try {
      if(req.method!=='GET' && req.method!=='HEAD'){res.setHeader('Allow','GET, HEAD');return fail(405,'Method not allowed.');}
      const url=new URL(req.url,'https://digivated.invalid');
      const listingId = url.searchParams.get('listing') ?? /^\/projects\/listing\/([^/]+)\/?$/.exec(url.pathname)?.[1];
      const slug = url.searchParams.get('slug') || (!url.searchParams.has('listing') && /^\/projects\/([^/]+)\/?$/.exec(url.pathname)?.[1]) || '';
      const requestedListing = url.searchParams.has('listing') || /^\/projects\/listing\//.test(url.pathname);
      if (requestedListing ? !validId(listingId) : !/^[a-z0-9][a-z0-9-]{0,149}$/.test(slug || '')) return fail(404,'This project is not available.');
      const env=deps.env||process.env;
      if(!deps.redis && !env.SUBMISSIONS_REDIS_REST_URL)return fail(404,'This project is not available.');
      const redis=deps.redis||redisClient(env);
      let index = { map: new Map(), bySlug: new Map(), byFallback: new Map(), records: [] };
      try { index = await loadProjectSlugMap(redis); } catch { /* A readable suffix still resolves from the record itself. */ }
      let id = requestedListing ? listingId : idForSlug(index, slug);
      if (!id && !requestedListing) id = await redis(['GET', `digivated:launch-slug:${slug}`]);
      const raw = id ? await redis(['GET', storageKey('submission', id)]) : null;
      const record = raw ? JSON.parse(raw) : null;
      if (!record || record.id !== id) return fail(404,'This project is not available.');
      const project = projectPublic(record, index.map);
      const publishedPage = launchPublic(record);
      // A public project uses the readable path. A published page that is not in the
      // directory (for example after its image was removed) stays on its stored slug,
      // which Redis can still resolve.
      if (!project && !publishedPage) return fail(404,'This project is not available.');
      const canonical = project?.pageUrl || (record.slug ? `/projects/${record.slug}` : projectPathFor(record, index.map));
      const asset = url.searchParams.get('asset');
      if (asset != null) {
        if (!launchPublic(record)) return fail(404,'Screenshot unavailable.');
        const image=asset==='primary'?record.image:/^[0-2]$/.test(asset)?record.page?.gallery?.[Number(asset)]?.image:null;
        const match=image?.match(/^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/]+={0,2})$/);
        if(!match)return fail(404,'Screenshot unavailable.');
        res.setHeader('Content-Type',match[1]);
        res.setHeader('Cache-Control', 'public, max-age=3600, stale-while-revalidate=86400');
        res.setHeader('Vercel-CDN-Cache-Control', 'public, s-maxage=3600, stale-while-revalidate=86400');
        res.statusCode=200;return res.end(Buffer.from(match[2],'base64'));
      }
      // Projects that moved to The Floor live at /p/<slug>. Old links and embed badges forward there.
      const wallSlug = await (deps.wallSlugFor || wallSlugFor)(record.id).catch(() => '');
      if (wallSlug) { const query = url.search && !url.searchParams.has('asset') ? url.search : ''; res.statusCode = 301; res.setHeader('Location', `/p/${wallSlug}${query}`); res.setHeader('Cache-Control', 'public, max-age=3600'); return res.end(); }
      const requested = requestedListing ? `/projects/listing/${id}` : `/projects/${slug}`;
      if (requested !== canonical) return redirect(res, canonical);
      if (url.searchParams.get('card') === 'launch') {
        const { launchCard } = await import('./launch-card.mjs');
        const image = await launchCard({name:record.name, description:record.description, logo_url:projectDisplayLogo(record)});
        res.setHeader('Content-Type','image/png');
        res.setHeader('Cache-Control','public, max-age=120, s-maxage=600');
        res.statusCode = 200;
        return res.end(req.method === 'HEAD' ? undefined : image);
      }
      const relatedEntries = index.records
        .map(entry => projectPublic(entry, index.map))
        .filter(entry => entry && entry.id !== record.id && entry.category === (project?.category || projectCategory(record)))
        .slice(0, 4);
      const related = await Promise.all(relatedEntries.map(async entry => {
        const slug = await (deps.wallSlugFor || wallSlugFor)(entry.id).catch(() => '');
        return { name: entry.name, path: slug ? `/p/${slug}` : entry.pageUrl, description: entry.description, image: entry.image };
      }));
      const item = publishedPage ? { ...publishedPage, path: canonical, related } : {
        id: project.id, path: canonical, name: project.name, creator: project.creator,
        description: project.description, category: project.category, ctaLabel: 'Visit project',
        ctaUrl: project.url, socialUrl: project.socialUrl, logo: project.image,
        website: project.url, pricing: project.pricing, date: project.date, publishedAt: project.publishedAt,
        sponsored: project.sponsored, featured: project.status === 'featured', member: project.member, starter: project.starter, hunted: project.hunted, gallery: [], related,
      };
      res.setHeader('Content-Type','text/html; charset=utf-8');
      // Not cached at the CDN (as before PR 437): an edited, unpublished or removed launch must
      // change for everyone on the next request, and makers expect to see their saves at once.
      res.setHeader('Cache-Control', 'private, no-store');
      res.setHeader('Vercel-CDN-Cache-Control', 'no-store');
      res.statusCode=200;
      if (req.method === 'HEAD') return res.end();
      const origin=env.VERCEL_ENV==='preview' && env.VERCEL_URL?`https://${env.VERCEL_URL}`:'https://digivated.com';
      let maker=null;
      const hunted=record?.submitterRole==='hunter';
      if(hunted){
        // Shared by someone who did not make it: credit the submitter, never invent a maker profile.
        let submitter=null;
        const submitterId=String(record.accountId||'');
        if(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(submitterId)){
          try{const profile=JSON.parse(await redis(['GET',`digivated:creator:profile:${submitterId}`])||'null');
            if(isPublicProfile(profile))submitter={id:submitterId,name:String(profile.name).slice(0,60),hasLogo:!!profile.hasLogo};}catch{}
        }
        return res.end(await renderLaunch(submitter?{...item,hunted:true,submitter}:{...item,hunted:true},{origin,template:deps.template}));
      }
      let makerId=String(record?.accountId||'');
      if(!makerId&&record?.id){try{makerId=String(await redis(['GET',`digivated:submission:maker:${record.id}`])||'');}catch{}}
      if(!makerId&&record){try{makerId=await guestMakerFor(redis,record,env.SUBMISSIONS_REDIS_REST_TOKEN);}catch{makerId='';}}
      else if(makerId&&record?.creator){try{const name=String(record.creator).replace(/\s+/g,' ').trim().slice(0,60);if(name.length>=2&&await redis(['SET',`digivated:creator:profile:${makerId}`,JSON.stringify({name,bio:'',website:'',social:'',public:true,hasLogo:false,createdAt:new Date().toISOString(),updatedAt:new Date().toISOString()}),'NX']))await redis(['ZADD','digivated:creator:public','NX',Date.now(),makerId]);}catch{}}
      if(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(makerId)){
        try{const profile=JSON.parse(await redis(['GET',`digivated:creator:profile:${makerId}`])||'null');
          if(isPublicProfile(profile))maker={id:makerId,name:String(profile.name).slice(0,60),headline:String(profile.headline||'').slice(0,80),hasLogo:!!profile.hasLogo};}catch{}
      }
      res.end(await renderLaunch(maker?{...item,maker}:item,{origin,template:deps.template}));
    }catch {return fail(503,'This project is temporarily unavailable. Please try again.');}
  };
}

