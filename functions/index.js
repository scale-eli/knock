'use strict';
/* Knock's server: Firebase Cloud Functions in the knock-817e0 project.

   The app is a static site and can't keep a secret, so anything that needs one (Stripe, Twilio, email,
   the AI key) runs here. Secrets live in Secret Manager (firebase functions:secrets:set NAME), never
   in this code.

   These functions are the "knock-server" codebase (see firebase.json). Deploying them leaves alone
   any functions deployed from elsewhere, like saleAlert. */

const { setGlobalOptions } = require('firebase-functions');
const { onCall, onRequest, HttpsError } = require('firebase-functions/https');
const { defineSecret } = require('firebase-functions/params');
const logger = require('firebase-functions/logger');
const { initializeApp } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const { getMessaging } = require('firebase-admin/messaging');
const { requireMember } = require('./lib/guard');
const { invoiceTotal, checkoutLineItems, validEmail, recordCheckoutPayment } = require('./lib/money');

initializeApp();
setGlobalOptions({ region: 'us-central1', maxInstances: 10 });

const APP_URL = 'https://scale-eli.github.io/knock/';
const STRIPE_SECRET = defineSecret('STRIPE_SECRET');
const STRIPE_WEBHOOK_SECRET = defineSecret('STRIPE_WEBHOOK_SECRET');
let stripeClient;
const stripe = () => (stripeClient ??= require('stripe')(STRIPE_SECRET.value()));

// Step 1: proves the app → server wiring and the team check. Settings → Server → Test.
exports.hello = onCall(async (request) => {
  const m = await requireMember(request, getFirestore());
  return { ok: true, email: m.email, role: m.role, serverTime: new Date().toISOString() };
});

/* ---------- money ---------- */

// A Stripe payment page for one invoice; the rep texts or shares the link. Reuses the last link while
// it's still open and the amount hasn't changed.
exports.createCheckoutLink = onCall({ secrets: [STRIPE_SECRET] }, async (request) => {
  const db = getFirestore();
  await requireMember(request, db);
  const invoiceId = String(request.data?.invoiceId || '');
  if (!invoiceId) throw new HttpsError('invalid-argument', 'Which invoice?');
  const ref = db.collection('invoices').doc(invoiceId);
  const inv = (await ref.get()).data();
  if (!inv) throw new HttpsError('not-found', 'That invoice hasn’t reached the server yet. Try again in a moment.');
  if (inv.status === 'void') throw new HttpsError('failed-precondition', 'This invoice is void.');
  const paid = await db.collection('payments').where('invoiceId', '==', invoiceId).get();
  const total = invoiceTotal(inv.lineItems);
  if (paid.docs.reduce((t, d) => t + (d.data().amountCents || 0), 0) >= total) throw new HttpsError('failed-precondition', 'This invoice is already paid.');
  const lineItems = checkoutLineItems(inv);

  if (inv.checkoutUrl && inv.checkoutCents === total && inv.checkoutExpiresAt > Date.now() + 60 * 60 * 1000) {
    return { url: inv.checkoutUrl, expiresAt: inv.checkoutExpiresAt };
  }
  const customer = inv.customerId ? (await db.collection('customers').doc(inv.customerId).get()).data() : null;
  const n = encodeURIComponent(inv.number || '');
  const session = await stripe().checkout.sessions.create({
    mode: 'payment',
    line_items: lineItems,
    customer_email: validEmail(customer?.email) || undefined,
    metadata: { invoiceId, number: String(inv.number || '') },
    payment_intent_data: { metadata: { invoiceId }, description: `Invoice #${inv.number || ''}` },
    success_url: `${APP_URL}paid.html?n=${n}`,
    cancel_url: `${APP_URL}paid.html?n=${n}&canceled=1`,
    expires_at: Math.floor(Date.now() / 1000) + 23 * 60 * 60, // Stripe allows up to 24 hours
  });
  const expiresAt = session.expires_at * 1000;
  await ref.update({
    stripeCheckoutId: session.id, checkoutUrl: session.url, checkoutCents: total, checkoutExpiresAt: expiresAt,
    ...(inv.status === 'draft' || !inv.status ? { status: 'sent', sentAt: new Date().toISOString() } : {}),
  });
  return { url: session.url, expiresAt };
});

// Stripe tells us when a payment page was paid. Set this URL as a webhook in the Stripe dashboard for
// checkout.session.completed and checkout.session.async_payment_succeeded.
exports.stripeWebhook = onRequest({ secrets: [STRIPE_SECRET, STRIPE_WEBHOOK_SECRET] }, async (req, res) => {
  if (req.method !== 'POST') { res.status(405).send('POST only'); return; }
  let event;
  try {
    event = stripe().webhooks.constructEvent(req.rawBody, req.get('stripe-signature'), STRIPE_WEBHOOK_SECRET.value());
  } catch (e) {
    logger.warn('Stripe webhook signature check failed', e.message);
    res.status(400).send('Bad signature');
    return;
  }
  if (event.type === 'checkout.session.completed' || event.type === 'checkout.session.async_payment_succeeded') {
    const db = getFirestore(), session = event.data.object;
    const inv = await recordCheckoutPayment(db, session);
    if (inv) await notifyRep(db, inv, session.amount_total).catch((e) => logger.warn('Paid push failed', e.message));
  }
  res.json({ received: true });
});

// "💵 Invoice #1004 paid" to the phones of the rep who wrote the invoice (if they turned on alerts).
async function notifyRep(db, inv, amountCents) {
  const rep = inv.repId ? (await db.collection('reps').doc(inv.repId).get()).data() : null;
  if (!rep?.email) return;
  const tokens = (await db.collection('pushTokens').where('email', '==', rep.email).get()).docs.map((d) => d.id);
  if (!tokens.length) return;
  const customer = inv.customerId ? (await db.collection('customers').doc(inv.customerId).get()).data() : null;
  const who = [customer?.firstName, customer?.lastName].filter(Boolean).join(' ');
  const dollars = `$${(amountCents / 100).toFixed(2)}`;
  const r = await getMessaging().sendEachForMulticast({
    tokens,
    data: { title: `💵 Invoice #${inv.number || ''} paid`, body: `${dollars}${who ? ` from ${who}` : ''}`, houseId: customer?.houseId || '' },
  });
  // Forget phones that no longer accept pushes.
  await Promise.all(r.responses.map((x, i) => (x.error?.code === 'messaging/registration-token-not-registered' ? db.collection('pushTokens').doc(tokens[i]).delete() : null)));
}
