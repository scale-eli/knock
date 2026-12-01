'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { sendDueFollowUps, noticeId } = require('./lib/followups');

// A stand-in for Firestore: docs by collection, where() on dotted fields, create() that won't overwrite.
function fakeDb(data) {
  const field = (o, path) => path.split('.').reduce((v, k) => v?.[k], o);
  const cmp = { '<=': (a, b) => typeof a === typeof b && a <= b, '>=': (a, b) => typeof a === typeof b && a >= b, '==': (a, b) => a === b };
  const query = (c, filters) => ({
    where: (f, op, v) => query(c, [...filters, [f, op, v]]),
    get: async () => ({
      docs: Object.entries(data[c] || {})
        .filter(([, d]) => filters.every(([f, op, v]) => cmp[op](field(d, f), v)))
        .map(([id, d]) => ({ id, data: () => d })),
    }),
  });
  return {
    data,
    collection: (c) => ({
      ...query(c, []),
      doc: (id) => ({
        get: async () => ({ data: () => data[c]?.[id] }),
        delete: async () => { delete data[c][id]; },
        create: async (v) => {
          data[c] ??= {};
          if (data[c][id]) { const e = new Error('exists'); e.code = 6; throw e; }
          data[c][id] = v;
        },
      }),
    }),
  };
}

function fakeMessaging(dead = []) {
  const sent = [];
  return {
    sent,
    sendEachForMulticast: async ({ tokens, data }) => {
      sent.push({ tokens, data });
      return { successCount: tokens.filter((t) => !dead.includes(t)).length, responses: tokens.map((t) => (dead.includes(t) ? { error: { code: 'messaging/registration-token-not-registered' } } : {})) };
    },
  };
}

const now = new Date('2026-12-02T18:00:00.000Z');
const ago = (min) => new Date(now.getTime() - min * 60000).toISOString();

function world() {
  return fakeDb({
    reps: { jay: { name: 'Jay', email: 'jay@x.com' }, ann: { name: 'Ann', email: 'ann@x.com' } },
    statuses: { cb: { name: 'Come Back' } },
    pushTokens: { tokJay: { email: 'jay@x.com' }, tokOld: { email: 'jay@x.com' } },
    houses: {
      due: { address: '12 Oak St', followUp: { dueAt: ago(5), repId: 'jay', statusId: 'cb', note: 'Ask for Maria' } },
      later: { address: '14 Oak St', followUp: { dueAt: new Date(now.getTime() + 3600e3).toISOString(), repId: 'jay', statusId: 'cb' } },
      stale: { address: '16 Oak St', followUp: { dueAt: ago(60 * 30), repId: 'jay', statusId: 'cb' } },
      noAlerts: { address: '18 Oak St', followUp: { dueAt: ago(1), repId: 'ann', statusId: 'cb' } },
      none: { address: '20 Oak St', followUp: null },
    },
  });
}

test('pushes the rep for follow-ups that just came due, once', async () => {
  const db = world(), m = fakeMessaging(['tokOld']);
  assert.strictEqual(await sendDueFollowUps(db, m, now), 1);
  assert.strictEqual(m.sent.length, 1);
  assert.deepStrictEqual(m.sent[0].data, { title: '🚪 Time to follow up', body: '12 Oak St · Come Back · Ask for Maria', houseId: 'due' });
  assert.deepStrictEqual(m.sent[0].tokens.sort(), ['tokJay', 'tokOld']);
  assert.ok(!db.data.pushTokens.tokOld, 'dead phone forgotten');
  assert.ok(db.data.followUpNotices[noticeId('due', db.data.houses.due.followUp.dueAt)]);
  // Ann has no phones with alerts on: recorded, nothing sent. Later and day-old follow-ups are skipped.
  assert.ok(db.data.followUpNotices[noticeId('noAlerts', db.data.houses.noAlerts.followUp.dueAt)]);
  assert.strictEqual(Object.keys(db.data.followUpNotices).length, 2);

  // Next run: nothing new.
  assert.strictEqual(await sendDueFollowUps(db, m, new Date(now.getTime() + 15 * 60000)), 0);
  assert.strictEqual(m.sent.length, 1);
});

test('moving the due time makes a new reminder', async () => {
  const db = world(), m = fakeMessaging();
  await sendDueFollowUps(db, m, now);
  db.data.houses.due.followUp.dueAt = ago(2);
  await sendDueFollowUps(db, m, now);
  assert.strictEqual(m.sent.filter((s) => s.data.houseId === 'due').length, 2);
});
