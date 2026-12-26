// Campaign tags are for owned links only. Directory listing URLs stay clean;
// directory quality is read from GA session source and medium instead.
export const CAMPAIGN_MEDIUMS = [
  'social', 'email', 'newsletter', 'directory', 'community', 'referral', 'partner',
];

const VALUE = /^[a-z0-9][a-z0-9_.-]{0,79}$/;

/**
 * Normalize one campaign value to the Digivated convention: lowercase,
 * underscores between words, no personal data and no unsafe characters.
 * Returns an empty string when the value cannot be used safely.
 */
export function normalizeCampaignValue(value) {
  if (typeof value !== 'string') return '';
  const normalized = value.trim().toLowerCase()
    .replace(/[\s-]+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '');
  return VALUE.test(normalized) ? normalized : '';
}

/**
 * Build a tagged Digivated link. Source, medium and campaign are required;
 * content is the optional placement or creative. The destination must stay
 * on digivated.com, and its existing non campaign query is preserved.
 */
export function buildCampaignUrl({ destination = '/', source, medium, campaign, content = '' } = {}) {
  let url;
  try { url = new URL(destination, 'https://digivated.com'); } catch { return ''; }
  if (url.origin !== 'https://digivated.com' || url.username || url.password) return '';

  const tags = {
    utm_source: normalizeCampaignValue(source),
    utm_medium: normalizeCampaignValue(medium),
    utm_campaign: normalizeCampaignValue(campaign),
    utm_content: normalizeCampaignValue(content),
  };
  if (!tags.utm_source || !tags.utm_campaign || !CAMPAIGN_MEDIUMS.includes(tags.utm_medium)) return '';
  if (content && !tags.utm_content) return '';

  for (const name of [...url.searchParams.keys()]) {
    if (name.startsWith('utm_') || ['email', 'token', 'session_id', 'launchId', 'ref', 'code'].includes(name)) {
      url.searchParams.delete(name);
    }
  }
  for (const [name, value] of Object.entries(tags)) {
    if (value) url.searchParams.set(name, value);
  }
  url.hash = '';
  return url.href;
}
