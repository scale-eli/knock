'use strict';
/* Step 7: the "Ask Knock" callable. The work is in lib/assistant.js. Loading this file declares the
   ANTHROPIC_KEY secret, so deploying with ASSISTANT_ON asks for it (an API key from
   console.anthropic.com). */

const { onCall, HttpsError } = require('firebase-functions/https');
const { defineSecret } = require('firebase-functions/params');
const logger = require('firebase-functions/logger');
const { getFirestore } = require('firebase-admin/firestore');
const Anthropic = require('@anthropic-ai/sdk').default;
const { requireMember } = require('./lib/guard');
const { takeDailyAllowance } = require('./lib/limits');
const { askKnock } = require('./lib/assistant');

const ANTHROPIC_KEY = defineSecret('ANTHROPIC_KEY');
const DAILY_QUESTIONS = 60; // per person
let client;

const isoOr = (v, fallback) => (typeof v === 'string' && !Number.isNaN(Date.parse(v)) ? new Date(v).toISOString() : fallback);

exports.askKnock = onCall({ secrets: [ANTHROPIC_KEY], timeoutSeconds: 120 }, async (request) => {
  const db = getFirestore();
  const member = await requireMember(request, db);
  const d = request.data || {};
  const question = typeof d.message === 'string' ? d.message.trim() : '';
  if (!question) throw new HttpsError('invalid-argument', 'Ask a question.');
  const left = await takeDailyAllowance(db, member.email, DAILY_QUESTIONS);

  // The app's clock and day boundaries (it knows the rep's time zone; the server runs in UTC).
  const now = new Date().toISOString(), c = d.clock || {};
  const tzOffset = Number.isFinite(c.tzOffset) && Math.abs(c.tzOffset) <= 840 ? c.tzOffset : 0;
  const midnight = new Date(now.slice(0, 10)).toISOString();
  const clock = {
    now, tzOffset,
    todayStart: isoOr(c.todayStart, midnight), weekStart: isoOr(c.weekStart, midnight), monthStart: isoOr(c.monthStart, midnight),
  };
  const me = (await db.collection('reps').where('email', '==', member.email).limit(1).get()).docs.map((x) => ({ ...x.data(), id: x.id }))[0] || null;

  client ??= new Anthropic({ apiKey: ANTHROPIC_KEY.value() });
  try {
    const out = await askKnock(client, { db, me, role: member.role, clock, proposals: [] }, question, Array.isArray(d.history) ? d.history : []);
    return { ...out, questionsLeft: left };
  } catch (e) {
    logger.error('askKnock failed', e);
    if (e instanceof Anthropic.AuthenticationError) throw new HttpsError('failed-precondition', 'The assistant’s API key isn’t set up correctly.');
    if (e instanceof Anthropic.RateLimitError) throw new HttpsError('resource-exhausted', 'The assistant is busy. Try again in a minute.');
    if (e instanceof Anthropic.APIError) throw new HttpsError('unavailable', 'The assistant couldn’t answer right now. Try again.');
    throw new HttpsError('internal', 'Something went wrong answering that.');
  }
});
