'use strict';
/* Invoices → Stripe Checkout, and recording what Stripe says was paid.

   Money is always whole cents. An invoice is { number, customerId, repId, lineItems: [{ desc, qty,
   unitCents }], totalCents, status, ... }, written by the app. A payment is its own record in
   `payments`; the app treats an invoice as paid when its payments cover the total, so a phone with an
   older copy of the invoice can't flip it back to unpaid. */

const { HttpsError } = require('firebase-functions/https');

const lineCents = (l) => Math.round((Number(l.qty) || 0) * (Number(l.unitCents) || 0));
const invoiceTotal = (lineItems = []) => lineItems.reduce((t, l) => t + lineCents(l), 0);

// Stripe Checkout line items. Stripe wants whole-number quantities, so 1.5 hours at $80 becomes one
// line of $120 named "Labor (× 1.5)".
function checkoutLineItems(inv) {
  const items = (inv.lineItems || []).filter((l) => lineCents(l) > 0).map((l) => {
    const qty = Number(l.qty) || 0, name = String(l.desc || '').trim().slice(0, 200) || 'Service';
    const whole = Number.isInteger(qty) && qty >= 1;
    return {
      quantity: whole ? qty : 1,
      price_data: {
        currency: 'usd',
        unit_amount: whole ? Math.round(Number(l.unitCents)) : lineCents(l),
        product_data: { name: whole ? name : `${name} (× ${qty})` },
      },
    };
  });
  if (!items.length) throw new HttpsError('invalid-argument', 'Add at least one item with a price.');
  if (invoiceTotal(inv.lineItems) < 50) throw new HttpsError('invalid-argument', 'Card payments need a total of at least $0.50.');
  return items;
}

const validEmail = (e) => (typeof e === 'string' && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e.trim()) ? e.trim() : null);

// A finished Checkout Session → a payment record + the invoice marked paid. Safe to run twice for the
// same session (Stripe retries webhooks): the payment id comes from Stripe, and create() won't overwrite.
// Returns the invoice, or null if there was nothing new to record.
async function recordCheckoutPayment(db, session, now = new Date()) {
  const invoiceId = session.metadata?.invoiceId;
  if (!invoiceId || session.payment_status !== 'paid') return null;
  const invRef = db.collection('invoices').doc(invoiceId);
  const inv = (await invRef.get()).data();
  if (!inv) return null;
  const stripeId = session.payment_intent || session.id;
  const id = `stripe_${stripeId}`;
  const paidAt = now.toISOString();
  try {
    await db.collection('payments').doc(id).create({
      id, invoiceId, customerId: inv.customerId || null, amountCents: session.amount_total,
      method: 'card', stripeId, checkoutId: session.id, paidAt, recordedBy: 'stripe',
    });
  } catch (e) {
    if (e.code === 6 || e.code === 'already-exists') return null; // already recorded
    throw e;
  }
  await invRef.update({ status: 'paid', paidAt });
  return { id: invoiceId, ...inv };
}

module.exports = { lineCents, invoiceTotal, checkoutLineItems, validEmail, recordCheckoutPayment };
