'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { sendTestPush, DELAY_MS } = require('./lib/testpush');

function fakeDb(tokens) {
  return {
    tokens,
    collection: () => ({
      where: (f, op, v) => ({ get: async () => ({ docs: Object.entries(tokens).filter(([, d]) => d.email === v).map(([id]) => ({ id })) }) }),
      doc: (id) => ({ delete: async () => { delete tokens[id]; } }),
    }),
  };
}

test('sends to the caller’s own phones only, after the wait, and forgets dead ones', async () => {
  const db = fakeDb({ t1: { email: 'me@x.com' }, t2: { email: 'me@x.com' }, t3: { email: 'other@x.com' } });
  const sent = [], waited = [];
  const messaging = {
    sendEachForMulticast: async (m) => { sent.push(m); return { successCount: 1, responses: [{}, { error: { code: 'messaging/registration-token-not-registered' } }] }; },
  };
  const r = await sendTestPush(db, messaging, 'me@x.com', { wait: async (ms) => { waited.push(ms); } });
  assert.deepStrictEqual(waited, [DELAY_MS]);
  assert.deepStrictEqual(sent[0].tokens, ['t1', 't2']);
  assert.strictEqual(sent[0].data.title, '🔔 Knock test');
  assert.deepStrictEqual(r, { phones: 2, delivered: 1, errors: ['messaging/registration-token-not-registered'] });
  assert.ok(!db.tokens.t2 && db.tokens.t1 && db.tokens.t3);
});

test('no phones registered: nothing sent, no wait', async () => {
  let waited = false;
  const r = await sendTestPush(fakeDb({}), { sendEachForMulticast: async () => assert.fail('should not send') }, 'me@x.com', { wait: async () => { waited = true; } });
  assert.deepStrictEqual(r, { phones: 0, delivered: 0 });
  assert.strictEqual(waited, false);
});
