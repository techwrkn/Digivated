// What counts as selling something. The edition without payments (no-payments.mjs) leaves out every sentence that matches.
export const OFFER = /\$\s?\d|instant(?:ly)? launch|\binstant plan\b|always on today|sponsor|wallet (?:pack|top)|payment|\bpa(?:y|id|ys|ying)\b|\b(?:buy|buys|buying|bought|purchase[sd]?)\b|checkout|stripe|refund|subscription|\bcosts?\b|\bprices?\b/i;
const parts = text => text.split(/(?<=[.!?])(?=\s+[^a-z\s])/);
/** The same text without the sentences that sell. Its lines stay lines. */
export const withoutOffers = text => text.split('\n').map(row => parts(row).filter(part => !OFFER.test(part)).join('').trim()).join('\n');
