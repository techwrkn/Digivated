import { previewSafe } from '../server/preview-mirror.mjs';
import { handleCheckout, handleCheckoutVerify } from '../server/v2-payments.mjs';

// POST /api/checkout creates a Stripe Checkout session.
// POST /api/checkout?action=verify verifies a completed session for GA.
export default previewSafe((req, res) => {
  const url = new URL(req.url, 'https://digivated.com');
  return url.searchParams.get('action') === 'verify'
    ? handleCheckoutVerify(req, res)
    : handleCheckout(req, res);
});
