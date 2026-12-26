// Each group is rendered as a column, with additional groups wrapping in source order.
/** @type {Array<[string, Array<[string, string]>]>} */
export const footerSections = [
  ['Explore', [
    ['The Floor', '/'], ['Product directory', '/directory'], ['Daily archive', '/daily'],
    ['Community', '/community'], ['Makers', '/community?view=makers'], ['News', '/news'],
    ['Launch data', '/indie-launch-data'], ['Before you pay', '/is-digivated-legit'],
  ]],
  ['Launch', [
    ['Submit a product', '/submit'], ['How it works', '/how-the-floor-works'], ['Pricing', '/pricing'],
    ['Site badges', '/badges'], ['Sponsor a spot', '/sponsor-digivated'], ['Free tools', '/tools'],
    ['Tool directory', '/tool-directory'],
  ]],
  ['Guides', [
    ['Launch guide', '/how-to-launch'], ['Launch checklist', '/launch-readiness-checklist'],
    ['Find your first users', '/how-to-get-first-users'], ['Launch an AI tool', '/how-to-launch-an-ai-tool'],
    ['Launch a SaaS', '/where-to-launch-a-saas'], ['Launch a side project', '/where-to-launch-a-side-project'],
    ['Where to launch', '/where-to-launch-an-indie-product'],
  ]],
  ['Compare', [
    ['vs Product Hunt', '/digivated-vs-product-hunt'], ['vs Peerlist', '/digivated-vs-peerlist'],
    ['vs Uneed', '/digivated-vs-uneed'], ['vs Fazier', '/digivated-vs-fazier'],
    ['Product Hunt alternatives', '/product-hunt-alternatives'],
    ['Short launch queues', '/launch-platforms-no-long-queue'],
  ]],
];

const prompt = encodeURIComponent('Summarize Digivated for an indie founder using https://digivated.com/ and https://digivated.com/how-the-floor-works. Explain what The Floor ranks, how the free queue and paid launch differ, and how makers earn points. Cite your sources.');
export const summaryLinks = [
  ['ChatGPT', 'openai', 'https://chatgpt.com/?q='],
  ['Perplexity', 'perplexity-color', 'https://www.perplexity.ai/search/new?q='],
  ['Claude', 'claude-color', 'https://claude.ai/new?q='],
  ['Grok', 'grok', 'https://x.com/i/grok?text='],
  ['Google AI Mode', 'google-color', 'https://www.google.com/search?udm=50&q='],
].map(([name, icon, prefix]) => ({ name, icon, href: prefix + prompt }));
