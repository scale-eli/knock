'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { requireMember, requireOwner } = require('./lib/guard');

// A stand-in for Firestore holding a members list.
const fakeDb = (members) => ({
  collection: (name) => ({
    doc: (id) => ({ get: async () => ({ exists: name === 'members' && id in members, data: () => members[id] }) }),
  }),
});
const db = fakeDb({ 'owner@x.com': { role: 'owner' }, 'rep@x.com': { role: 'member', name: 'Jay' } });
const as = (email) => ({ auth: email ? { token: { email } } : null });

test('signed-out caller is refused', async () => {
  await assert.rejects(requireMember(as(null), db), { code: 'unauthenticated' });
});
test('caller not on the team is refused', async () => {
  await assert.rejects(requireMember(as('stranger@x.com'), db), { code: 'permission-denied' });
});
test('team member passes, email matched case-insensitively', async () => {
  assert.deepStrictEqual(await requireMember(as('Rep@X.com'), db), { email: 'rep@x.com', role: 'member', name: 'Jay' });
});
test('owner-only check', async () => {
  await assert.rejects(requireOwner(as('rep@x.com'), db), { code: 'permission-denied' });
  assert.strictEqual((await requireOwner(as('owner@x.com'), db)).role, 'owner');
});
