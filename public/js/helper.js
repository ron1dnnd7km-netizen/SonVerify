// =======================================================================
// helper.js — small shared utilities for the Sonverify front-end.
// =======================================================================
//
// CORRECTION APPLIED:
// This file previously contained a DUPLICATE `async function processDeposit()`
// declared twice back-to-back. That was a bug:
//   1. Two declarations of the same function — the second silently overwrote
//      the first (a debug stub), which is confusing and a classic copy-paste
//      error.
//   2. The body was functionally WRONG for this codebase:
//        - it branched on `selectedPaymentMethod === 'kora'`, but the deposit
//          UI (see js/pages.js, selectPaymentMethod) sets the Bank/Card option
//          to `'stripe'`, so that branch would never run;
//        - it expected the server to return `public_key`, `reference`, `amount`,
//          `currency`, `email`, `redirect_url` and built a Kora URL client-side,
//          but the server endpoint `POST /api/deposit/kora` (see index.js)
//          actually returns `{ payment_link, reference }` where `payment_link`
//          is KoraPay's ready-made `checkout_url`.
//
// The canonical, correct `processDeposit` already lives in js/pages.js — it
// branches on `'stripe'` -> `/api/deposit/kora` -> redirects to `payment_link`,
// and on `'usdt'` / `'crypto'` -> `/api/deposit/plisio` -> `invoice_url`.
//
// Therefore `processDeposit` has been REMOVED from this file. Do NOT re-add it
// here unless you also delete it from js/pages.js, otherwise you will reintroduce
// a duplicate declaration (the last-loaded script wins, silently masking bugs).
//
// This file is intentionally kept lightweight. Add only truly shared, stateless
// helpers here — never a function that is already defined in pages.js / app.js.
// =======================================================================

// Example of a safe, shared helper (kept generic on purpose):
function clampAmount(value, min, max) {
  var n = parseFloat(value);
  if (isNaN(n)) return min;
  if (n < min) return min;
  if (max != null && n > max) return max;
  return n;
}

// Expose for any page that wants a consistent minimum-deposit guard message.
function getDepositMinMessage(method) {
  if (method === 'usdt') return 'Minimum for USDT TRC-20 is $5.00';
  return 'Minimum deposit is $2.00';
}
