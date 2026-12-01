'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { invoiceTotal, checkoutLineItems, validEmail, recordCheckoutPayment } = require('./lib/money');

test('totals in cents, including part quantities', () => {
  assert.strictEqual(invoiceTotal([{ qty: 2, unitCents: 12500 }, { qty: 1.5, unitCents: 8000 }]), 37000);
  assert.strictEqual(invoiceTotal([]), 0);
});

test('Stripe line items: whole quantities stay, part quantities become one line', () => {
  const items = checkoutLineItems({ lineItems: [
    { desc: 'Window cleaning', qty: 2, unitCents: 12500 },
    { desc: 'Labor', qty: 1.5, unitCents: 8000 },
    { desc: 'Free', qty: 1, unitCents: 0 },
  ] });
  assert.deepStrictEqual(items, [
    { quantity: 2, price_data: { currency: 'usd', unit_amount: 12500, product_data: { name: 'Window cleaning' } } },
    { quantity: 1, price_data: { currency: 'usd', unit_amount: 12000, product_data: { name: 'Labor (× 1.5)' } } },
  ]);
});

test('empty or tiny invoices are refused', () => {
  assert.throws(() => checkoutLineItems({ lineItems: [] }), { code: 'invalid-argument' });
  assert.throws(() => checkoutLineItems({ lineItems: [{ desc: 'x', qty: 1, unitCents: 30 }] }), { code: 'invalid-argument' });
});

test('email check', () => {
  assert.strictEqual(validEmail(' a@b.co '), 'a@b.co');
  assert.strictEqual(validEmail('nope'), null);
  assert.strictEqual(validEmail(undefined), null);
});

// A stand-in for Firestore with create() that refuses to overwrite, like the real one.
function fakeDb(data) {
  return {
    data,
    collection: (c) => ({
      doc: (id) => ({
        get: async () => ({ data: () => data[c]?.[id] }),
        update: async (u) => { Object.assign(data[c][id], u); },
        create: async (v) => {
          data[c] ??= {};
          if (data[c][id]) { const e = new Error('exists'); e.code = 6; throw e; }
          data[c][id] = v;
        },
      }),
    }),
  };
}

test('a paid Checkout records one payment and marks the invoice paid, even if Stripe retries', async () => {
  const db = fakeDb({ invoices: { inv1: { number: 1001, customerId: 'c1', status: 'sent' } } });
  const session = { id: 'cs_1', payment_intent: 'pi_1', payment_status: 'paid', amount_total: 25000, metadata: { invoiceId: 'inv1' } };
  const now = new Date('2026-12-01T10:00:00Z');
  const inv = await recordCheckoutPayment(db, session, now);
  assert.strictEqual(inv.number, 1001);
  assert.deepStrictEqual(db.data.payments.stripe_pi_1, {
    id: 'stripe_pi_1', invoiceId: 'inv1', customerId: 'c1', amountCents: 25000, method: 'card',
    stripeId: 'pi_1', checkoutId: 'cs_1', paidAt: now.toISOString(), recordedBy: 'stripe',
  });
  assert.strictEqual(db.data.invoices.inv1.status, 'paid');
  assert.strictEqual(await recordCheckoutPayment(db, session, now), null); // retry: nothing new
  assert.strictEqual(Object.keys(db.data.payments).length, 1);
});

test('unpaid sessions and unknown invoices are ignored', async () => {
  const db = fakeDb({ invoices: {} });
  assert.strictEqual(await recordCheckoutPayment(db, { payment_status: 'unpaid', metadata: { invoiceId: 'x' } }), null);
  assert.strictEqual(await recordCheckoutPayment(db, { payment_status: 'paid', metadata: { invoiceId: 'gone' } }), null);
  assert.strictEqual(await recordCheckoutPayment(db, { payment_status: 'paid', metadata: {} }), null);
});

test('Stripe webhook signatures: the raw body verifies, a changed body does not', () => {
  const stripe = require('stripe')('sk_test_dummy');
  const secret = 'whsec_test', body = JSON.stringify({ id: 'evt_1', type: 'checkout.session.completed', data: { object: {} } });
  const header = stripe.webhooks.generateTestHeaderString({ payload: body, secret });
  assert.strictEqual(stripe.webhooks.constructEvent(Buffer.from(body), header, secret).id, 'evt_1');
  assert.throws(() => stripe.webhooks.constructEvent(Buffer.from(body.replace('evt_1', 'evt_2')), header, secret));
});
