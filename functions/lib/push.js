'use strict';
/* Push notifications to a rep's phones. Phones register in pushTokens/{token} = { email, ... } when the
   rep turns on notifications in Settings; the app's service worker shows { title, body, houseId } and
   opens that house when tapped. */

async function tokensForRep(db, repId) {
  if (!repId) return [];
  const rep = (await db.collection('reps').doc(repId).get()).data();
  if (!rep?.email) return [];
  return (await db.collection('pushTokens').where('email', '==', rep.email).get()).docs.map((d) => d.id);
}

// Sends to every phone of one rep; forgets phones that no longer accept pushes. Returns how many got it.
async function pushToRep(db, messaging, repId, { title, body, houseId = '' }) {
  const tokens = await tokensForRep(db, repId);
  if (!tokens.length) return 0;
  const r = await messaging.sendEachForMulticast({ tokens, data: { title, body, houseId } });
  await Promise.all(r.responses.map((x, i) => (x.error?.code === 'messaging/registration-token-not-registered' ? db.collection('pushTokens').doc(tokens[i]).delete() : null)));
  return r.successCount;
}

module.exports = { tokensForRep, pushToRep };
