// What a product costs its own customers, as its maker states it. US dollars only.
// The form, the page and the structured data all read it here, so they never disagree.
export const priceModels = [['', 'Not shown'], ['free', 'Free'], ['freemium', 'Free with paid plans'], ['paid', 'Paid']];
export const pricePeriods = [['month', 'a month'], ['year', 'a year'], ['once', 'once']];
export const MAX_PRICE = 100000;
const known = (list, value) => list.some(([key]) => key && key === value);

/** Checks what a maker typed. Returns the columns to save, or the sentence to show them. */
export function readPrice({ pricing, priceAmount, pricePeriod } = {}) {
  const model = String(pricing ?? '').trim(), typed = String(priceAmount ?? '').trim().replace(/^\$/, '').replaceAll(',', '');
  const none = { price_model: model || null, price_cents: null, price_period: null };
  if (!model) return { price: none };
  if (!known(priceModels, model)) return { error: 'Choose one of the listed prices.' };
  if (model === 'free' || (model === 'freemium' && !typed)) return { price: none };
  if (!typed) return { error: 'Add the price, or choose Not shown.' };
  const cents = /^\d{1,6}(\.\d{1,2})?$/.test(typed) ? Math.round(Number(typed) * 100) : 0;
  if (cents < 1 || cents > MAX_PRICE * 100) return { error: 'Enter a price in US dollars, such as 9 or 9.99.' };
  if (!known(pricePeriods, pricePeriod)) return { error: 'Choose how often the price is paid.' };
  return { price: { price_model: model, price_cents: cents, price_period: pricePeriod } };
}

export const dollars = cents => '$' + (cents / 100).toLocaleString('en-US', { minimumFractionDigits: cents % 100 ? 2 : 0, maximumFractionDigits: 2 });

/** The price in words, or nothing when the maker has not given one. */
export function priceLabel(item) {
  if (item?.price_model === 'free') return 'Free';
  const cents = Number(item?.price_cents) || 0, period = pricePeriods.find(([key]) => key === item?.price_period)?.[1];
  const amount = cents && period ? `${dollars(cents)} ${period}` : '';
  if (item?.price_model === 'freemium') return amount ? `Free, with paid plans from ${amount}` : 'Free, with paid plans';
  return item?.price_model === 'paid' && amount ? `From ${amount}` : '';
}

/** schema.org offers for the same price. */
export function priceOffers(item) {
  if (!priceLabel(item)) return [];
  const offer = cents => ({ '@type': 'Offer', price: (cents / 100).toFixed(2), priceCurrency: 'USD' });
  const unit = { month: 'MON', year: 'ANN' }[item.price_period], cents = Number(item.price_cents) || 0;
  const paid = cents ? { ...offer(cents), ...(unit ? { priceSpecification: { '@type': 'UnitPriceSpecification', price: (cents / 100).toFixed(2), priceCurrency: 'USD', unitCode: unit } } : {}) } : null;
  return [...(item.price_model === 'paid' ? [] : [offer(0)]), ...(paid ? [paid] : [])];
}
