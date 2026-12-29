import { previewSafe } from '../server/preview-mirror.mjs';
import { handleCheckout, handleCheckoutVerify } from '../server/v2-payments.mjs';
import { handlePlans } from '../server/v2-plans.mjs';

// POST /api/checkout creates a Stripe Checkout session.
// POST /api/checkout?action=verify verifies a completed session for GA.
// /api/checkout?action=plans lists the maker's renewing plans, and cancels or keeps one.
const actions = { verify: handleCheckoutVerify, plans: handlePlans };
export default previewSafe((req, res) => {
  const action = new URL(req.url, 'https://digivated.com').searchParams.get('action');
  return (Object.hasOwn(actions, action) ? actions[action] : handleCheckout)(req, res);
});
