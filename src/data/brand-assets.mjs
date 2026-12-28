// The official logo files, described once for the brand page, the sitemap, llms.txt and structured data.
// scripts/build-brand.mjs draws them into public/.
import { BLUE, INK, PAPER } from '../lib/brand.mjs';

const base = '/digivated-indie-product-launch-leaderboard';
/** Raise this after redrawing a file, so sites that keep a copy fetch the new one. */
export const BRAND_VERSION = '20261228';

export const brandAssets = {
  wordmark: {
    name: 'Digivated wordmark', use: 'For white and light backgrounds.',
    src: `${base}-wordmark.png`, width: 2400, height: 1260,
    alt: 'Digivated wordmark: the name in black, its D a rocket with a blue flame',
    files: [['SVG', `${base}-wordmark.svg`], ['Transparent PNG', `${base}-wordmark-transparent.png`], ['PNG', `${base}-wordmark.png`]],
  },
  logo: {
    name: 'Digivated logo', use: 'For icons, avatars and small spaces.',
    src: `${base}-logo.png`, width: 1024, height: 1024,
    alt: 'Digivated logo: a white rocket shaped like a D on a blue tile',
    files: [['SVG', `${base}-logo.svg`], ['PNG', `${base}-logo.png`]],
  },
  white: {
    name: 'White wordmark', use: 'For black and dark backgrounds.',
    src: `${base}-wordmark-white.png`, width: 2400, height: 1260,
    alt: 'Digivated wordmark in white with a blue flame, on black',
    files: [['SVG', `${base}-wordmark-white.svg`], ['Transparent PNG', `${base}-wordmark-white-transparent.png`]],
  },
  card: {
    name: 'Digivated social card', use: 'For link previews, posts and articles.',
    src: `${base}-social-card.png`, width: 1200, height: 630,
    alt: 'Digivated | Launch your product. Climb The Floor. Launch indie apps and AI tools, free or for $1.',
    files: [['Large PNG', `${base}-social-card-large.png`], ['PNG', `${base}-social-card.png`]],
  },
};

export const brandColors = [
  ['Flame blue', BLUE, 'The flame and the icon'],
  ['Ink', INK, 'The name and the rocket'],
  ['White', PAPER, 'The name on dark'],
  ['Action blue', '#2258dc', 'Buttons and links'],
];

export const brandWords = {
  line: 'Digivated is an indie product launch leaderboard where makers list apps and AI tools free or for $1.',
  paragraph: 'Digivated is an indie product launch platform where makers list apps, AI tools and side projects free in a daily queue or go live today for $1, then climb The Floor, a public points leaderboard.',
};

export const brandFaq = [
  { id: 'not-digivate', question: 'Is Digivated the same as Digivate?', answer: 'No. Digivated is the indie product launch leaderboard at digivated.com. It is not Digivate, a London digital agency, and it is not a residential apartment complex. It operates online with no public street address.' },
  { id: 'current-logo', question: 'Which Digivated logo is the current one?', answer: 'The blue tile with a white rocket is the current logo, and the wordmark is the name with a D that flies on a blue flame. The old black D mark is retired, so please replace it wherever you still show it.' },
  { id: 'use-in-article', question: 'Can I use the Digivated logo in an article or directory?', answer: 'Yes. The files on this page are for press, directories, comparisons and partner pages. Keep the shape and colors as they are, and link the logo to digivated.com.' },
  { id: 'site-badge', question: 'My product is on Digivated. Which image goes on my site?', answer: 'Use a site badge instead of the logo. It links to your product page, and your listing gets 30 points for as long as the badge stays up.' },
];

const site = 'https://digivated.com';
/** ImageObject for one official file. `id` is its place on the brand page. */
export const brandImageSchema = key => {
  const { name, src, width, height, alt } = brandAssets[key];
  return {
    '@type': 'ImageObject', '@id': `${site}/brand#${key}`,
    contentUrl: site + src, url: site + src, width, height, encodingFormat: 'image/png',
    name, caption: alt,
    creator: { '@type': 'Organization', '@id': `${site}/#organization`, name: 'Digivated' },
    creditText: 'Digivated', copyrightNotice: 'Digivated',
    acquireLicensePage: `${site}/brand#brand-use`,
  };
};
