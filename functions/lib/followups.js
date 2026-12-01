'use strict';
/* Follow-up reminders (step 4).

   When a rep logs a status that has "Follow up after" set (Come Back and Lead: 1 day by default), the app
   puts houses/{id}.followUp = { dueAt, repId, statusId, note }. Marking it done or logging another
   status replaces or clears it. This runs every 15 minutes and pushes the rep for follow-ups that came
   due in the last day.

   Each reminder is sent once: followUpNotices/{house}_{dueAt} is created before sending, and create()
   refuses to overwrite. That collection is server-only (the app never reads it). Changing the due time
   makes a new reminder. */

const { pushToRep } = require('./push');

const noticeId = (houseId, dueAt) => `${houseId}_${dueAt}`.replace(/[^\w.-]/g, '_');

async function sendDueFollowUps(db, messaging, now = new Date()) {
  const since = new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString();
  const snap = await db.collection('houses')
    .where('followUp.dueAt', '<=', now.toISOString())
    .where('followUp.dueAt', '>=', since)
    .get();
  let sent = 0;
  for (const doc of snap.docs) {
    const h = doc.data(), f = h.followUp;
    if (!f?.repId) continue;
    try {
      await db.collection('followUpNotices').doc(noticeId(doc.id, f.dueAt)).create({ houseId: doc.id, dueAt: f.dueAt, repId: f.repId, sentAt: now.toISOString() });
    } catch (e) {
      if (e.code === 6 || e.code === 'already-exists') continue; // already reminded
      throw e;
    }
    const status = f.statusId ? (await db.collection('statuses').doc(f.statusId).get()).data() : null;
    const body = [h.address || 'A house you knocked', status?.name, f.note].filter(Boolean).join(' · ');
    sent += await pushToRep(db, messaging, f.repId, { title: '🚪 Time to follow up', body, houseId: doc.id });
  }
  return sent;
}

module.exports = { sendDueFollowUps, noticeId };
