'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { askKnock, runTool, TOOLS, MODEL } = require('./lib/assistant');
const { takeDailyAllowance } = require('./lib/limits');

// A stand-in for Firestore: where() on dotted fields, limit(), doc get/set, and transactions.
function fakeDb(data) {
  const field = (o, path) => path.split('.').reduce((v, k) => v?.[k], o);
  const ops = {
    '<=': (a, b) => typeof a === typeof b && a <= b, '>=': (a, b) => typeof a === typeof b && a >= b,
    '<': (a, b) => typeof a === typeof b && a < b, '==': (a, b) => a === b,
  };
  const query = (c, filters, lim = Infinity) => ({
    where: (f, op, v) => query(c, [...filters, [f, op, v]], lim),
    limit: (n) => query(c, filters, n),
    get: async () => ({
      docs: Object.entries(data[c] || {}).filter(([, d]) => filters.every(([f, op, v]) => ops[op](field(d, f), v)))
        .slice(0, lim).map(([id, d]) => ({ id, data: () => d })),
    }),
  });
  const ref = (c, id) => ({ c, id, get: async () => ({ data: () => data[c]?.[id] }), set: async (v) => { (data[c] ??= {})[id] = v; } });
  return {
    data,
    collection: (c) => ({ ...query(c, []), doc: (id) => ref(c, id) }),
    runTransaction: async (fn) => fn({ get: (r) => r.get(), set: (r, v) => { (data[r.c] ??= {})[r.id] = v; } }),
  };
}

// The rep is in California (UTC-8): tzOffset 480. Now: Dec 2, 10:00 local = 18:00Z.
const clock = {
  now: '2026-12-02T18:00:00.000Z', tzOffset: 480,
  todayStart: '2026-12-02T08:00:00.000Z', weekStart: '2026-11-29T08:00:00.000Z', monthStart: '2026-12-01T08:00:00.000Z',
};

function world() {
  return fakeDb({
    reps: { jay: { name: 'Jay', email: 'jay@x.com' }, ann: { name: 'Ann', email: 'ann@x.com' } },
    statuses: { nh: { name: 'Not Home', kind: 'neutral' }, cb: { name: 'Come Back', kind: 'neutral' }, ld: { name: 'Lead', kind: 'lead' }, sd: { name: 'Sold', kind: 'sale' } },
    stages: { s1: { name: 'New Lead', order: 0 }, s2: { name: 'Won', order: 1 } },
    houses: {
      h1: { address: '12 Oak St', followUp: { dueAt: '2026-12-02T17:00:00.000Z', repId: 'jay', statusId: 'cb', note: 'Ask for Maria' } },
      h2: { address: '14 Oak St', followUp: { dueAt: '2026-12-04T01:00:00.000Z', repId: 'jay', statusId: 'ld', note: '' } },
      h3: { address: '16 Pine Ave', followUp: { dueAt: '2026-12-01T20:00:00.000Z', repId: 'ann', statusId: 'cb', note: '' } },
      h4: { address: '18 Pine Ave', followUp: null },
    },
    visits: {
      // Jay today: h1 tapped twice (counts once, latest = Lead), h2 Sold. Ann today: h3. Jay yesterday (local): h4.
      v1: { repId: 'jay', houseId: 'h1', statusId: 'nh', date: '2026-12-02T16:00:00.000Z' },
      v2: { repId: 'jay', houseId: 'h1', statusId: 'ld', date: '2026-12-02T16:05:00.000Z' },
      v3: { repId: 'jay', houseId: 'h2', statusId: 'sd', date: '2026-12-02T17:00:00.000Z' },
      v4: { repId: 'ann', houseId: 'h3', statusId: 'cb', date: '2026-12-02T17:30:00.000Z' },
      v5: { repId: 'jay', houseId: 'h4', statusId: 'nh', date: '2026-12-02T06:00:00.000Z' }, // Dec 1, 10pm local
    },
    customers: {
      c1: { firstName: 'Maria', lastName: 'Lopez', phone: '(951) 555-0101', houseId: 'h1', stageId: 's1', dealValue: 300, createdAt: '2026-12-02T16:06:00.000Z' },
      c2: { firstName: 'Tom', lastName: '', phone: '', houseId: 'h2', stageId: 's2', dealValue: 450, createdAt: '2026-12-01T16:00:00.000Z' },
    },
    appointments: {
      a1: { customerId: 'c1', start: '2026-12-02T23:00:00.000Z', durationMinutes: 60, setterId: 'jay', closerId: null, outcome: 'scheduled' },
      a2: { customerId: 'c2', start: '2026-12-03T19:00:00.000Z', durationMinutes: 90, setterId: 'jay', closerId: 'ann', outcome: 'scheduled' },
    },
  });
}
const ctxFor = (db, me = { id: 'jay', name: 'Jay' }) => ({ db, me, role: 'member', clock, proposals: [] });

test('door stats: today, once per house per day, local days, me vs team', async () => {
  const db = world();
  const team = await runTool('get_door_stats', { period: 'today', who: 'team' }, ctxFor(db));
  assert.deepStrictEqual(team.total, { doors: 3, leads: 1, sales: 1 });
  assert.deepStrictEqual(team.byRep[0], { rep: 'Jay', doors: 2, leads: 1, sales: 1 });
  const mine = await runTool('get_door_stats', { period: 'today', who: 'me' }, ctxFor(db));
  assert.deepStrictEqual(mine.total, { doors: 2, leads: 1, sales: 1 });
  const all = await runTool('get_door_stats', { period: 'all', who: 'me' }, ctxFor(db));
  assert.strictEqual(all.total.doors, 3); // yesterday's late-night knock is a different local day
});

test('follow-ups: due now vs all, mine vs team, in local time', async () => {
  const db = world();
  const due = await runTool('get_follow_ups', { who: 'me', when: 'due' }, ctxFor(db));
  assert.strictEqual(due.count, 1);
  assert.deepStrictEqual(due.followUps[0], { houseId: 'h1', address: '12 Oak St', status: 'Come Back', due: '2026-12-02 09:00', overdue: true, rep: 'Jay', note: 'Ask for Maria' });
  assert.strictEqual((await runTool('get_follow_ups', { who: 'me', when: 'all' }, ctxFor(db))).count, 2);
  assert.strictEqual((await runTool('get_follow_ups', { who: 'team', when: 'due' }, ctxFor(db))).count, 2);
});

test('appointments: today and tomorrow in local days, flags missing tech', async () => {
  const db = world();
  const today = await runTool('get_appointments', { range: 'today' }, ctxFor(db));
  assert.strictEqual(today.count, 1);
  assert.deepStrictEqual(today.appointments[0], { start: '2026-12-02 15:00', minutes: 60, customer: 'Maria Lopez', address: '12 Oak St', setter: 'Jay', tech: null, needsTech: true, outcome: 'scheduled', notes: '' });
  const tomorrow = await runTool('get_appointments', { range: 'tomorrow' }, ctxFor(db));
  assert.strictEqual(tomorrow.appointments[0].tech, 'Ann');
});

test('pipeline and search', async () => {
  const db = world();
  const p = await runTool('get_pipeline', {}, ctxFor(db));
  assert.deepStrictEqual(p.stages, [{ stage: 'New Lead', customers: 1, dealValue: 300 }, { stage: 'Won', customers: 1, dealValue: 450 }]);
  assert.strictEqual(p.newest[0].name, 'Maria Lopez');
  const f = await runTool('find_records', { query: 'oak' }, ctxFor(db));
  assert.deepStrictEqual(f.houses.map((h) => h.houseId), ['h1', 'h2']);
  assert.strictEqual((await runTool('find_records', { query: '555-0101' }, ctxFor(db))).customers[0].name, 'Maria Lopez');
});

test('follow-up proposals convert local time to UTC and save nothing', async () => {
  const db = world(), ctx = ctxFor(db);
  const r = await runTool('propose_follow_up', { house_id: 'h4', due_local: '2026-12-04T17:30', note: 'Weekend' }, ctx);
  assert.strictEqual(r.proposed, true);
  assert.deepStrictEqual(ctx.proposals, [{ type: 'followUp', houseId: 'h4', address: '18 Pine Ave', dueAt: '2026-12-05T01:30:00.000Z', note: 'Weekend' }]);
  assert.strictEqual(db.data.houses.h4.followUp, null);
  assert.ok((await runTool('propose_follow_up', { house_id: 'nope', due_local: '2026-12-04T17:30', note: '' }, ctx)).error);
  assert.ok((await runTool('propose_follow_up', { house_id: 'h4', due_local: 'Friday', note: '' }, ctx)).error);
});

test('tool definitions are strict', () => {
  for (const t of TOOLS) {
    assert.strictEqual(t.strict, true);
    assert.strictEqual(t.input_schema.additionalProperties, false);
    assert.deepStrictEqual(t.input_schema.required.sort(), Object.keys(t.input_schema.properties).sort());
  }
});

// A scripted stand-in for the Anthropic client.
function fakeClient(replies) {
  const calls = [];
  return {
    calls,
    messages: { create: async (req) => { calls.push(structuredClone(req)); return replies[calls.length - 1]; } },
  };
}
const toolUse = (id, name, input) => ({ type: 'tool_use', id, name, input });

test('the loop: runs tools, returns all results in one message, then the answer and proposals', async () => {
  const db = world();
  const client = fakeClient([
    { stop_reason: 'tool_use', content: [toolUse('t1', 'get_door_stats', { period: 'today', who: 'me' }), toolUse('t2', 'find_records', { query: '18 pine' })] },
    { stop_reason: 'tool_use', content: [{ type: 'text', text: 'Setting that up.' }, toolUse('t3', 'propose_follow_up', { house_id: 'h4', due_local: '2026-12-03T17:00', note: '' })] },
    { stop_reason: 'end_turn', content: [{ type: 'text', text: 'You’ve knocked 2 doors today. A follow-up for 18 Pine Ave tomorrow at 5pm is ready to confirm.' }] },
  ]);
  const out = await askKnock(client, ctxFor(db), 'How many doors today? And remind me to go back to 18 Pine tomorrow at 5', [
    { role: 'assistant', text: 'Hi! Ask me about your doors.' }, // dropped: history must start with the rep
    { role: 'user', text: 'hello' }, { role: 'assistant', text: 'Hi Jay.' },
  ]);
  assert.match(out.text, /2 doors/);
  assert.deepStrictEqual(out.proposals.map((p) => p.houseId), ['h4']);

  const first = client.calls[0];
  assert.strictEqual(first.model, MODEL);
  assert.deepStrictEqual(first.output_config, { effort: 'low' });
  assert.deepStrictEqual(first.messages.map((m) => m.role), ['user', 'assistant', 'user']);
  assert.match(first.system, /Jay/);
  assert.match(first.system, /2026-12-02 10:00/);
  const second = client.calls[1].messages;
  const results = second.at(-1);
  assert.strictEqual(results.role, 'user');
  assert.deepStrictEqual(results.content.map((r) => r.tool_use_id), ['t1', 't2']);
  assert.strictEqual(JSON.parse(results.content[0].content).total.doors, 2);
});

test('refusals, failing lookups and runaway loops end politely', async () => {
  const db = world();
  assert.match((await askKnock(fakeClient([{ stop_reason: 'refusal', content: [] }]), ctxFor(db), 'x')).text, /can’t help/);

  const client = fakeClient([
    { stop_reason: 'tool_use', content: [toolUse('t1', 'no_such_tool', {})] },
    { stop_reason: 'end_turn', content: [{ type: 'text', text: 'Sorry.' }] },
  ]);
  await askKnock(client, ctxFor(db), 'x');
  const result = client.calls[1].messages.at(-1).content[0];
  assert.strictEqual(result.is_error, true);

  const loop = fakeClient(Array.from({ length: 10 }, (_, i) => ({ stop_reason: 'tool_use', content: [toolUse(`t${i}`, 'get_pipeline', {})] })));
  assert.match((await askKnock(loop, ctxFor(db), 'x')).text, /too many steps/);
  assert.strictEqual(loop.calls.length, 6);
});

test('daily allowance', async () => {
  const db = fakeDb({});
  const now = new Date('2026-12-02T18:00:00Z');
  assert.strictEqual(await takeDailyAllowance(db, 'jay@x.com', 2, now), 1);
  assert.strictEqual(await takeDailyAllowance(db, 'jay@x.com', 2, now), 0);
  await assert.rejects(takeDailyAllowance(db, 'jay@x.com', 2, now), { code: 'resource-exhausted' });
  assert.strictEqual(await takeDailyAllowance(db, 'jay@x.com', 2, new Date('2026-12-03T18:00:00Z')), 1);
});
