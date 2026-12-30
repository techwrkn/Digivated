// Where "Add to Home Screen" lives in each phone browser. Used by src/scripts/home-guide.js.
// edge: the side of the page nearest the browser's button. from + at: its distance in px from that side of the screen.
// No edge means the button moves around too much to point at, so the steps stand alone.
const add = 'Add to Home Screen';
const GUIDES = {
  // iOS 27, Compact: Share sits behind the three lines at the left end of the address bar.
  'safari-lines': { edge: 'bottom', from: 'left', at: 115, steps: [['lines', 'Tap this below'], ['share', 'Share'], ['add', add]] },
  // iOS 26, Compact: three dots at the right of the address bar.
  'safari-dots': { edge: 'bottom', from: 'right', at: 58, steps: [['dots', 'Tap this below'], ['share', 'Share'], ['add', add]] },
  // iOS 18 and older: Share is in the middle of the bottom bar.
  'safari-share': { edge: 'bottom', from: 'middle', at: 0, steps: [['share', 'Tap this below'], ['add', add]] },
  'chrome-ios': { edge: 'top', from: 'right', at: 34, steps: [['share', 'Tap this above'], ['add', add]] },
  'chrome-android': { edge: 'top', from: 'right', at: 24, steps: [['more', 'Tap this above'], ['add', 'Add to Home screen']] },
  'other-ios': { steps: [['dots', 'Open the browser menu'], ['share', 'Share'], ['add', add]] },
  'other-android': { steps: [['more', 'Open the browser menu'], ['add', 'Add to Home screen']] },
};

/** The guide for a phone browser, or null on a computer, a tablet, or inside another app, where a page can't be added. */
export function homeGuide(agent = '') {
  const pick = id => ({ id, ...GUIDES[id] });
  if (/bot\b|crawl|spider|lighthouse/i.test(agent)) return null;
  if (/Twitter|FBA[NV]|Instagram|Threads|Snapchat|TikTok|musical_ly|LinkedIn|Pinterest|Reddit|\bLine\/|GSA\/|; wv\)/i.test(agent)) return null;
  if (/iPhone|iPod/.test(agent)) {
    if (/CriOS/.test(agent)) return pick('chrome-ios');
    if (/FxiOS|EdgiOS|OPiOS|OPT\/|DuckDuckGo|Brave|YaBrowser/i.test(agent)) return pick('other-ios');
    // Safari freezes the iOS number it reports, so only Version/ can be trusted. A page inside an app has none.
    const version = Number(agent.match(/Version\/(\d+)/)?.[1]);
    if (!version || !/Safari\//.test(agent)) return null;
    return pick(version >= 27 ? 'safari-lines' : version === 26 ? 'safari-dots' : 'safari-share');
  }
  if (/Android/.test(agent) && /Mobile/.test(agent)) {
    return pick(/Chrome\//.test(agent) && !/SamsungBrowser|EdgA|OPR\/|Firefox|DuckDuckGo|YaBrowser|Version\//.test(agent) ? 'chrome-android' : 'other-android');
  }
  return null;
}

/** Pages where someone is in the middle of something. The guide waits for the next page. */
export const busyPage = path => /^\/(submit|login|checkout|dashboard|welcome|connect|emails|admin)(\/|$)/.test(path);

/** A pen stroke with one loop, from a step to the browser's button, and the head that ends it. */
export function penArrow({ from, to, width }) {
  const n = value => Math.round(value * 10) / 10;
  const up = to.y < from.y ? -1 : 1;
  const loop = { x: width - 62, y: from.y + (to.y - from.y) * .42 };
  const turn = { x: to.x + (to.x < width * .6 ? 24 : -22), y: to.y - up * 78 };
  const line = [
    `M${n(from.x)} ${n(from.y)}`,
    `C${n(from.x + 34)} ${n(from.y - up * 10)} ${n(loop.x + 34)} ${n(from.y - up * 6)} ${n(loop.x + 25)} ${n(loop.y - up * 6)}`,
    `C${n(loop.x + 18)} ${n(loop.y + up * 22)} ${n(loop.x - 22)} ${n(loop.y + up * 24)} ${n(loop.x - 21)} ${n(loop.y + up * 2)}`,
    `C${n(loop.x - 20)} ${n(loop.y - up * 20)} ${n(loop.x + 14)} ${n(loop.y - up * 18)} ${n(loop.x + 8)} ${n(loop.y + up * 14)}`,
    `C${n(loop.x)} ${n(loop.y + up * 66)} ${n(turn.x)} ${n(turn.y)} ${n(to.x)} ${n(to.y)}`,
  ].join('');
  const angle = Math.atan2(to.y - turn.y, to.x - turn.x);
  const barb = (lean, size) => `${n(to.x - size * Math.cos(angle + lean))} ${n(to.y - size * Math.sin(angle + lean))}`;
  return { line, head: `M${barb(.62, 19)}L${n(to.x)} ${n(to.y)}L${barb(-.52, 21)}`, lean: { x: n(Math.cos(angle) * 6), y: n(Math.sin(angle) * 6) } };
}
