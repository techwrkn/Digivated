// Shows the amount only when a price needs one. Used by the launch form and the listing editor.
export function priceFields(form) {
  const { pricing, priceAmount, pricePeriod } = form.elements, amount = form.querySelector('[data-price-amount]');
  const sync = () => {
    amount.hidden = !['paid', 'freemium'].includes(pricing.value);
    priceAmount.required = pricing.value === 'paid';
    amount.querySelector('[data-price-label]').textContent = pricing.value === 'freemium' ? 'Paid plans from, in US dollars' : 'Starts at, in US dollars';
  };
  form.addEventListener('change', sync);
  sync();
  const read = () => ({ pricing: pricing.value, priceAmount: amount.hidden ? '' : priceAmount.value.trim(), pricePeriod: pricePeriod.value });
  return {
    sync, read,
    write(item = {}) {
      pricing.value = item.price_model || '';
      priceAmount.value = item.price_cents ? String(item.price_cents / 100) : '';
      pricePeriod.value = item.price_period || 'month';
      sync();
    },
    changed: item => {
      const now = read();
      return now.pricing !== (item.price_model || '') || now.priceAmount !== (item.price_cents ? String(item.price_cents / 100) : '')
        || Boolean(now.priceAmount) && now.pricePeriod !== (item.price_period || 'month');
    },
  };
}
