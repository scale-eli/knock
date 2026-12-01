'use strict';
/* "Ask Knock" (step 7): a rep asks a question in the app; Claude answers it using read-only lookups
   into the team's data.

   - The lookups only read; the server never changes anything here. Claude can PROPOSE a follow-up,
     which comes back to the app as a button the rep taps to confirm.
   - Knock is one team per Firebase project, so every lookup covers just this project's data, and the
     caller has already been checked against `members` (lib/guard.js).
   - Times: the app sends its own clock and day boundaries (it knows the rep's time zone; the server
     doesn't). */

const MODEL = 'claude-haiku-5-5'; // the plan's choice for quick Q&A; claude-opus-5-5 for harder questions
const MAX_TURNS = 6;               // model calls per question (each tool round is one)
const MAX_TOKENS = 4096;           // per call; answers are a few sentences
const MAX_LIST = 25;               // rows any one lookup returns

const SYSTEM = `You are "Ask Knock", the assistant inside Knock, a door-to-door canvassing app used by a small team that sells window and solar panel cleaning.

Answer the rep's questions about their team's work using the lookup tools. The tools are the only source of truth: never guess or invent numbers, names or addresses. If the tools can't answer something, say so in one sentence.

Replies are read on a phone between doors: answer in 1-4 short sentences or a short list, lead with the answer, and use plain words (no tables, no headings).

You can't change anything yourself. When the rep wants a follow-up scheduled ("remind me to go back to 12 Oak St on Friday"), find the house with find_records, then call propose_follow_up; the app shows them a button to confirm. Say that it's ready to confirm, not that it's done.`;

const obj = (properties, required = Object.keys(properties)) => ({ type: 'object', properties, required, additionalProperties: false });

const TOOLS = [
  {
    name: 'get_door_stats',
    description: 'Doors knocked, leads and sales per rep for a period. A house counts once per rep per day. Use for "how many doors today", leaderboards, and comparing reps.',
    input_schema: obj({
      period: { type: 'string', enum: ['today', 'week', 'month', 'all'], description: 'today, this week (from Sunday), this month, or all time' },
      who: { type: 'string', enum: ['me', 'team'], description: 'just the rep asking, or every rep' },
    }),
  },
  {
    name: 'get_follow_ups',
    description: 'Houses with a pending follow-up (from statuses like Come Back or Lead): address, door status, due time, rep and note. Use for "who do I need to go back to / call back".',
    input_schema: obj({
      who: { type: 'string', enum: ['me', 'team'] },
      when: { type: 'string', enum: ['due', 'all'], description: 'due = due now or overdue; all = every pending one' },
    }),
  },
  {
    name: 'get_appointments',
    description: 'Appointments in a date range with customer, address, setter, tech and outcome. Also flags ones with no tech assigned.',
    input_schema: obj({ range: { type: 'string', enum: ['today', 'tomorrow', 'next_7_days', 'past_7_days'] } }),
  },
  {
    name: 'get_pipeline',
    description: 'Customers per pipeline stage (New Lead, Quote Sent, Booked, Won, Lost...) with total deal value, plus the newest customers.',
    input_schema: obj({}),
  },
  {
    name: 'find_records',
    description: 'Search houses and customers by address, name or phone. Returns ids needed by propose_follow_up.',
    input_schema: obj({ query: { type: 'string', description: 'part of an address, name or phone number' } }),
  },
  {
    name: 'propose_follow_up',
    description: 'Propose scheduling a follow-up on a house for the rep asking. Nothing is saved until the rep taps Confirm in the app.',
    input_schema: obj({
      house_id: { type: 'string', description: 'id from find_records' },
      due_local: { type: 'string', description: 'local date and time, YYYY-MM-DDTHH:MM' },
      note: { type: 'string', description: 'short reason, or empty' },
    }),
  },
].map((t) => ({ ...t, strict: true }));

/* ---------- lookups ---------- */

const all = async (db, coll) => (await db.collection(coll).get()).docs.map((d) => ({ ...d.data(), id: d.id }));
const byId = (list) => new Map(list.map((x) => [x.id, x]));
const fullName = (c) => [c?.firstName, c?.lastName].filter(Boolean).join(' ') || 'Unnamed customer';

// ctx: { db, me (the caller's rep record or null), clock: { now, todayStart, weekStart, monthStart, tzOffset }, proposals }
// tzOffset is the app's Date#getTimezoneOffset(): minutes to add to local time to get UTC.
const localDay = (iso, tzOffset) => new Date(Date.parse(iso) - tzOffset * 60000).toISOString().slice(0, 10);
const localTime = (iso, tzOffset) => new Date(Date.parse(iso) - tzOffset * 60000).toISOString().slice(0, 16).replace('T', ' ');

async function runTool(name, input, ctx) {
  const { db, clock } = ctx, tz = clock.tzOffset;
  const mine = (repId) => input.who !== 'me' || (ctx.me && repId === ctx.me.id);

  if (name === 'get_door_stats') {
    const since = { today: clock.todayStart, week: clock.weekStart, month: clock.monthStart, all: '' }[input.period];
    const [reps, statuses] = [byId(await all(db, 'reps')), byId(await all(db, 'statuses'))];
    const visits = (await db.collection('visits').where('date', '>=', since).get()).docs.map((d) => d.data());
    const latest = new Map(); // one per rep + house + local day, the latest status
    for (const v of visits.sort((a, b) => a.date.localeCompare(b.date))) if (mine(v.repId)) latest.set(`${v.repId}|${v.houseId}|${localDay(v.date, tz)}`, v);
    const rows = new Map();
    for (const v of latest.values()) {
      const r = rows.get(v.repId) || { rep: reps.get(v.repId)?.name || 'Unassigned', doors: 0, leads: 0, sales: 0 };
      const kind = statuses.get(v.statusId)?.kind;
      r.doors++; if (kind === 'lead') r.leads++; if (kind === 'sale') r.sales++;
      rows.set(v.repId, r);
    }
    const list = [...rows.values()].sort((a, b) => b.sales - a.sales || b.leads - a.leads || b.doors - a.doors);
    const total = list.reduce((t, r) => ({ doors: t.doors + r.doors, leads: t.leads + r.leads, sales: t.sales + r.sales }), { doors: 0, leads: 0, sales: 0 });
    return { period: input.period, who: input.who, total, byRep: list };
  }

  if (name === 'get_follow_ups') {
    const [reps, statuses] = [byId(await all(db, 'reps')), byId(await all(db, 'statuses'))];
    const houses = (await db.collection('houses').where('followUp.dueAt', '>=', '').get()).docs.map((d) => ({ ...d.data(), id: d.id }));
    const list = houses
      .filter((h) => h.followUp && mine(h.followUp.repId) && (input.when === 'all' || h.followUp.dueAt <= clock.now))
      .sort((a, b) => a.followUp.dueAt.localeCompare(b.followUp.dueAt));
    return {
      count: list.length,
      followUps: list.slice(0, MAX_LIST).map((h) => ({
        houseId: h.id, address: h.address || 'No address', status: statuses.get(h.followUp.statusId)?.name || null,
        due: localTime(h.followUp.dueAt, tz), overdue: h.followUp.dueAt <= clock.now, rep: reps.get(h.followUp.repId)?.name || 'Unassigned',
        note: h.followUp.note || '',
      })),
    };
  }

  if (name === 'get_appointments') {
    const day = 864e5, t0 = Date.parse(clock.todayStart);
    const [from, to] = { today: [t0, t0 + day], tomorrow: [t0 + day, t0 + 2 * day], next_7_days: [t0, t0 + 7 * day], past_7_days: [t0 - 7 * day, t0] }[input.range];
    const [reps, customers, houses] = [byId(await all(db, 'reps')), byId(await all(db, 'customers')), byId(await all(db, 'houses'))];
    const appts = (await db.collection('appointments').where('start', '>=', new Date(from).toISOString()).where('start', '<', new Date(to).toISOString()).get())
      .docs.map((d) => d.data()).sort((a, b) => a.start.localeCompare(b.start));
    return {
      range: input.range, count: appts.length,
      appointments: appts.slice(0, MAX_LIST).map((a) => {
        const c = customers.get(a.customerId);
        return {
          start: localTime(a.start, tz), minutes: a.durationMinutes, customer: c ? fullName(c) : 'No customer',
          address: houses.get(c?.houseId)?.address || null, setter: reps.get(a.setterId)?.name || null,
          tech: reps.get(a.closerId)?.name || null, needsTech: !a.closerId, outcome: a.outcome, notes: a.notes || '',
        };
      }),
    };
  }

  if (name === 'get_pipeline') {
    const stages = (await all(db, 'stages')).sort((a, b) => a.order - b.order);
    const customers = await all(db, 'customers');
    const stageName = byId(stages);
    return {
      totalCustomers: customers.length,
      stages: [...stages, { id: null, name: 'No stage' }].map((s) => {
        const inStage = customers.filter((c) => (c.stageId || null) === s.id);
        return { stage: s.name, customers: inStage.length, dealValue: inStage.reduce((t, c) => t + (Number(c.dealValue) || 0), 0) };
      }).filter((s) => s.customers || s.stage !== 'No stage'),
      newest: customers.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || '')).slice(0, 8)
        .map((c) => ({ name: fullName(c), stage: stageName.get(c.stageId)?.name || 'No stage', added: c.createdAt ? localDay(c.createdAt, tz) : null })),
    };
  }

  if (name === 'find_records') {
    const q = input.query.trim().toLowerCase(), digits = q.replace(/\D/g, '');
    if (!q) return { houses: [], customers: [] };
    const [houses, customers] = [await all(db, 'houses'), await all(db, 'customers')];
    const houseById = byId(houses);
    return {
      houses: houses.filter((h) => (h.address || '').toLowerCase().includes(q)).slice(0, 10).map((h) => ({ houseId: h.id, address: h.address })),
      customers: customers.filter((c) => fullName(c).toLowerCase().includes(q) || (digits.length >= 4 && (c.phone || '').replace(/\D/g, '').includes(digits)))
        .slice(0, 10).map((c) => ({ name: fullName(c), phone: c.phone || '', houseId: c.houseId || null, address: houseById.get(c.houseId)?.address || null })),
    };
  }

  if (name === 'propose_follow_up') {
    const h = (await db.collection('houses').doc(input.house_id).get()).data();
    if (!h) return { error: 'No house with that id. Use find_records first.' };
    if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(input.due_local)) return { error: 'due_local must look like 2026-12-05T17:30' };
    // Local wall time → UTC, using the app's offset.
    const dueAt = new Date(Date.parse(`${input.due_local}:00Z`) + tz * 60000).toISOString();
    ctx.proposals.push({ type: 'followUp', houseId: input.house_id, address: h.address || '', dueAt, note: input.note.slice(0, 200) });
    return { proposed: true, address: h.address, due: input.due_local, note: 'Shown to the rep as a button; not saved until they confirm.' };
  }

  return { error: `Unknown tool ${name}` };
}

/* ---------- the loop ---------- */

// history: earlier turns of this chat, [{ role: 'user' | 'assistant', text }], oldest first.
// Returns { text, proposals }.
async function askKnock(client, ctx, question, history = []) {
  const clean = (s, n) => String(s || '').slice(0, n);
  const messages = [
    ...history.slice(-10).filter((m) => (m.role === 'user' || m.role === 'assistant') && m.text).map((m) => ({ role: m.role, content: clean(m.text, 2000) })),
    { role: 'user', content: clean(question, 1000) },
  ];
  while (messages[0]?.role !== 'user') messages.shift(); // must start with the rep

  const who = ctx.me ? `${ctx.me.name || 'a rep'}${ctx.role === 'owner' ? ' (team owner)' : ''}` : 'a teammate';
  const system = `${SYSTEM}\n\nThe rep asking is ${who}. Their local time now is ${localTime(ctx.clock.now, ctx.clock.tzOffset)}.`;

  for (let turn = 0; turn < MAX_TURNS; turn++) {
    const response = await client.messages.create({
      model: MODEL,
      max_tokens: MAX_TOKENS,
      output_config: { effort: 'low' }, // quick lookups and short answers
      system,
      tools: TOOLS,
      messages,
    });
    if (response.stop_reason === 'refusal') return { text: 'Sorry, I can’t help with that one.', proposals: [] };
    const text = response.content.filter((b) => b.type === 'text').map((b) => b.text).join('\n').trim();
    if (response.stop_reason !== 'tool_use') {
      return { text: text || (response.stop_reason === 'max_tokens' ? 'That answer ran too long. Try a narrower question.' : 'I don’t have an answer for that.'), proposals: ctx.proposals };
    }
    messages.push({ role: 'assistant', content: response.content });
    const results = [];
    for (const block of response.content.filter((b) => b.type === 'tool_use')) {
      let out;
      try { out = await runTool(block.name, block.input, ctx); } catch (e) { out = { error: `Lookup failed: ${e.message}` }; }
      results.push({ type: 'tool_result', tool_use_id: block.id, content: JSON.stringify(out), ...(out?.error ? { is_error: true } : {}) });
    }
    messages.push({ role: 'user', content: results }); // all results of one turn in one message
  }
  return { text: 'That took too many steps. Try asking one thing at a time.', proposals: ctx.proposals };
}

module.exports = { askKnock, runTool, TOOLS, MODEL, localDay, localTime };
