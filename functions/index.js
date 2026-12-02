'use strict';
/* Knock's server: Firebase Cloud Functions in the knock-817e0 project.

   The app is a static site and can't keep a secret, so anything that needs one (Stripe, Twilio, email,
   the AI key) runs here. Secrets live in Secret Manager (firebase functions:secrets:set NAME), never
   in this code.

   These functions are the "knock-server" codebase (see firebase.json). Deploying them leaves alone
   any functions deployed from elsewhere, like saleAlert. */

const { setGlobalOptions } = require('firebase-functions');
const { onCall } = require('firebase-functions/https');
const { onSchedule } = require('firebase-functions/scheduler');
const { initializeApp } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const { getMessaging } = require('firebase-admin/messaging');
const { requireMember } = require('./lib/guard');
const { sendDueFollowUps } = require('./lib/followups');
const { sendTestPush } = require('./lib/testpush');

initializeApp();
setGlobalOptions({ region: 'us-central1', maxInstances: 10 });

// Step 1: proves the app → server wiring and the team check. Settings → Server → Test.
exports.hello = onCall(async (request) => {
  const m = await requireMember(request, getFirestore());
  return { ok: true, email: m.email, role: m.role, serverTime: new Date().toISOString() };
});

// Settings → Notifications → Send test: notifies the caller's own phones ~15 seconds later.
exports.testPush = onCall({ timeoutSeconds: 60 }, async (request) => {
  const db = getFirestore();
  const m = await requireMember(request, db);
  return sendTestPush(db, getMessaging(), m.email);
});

// Step 4: follow-up reminders. Pushes reps when a "Come Back" / "Lead" follow-up comes due.
exports.followUpReminders = onSchedule({ schedule: 'every 15 minutes', retryCount: 0 }, async () => {
  await sendDueFollowUps(getFirestore(), getMessaging(), new Date());
});

// Step 7: "Ask Knock", the AI assistant. Needs the ANTHROPIC_KEY secret (see functions/README.md).
const ASSISTANT_ON = true;
if (ASSISTANT_ON) Object.assign(exports, require('./assistant'));

// Step 2 (invoices + Stripe payment links) is built but OFF until Stripe is set up. To turn it on, set
// this to true (and PAYMENTS_ON in the app's cloud.js), then follow functions/README.md "Step 2".
const PAYMENTS_ON = false;
if (PAYMENTS_ON) Object.assign(exports, require('./payments'));
