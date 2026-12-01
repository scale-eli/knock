'use strict';
/* Who's calling, and are they on the team?

   Cloud Functions run as admin and skip the Firestore security rules, so every function checks the
   caller itself. Knock is one team per Firebase project: the team is everyone listed in
   members/{email} (the same list the app and the rules use). */

const { HttpsError } = require('firebase-functions/https');

async function requireMember(request, db) {
  const email = request.auth?.token?.email?.toLowerCase();
  if (!email) throw new HttpsError('unauthenticated', 'Sign in to Knock first.');
  const snap = await db.collection('members').doc(email).get();
  if (!snap.exists) throw new HttpsError('permission-denied', 'This account isn’t on the team.');
  const m = snap.data();
  return { email, role: m.role || 'member', name: m.name || '' };
}

async function requireOwner(request, db) {
  const m = await requireMember(request, db);
  if (m.role !== 'owner') throw new HttpsError('permission-denied', 'Only the team owner can do that.');
  return m;
}

module.exports = { requireMember, requireOwner };
