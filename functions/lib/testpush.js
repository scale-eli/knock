'use strict';
/* Settings → Notifications → Send test: a notification to the caller's own phones, sent after a short
   wait so they can close Knock first (the app hides notifications while it's open on screen). */

const DELAY_MS = 15000;

async function sendTestPush(db, messaging, email, { wait = (ms) => new Promise((r) => setTimeout(r, ms)) } = {}) {
  const tokens = (await db.collection('pushTokens').where('email', '==', email).get()).docs.map((d) => d.id);
  if (!tokens.length) return { phones: 0, delivered: 0 };
  await wait(DELAY_MS);
  const r = await messaging.sendEachForMulticast({
    tokens,
    data: { title: '🔔 Knock test', body: 'Notifications are working on this phone.', houseId: '' },
  });
  await Promise.all(r.responses.map((x, i) => (x.error?.code === 'messaging/registration-token-not-registered' ? db.collection('pushTokens').doc(tokens[i]).delete() : null)));
  return { phones: tokens.length, delivered: r.successCount, errors: r.responses.filter((x) => x.error).map((x) => x.error.code) };
}

module.exports = { sendTestPush, DELAY_MS };
