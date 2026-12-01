'use strict';
/* A simple daily allowance per person, so a stuck button or a leaked login can't run up the AI bill.
   aiUsage/{email}_{YYYY-MM-DD} = { count } (server-only; the app never reads it). */

const { HttpsError } = require('firebase-functions/https');

async function takeDailyAllowance(db, email, limit, now = new Date()) {
  const ref = db.collection('aiUsage').doc(`${email}_${now.toISOString().slice(0, 10)}`.replace(/[^\w.@-]/g, '_'));
  const used = await db.runTransaction(async (tx) => {
    const count = ((await tx.get(ref)).data()?.count || 0) + 1;
    if (count > limit) return count;
    tx.set(ref, { email, count, updatedAt: now.toISOString() });
    return count;
  });
  if (used > limit) throw new HttpsError('resource-exhausted', `That’s the limit of ${limit} questions for today. It resets tomorrow.`);
  return limit - used;
}

module.exports = { takeDailyAllowance };
