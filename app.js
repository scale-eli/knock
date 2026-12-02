'use strict';
/* Knock – web version. Mirrors the iOS app: Map, Customers, Planner, Pipeline, Team.
   Data lives in this browser (localStorage) and, once signed in, syncs with the team through
   Firebase (cloud.js). */

/* ---------------------------------------------------------------- utilities */

const $ = (s, r = document) => r.querySelector(s);
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const nowISO = () => new Date().toISOString();
const pad = (n) => String(n).padStart(2, '0');
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const rnd = (a, b) => a + Math.random() * (b - a);
const rint = (a, b) => Math.floor(rnd(a, b + 1));

const moneyFmt = new Intl.NumberFormat(undefined, { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
const money = (v) => moneyFmt.format(v || 0);
const centsFmt = new Intl.NumberFormat(undefined, { style: 'currency', currency: 'USD' });
const cents = (c) => centsFmt.format((c || 0) / 100);
const toCents = (v) => Math.round((parseFloat(String(v).replace(/[^\d.]/g, '')) || 0) * 100);
const rtf = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' });

function ago(iso) {
  const s = (new Date(iso) - Date.now()) / 1000;
  const a = Math.abs(s);
  if (a < 60) return rtf.format(Math.round(s), 'second');
  if (a < 3600) return rtf.format(Math.round(s / 60), 'minute');
  if (a < 86400) return rtf.format(Math.round(s / 3600), 'hour');
  if (a < 604800) return rtf.format(Math.round(s / 86400), 'day');
  return rtf.format(Math.round(s / 604800), 'week');
}
const fmtTime = (iso) => new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
const fmtDay = (iso) => new Date(iso).toLocaleDateString([], { month: 'short', day: 'numeric' });
const fmtDayTime = (iso) => new Date(iso).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
const dayKey = (d) => { d = new Date(d); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const keyToDate = (k) => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); };
const toLocalInput = (iso) => { const d = new Date(iso); return `${dayKey(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`; };

/* ---------------------------------------------------------------- icons */

const ICON = {
  house: '<path fill="currentColor" stroke="none" d="M12 3 2.5 11.2h2.8V21h5.2v-6h3v6h5.2v-9.8h2.8z"/>',
  x: '<path d="M6 6l12 12M18 6 6 18"/>',
  back: '<path d="M9 15 4 10l5-5"/><path d="M4 10h10.5a5.5 5.5 0 0 1 0 11H11"/>',
  star: '<path fill="currentColor" stroke="none" d="m12 2.5 2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.4l-5.9 3.1 1.2-6.5-4.8-4.6 6.6-.9z"/>',
  calendar: '<rect x="3.5" y="5" width="17" height="15.5" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
  dollar: '<path d="M12 2.5v19M16.5 6.5c-.9-1.4-2.5-2-4.5-2-2.8 0-4.5 1.3-4.5 3.3 0 4.9 9.5 2.4 9.5 7.6 0 2.1-1.9 3.6-4.8 3.6-2.4 0-4.2-.8-5.2-2.4"/>',
  no: '<circle cx="12" cy="12" r="8.5"/><path d="M6 6l12 12"/>',
  check: '<path d="M5 12.5 10 17.5 19 7"/>',
  clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  question: '<path d="M9 9.2a3 3 0 1 1 4.3 2.7c-.8.4-1.3 1.1-1.3 2v.6"/><path d="M12 18.2v.3"/>',
  bolt: '<path fill="currentColor" stroke="none" d="M13.5 2 4.5 13.5h6.5L10 22l9.5-12H13z"/>',
  flame: '<path fill="currentColor" stroke="none" d="M12 2.5c.8 3.6 5.5 5.5 5.5 11a5.5 5.5 0 0 1-11 0c0-2.6 1.5-4.4 2.6-5.4.1 1.8.9 2.9 2 3.2-.3-3.1.2-6.1.9-8.8z"/>',
  phone: '<path fill="currentColor" stroke="none" d="M6.6 3h3l1.8 4.6-2.2 1.5a11.5 11.5 0 0 0 5.7 5.7l1.5-2.2L21 14.4v3a2.6 2.6 0 0 1-2.8 2.6C10 19.5 4.5 14 4 5.8A2.6 2.6 0 0 1 6.6 3z"/>',
  mail: '<rect x="3" y="5.5" width="18" height="13" rx="2.5"/><path d="m3.5 7 8.5 6 8.5-6"/>',
  message: '<path d="M4 5h16v11H9.5L5 20v-4H4z"/>',
  person: '<circle fill="currentColor" stroke="none" cx="12" cy="8" r="4"/><path fill="currentColor" stroke="none" d="M4 20.5a8 8 0 0 1 16 0z"/>',
  lock: '<rect fill="currentColor" stroke="none" x="5" y="10.5" width="14" height="10.5" rx="2.5"/><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3"/>',
  // interface
  map: '<path d="M9 4 3.5 6v14L9 18l6 2 5.5-2V4L15 6z"/><path d="M9 4v14M15 6v14"/>',
  people: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><circle cx="17" cy="9" r="2.8"/><path d="M16 14.2a5 5 0 0 1 5.5 5"/>',
  columns: '<rect x="3" y="4" width="5" height="16" rx="1.5"/><rect x="9.5" y="4" width="5" height="11" rx="1.5"/><rect x="16" y="4" width="5" height="7" rx="1.5"/>',
  trophy: '<path d="M7 4h10v5a5 5 0 0 1-10 0z"/><path d="M7 6H4v1.5A3.5 3.5 0 0 0 7.5 11M17 6h3v1.5a3.5 3.5 0 0 1-3.5 3.5M12 14v4M8 20.5h8"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  chev: '<path d="m9 5 7 7-7 7"/>',
  left: '<path d="m15 5-7 7 7 7"/>',
  dots: '<circle fill="currentColor" stroke="none" cx="5" cy="12" r="2"/><circle fill="currentColor" stroke="none" cx="12" cy="12" r="2"/><circle fill="currentColor" stroke="none" cx="19" cy="12" r="2"/>',
  locate: '<path fill="currentColor" stroke="none" d="M21 3 3 10.5l7.2 2.3L12.5 20z"/>',
  trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1"/>',
  pin: '<path d="M12 21s-6.5-6.2-6.5-11a6.5 6.5 0 0 1 13 0c0 4.8-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.3"/>',
  pencil: '<path d="M4 20l4.5-1 10.5-10.5-3.5-3.5L5 15.5z"/>',
  square: '<rect x="4" y="4" width="16" height="16" rx="2" stroke-dasharray="3 3"/>',
  expand: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>',
  wand: '<path d="m4 20 11-11M14 4v3M19 9h-3M17.5 5.5l-2 2M11 4.5l.5 1.5M19.5 13l-1.5-.5"/>',
  download: '<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>',
  upload: '<path d="M12 15V4M7 9l5-5 5 5M5 20h14"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"/>',
  globe: '<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.6 2.4 3.8 5.2 3.8 8.5s-1.2 6.1-3.8 8.5c-2.6-2.4-3.8-5.2-3.8-8.5s1.2-6.1 3.8-8.5z"/>',
  moon: '<path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/>',
};
const STATUS_ICONS = ['house', 'x', 'back', 'star', 'calendar', 'dollar', 'no', 'check', 'clock', 'question', 'bolt', 'flame', 'phone', 'mail', 'person', 'lock'];
const ic = (name, cls = '') =>
  `<svg class="ic ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON[name] || ICON.question}</svg>`;

/* ---------------------------------------------------------------- constants */

const PALETTE = ['#E5484D', '#F76B15', '#FFB224', '#30A46C', '#12A594', '#0090FF', '#3E63DD', '#8E4EC6', '#D6409F', '#AD7F58', '#8B8D98', '#1C2024'];
const KINDS = { neutral: 'Neutral', lead: 'Counts as lead', sale: 'Counts as sale', negative: 'Negative' };
const OUTCOMES = { scheduled: ['Scheduled', 'clock'], completed: ['Completed', 'check'], sold: ['Sold', 'dollar'], noShow: ['No-show', 'no'], canceled: ['Canceled', 'x'] };
// Appointment lengths: 30 and 45 minutes, then every half hour from 1 hour up to 8 hours.
const LENGTHS = [30, 45, ...Array.from({ length: 15 }, (_, i) => 60 + i * 30)];
const fmtLength = (m) => {
  const h = Math.floor(m / 60), r = m % 60;
  return h ? `${h} hr${h > 1 ? 's' : ''}${r ? ` ${r} min` : ''}` : `${r} min`;
};
const fmtLengthShort = (m) => { const h = Math.floor(m / 60), r = m % 60; return h ? `${h}h${r ? ` ${r}m` : ''}` : `${r}m`; };
// How often the customer books the cleaning.
const BOOKING_TYPES = { oneTime: 'One-time', monthly: 'Monthly', quarterly: 'Quarterly', biannual: 'Twice a year', annual: 'Annually' };
const BOOKING_MONTHS = { monthly: 1, quarterly: 3, biannual: 6, annual: 12 };
// Same time of day, N months later; the 31st becomes the last day of a shorter month.
function addMonths(iso, n) {
  const d = new Date(iso), day = d.getDate();
  d.setDate(1);
  d.setMonth(d.getMonth() + n);
  d.setDate(Math.min(day, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()));
  return d.toISOString();
}
const DEFAULT_CENTER = [37.3318, -122.0312];

/* ---------------------------------------------------------------- data */

const KEY = 'knock.v1';

function defaults() {
  const st = [
    ['Not Home', 'house', '#8B8D98', 'neutral'], ['Not Interested', 'x', '#E5484D', 'negative'],
    ['Come Back', 'back', '#FFB224', 'neutral'], ['Lead', 'star', '#0090FF', 'lead'],
    ['Appointment', 'calendar', '#8E4EC6', 'lead'], ['Sold', 'dollar', '#30A46C', 'sale'],
    ['Do Not Knock', 'no', '#1C2024', 'negative'],
  ];
  const sg = CLEANING_STAGES;
  return {
    version: 1,
    reps: [{ id: uid(), name: 'Me', colorHex: '#0090FF', isMe: true }],
    statuses: st.map((s, i) => ({ id: uid(), name: s[0], symbol: s[1], colorHex: s[2], kind: s[3], order: i })),
    stages: sg.map((s, i) => ({ id: uid(), name: s[0], colorHex: s[1], order: i })),
    houses: [], visits: [], customers: [], appointments: [], territories: [], invoices: [], payments: [],
    mapCenter: null, mapZoom: 17,
  };
}

// Pipeline stages for a window / solar panel cleaning business.
const CLEANING_STAGES = [['New Lead', '#0090FF'], ['Quote Sent', '#FFB224'], ['Booked', '#8E4EC6'], ['Won', '#30A46C'], ['Lost', '#8B8D98']];
const OLD_STAGE_NAMES = { 'New Lead': 'New Lead', Proposal: 'Quote Sent', Appointment: 'Booked', 'Closed Won': 'Won', 'Closed Lost': 'Lost' };

// Renames the original sales stages to the cleaning ones, only if they haven't been customized.
function migrateStages(j) {
  const names = j.stages.map((s) => s.name).sort().join('|');
  if (names !== Object.keys(OLD_STAGE_NAMES).sort().join('|')) return;
  j.stages.forEach((s) => {
    const name = OLD_STAGE_NAMES[s.name];
    s.order = CLEANING_STAGES.findIndex(([n]) => n === name);
    s.colorHex = CLEANING_STAGES[s.order][1];
    s.name = name;
  });
}

// Data saved before invoices existed (on this phone or in a backup) gets empty lists.
function addMissing(j) {
  for (const k of ['invoices', 'payments']) if (!Array.isArray(j[k])) j[k] = [];
  return j;
}

function load() {
  try {
    const j = JSON.parse(localStorage.getItem(KEY));
    if (j && Array.isArray(j.statuses)) { migrateStages(j); return addMissing(j); }
  } catch { /* fall through to defaults */ }
  return defaults();
}

let S = load();

function saveLocal() {
  try { localStorage.setItem(KEY, JSON.stringify(S)); } catch { toast('Storage is full — export a backup'); }
}
function save() {
  clearTimeout(save.t);
  save.t = setTimeout(() => { saveLocal(); Cloud.push(); }, 120);
}
const teamMode = () => Cloud.ready;

const get = (coll, id) => (id ? S[coll].find((x) => x.id === id) : undefined);
const statuses = () => [...S.statuses].sort((a, b) => a.order - b.order);
const stages = () => [...S.stages].sort((a, b) => a.order - b.order);
const reps = () => [...S.reps].sort((a, b) => a.name.localeCompare(b.name));
// Signed in: the rep tied to this login. Otherwise: the rep picked as "this device".
const me = () => (teamMode() ? S.reps.find((r) => r.email === Cloud.email) : S.reps.find((r) => r.isMe));
const visitsOf = (h) => S.visits.filter((v) => v.houseId === h.id).sort((a, b) => b.date.localeCompare(a.date));
// A door counts once per rep per day: keeps each rep's latest knock at each house per day.
const oneADay = (vs) => [...new Map([...vs].sort((a, b) => a.date.localeCompare(b.date)).map((v) => [`${v.repId}|${v.houseId}|${dayKey(v.date)}`, v])).values()];
const customerOf = (h) => S.customers.find((c) => c.houseId === h.id);
const lineCents = (l) => Math.round((Number(l.qty) || 0) * (Number(l.unitCents) || 0));
const invoiceTotal = (inv) => (inv.lineItems || []).reduce((t, l) => t + lineCents(l), 0);
const paymentsOf = (inv) => S.payments.filter((p) => p.invoiceId === inv.id).sort((a, b) => a.paidAt.localeCompare(b.paidAt));
// Payments decide "paid" (Stripe's are written by the server), so an older copy of an invoice can't undo it.
function invoiceStatus(inv) {
  if (inv.status === 'void') return 'void';
  const ps = paymentsOf(inv);
  if (ps.length && ps.reduce((t, p) => t + (p.amountCents || 0), 0) >= invoiceTotal(inv)) return 'paid';
  if (inv.status === 'sent' && inv.dueDate && inv.dueDate < dayKey(new Date())) return 'overdue';
  return inv.status === 'paid' ? 'paid' : inv.status || 'draft';
}
const INVOICE_STATUS = { draft: ['Draft', '#8B8D98'], sent: ['Sent', '#0090FF'], overdue: ['Overdue', '#E5484D'], paid: ['Paid', '#30A46C'], void: ['Void', '#8B8D98'] };
const PAY_METHODS = { card: 'Card', cash: 'Cash', check: 'Check' };
const fullName = (c) => [c.firstName, c.lastName].filter(Boolean).join(' ') || 'New customer';
const initials = (c) => ((c.firstName[0] || '') + (c.lastName[0] || '')).toUpperCase() || '?';
const houseName = (h) => h.address || 'Unnamed house';
// Follow-ups (step 4): logging a status with "Follow up after" set schedules one on the house, and the
// server pushes the rep when it's due. Come Back and Lead default to 1 day until changed in Settings.
const FOLLOW_UP_DEFAULT = { 'Come Back': 24, Lead: 24 };
const FOLLOW_UP_CHOICES = [[0, 'Off'], [2, '2 hours'], [4, '4 hours'], [24, '1 day'], [48, '2 days'], [72, '3 days'], [168, '1 week'], [336, '2 weeks']];
const followUpHours = (s) => (s ? s.followUpHours ?? FOLLOW_UP_DEFAULT[s.name] ?? 0 : 0);
const myFollowUps = () => S.houses.filter((h) => h.followUp && h.followUp.repId === (me()?.id || null)).sort((a, b) => a.followUp.dueAt.localeCompare(b.followUp.dueAt));
const followUpsDue = () => myFollowUps().filter((h) => new Date(h.followUp.dueAt) <= new Date()).length;
const isLeadish = (s) => !!s && (s.kind === 'lead' || s.kind === 'sale');

function periodStart(p) {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  if (p === 'today') return d;
  if (p === 'week') { d.setDate(d.getDate() - d.getDay()); return d; }
  if (p === 'month') { d.setDate(1); return d; }
  return null;
}
const inPeriod = (iso, p) => { const s = periodStart(p); return !s || new Date(iso) >= s; };

function insideTerritory(t, lat, lon) {
  const pts = t.points;
  if (pts.length < 3) return false;
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const a = pts[i], b = pts[j];
    if ((a.lat > lat) !== (b.lat > lat) && lon < ((b.lon - a.lon) * (lat - a.lat)) / (b.lat - a.lat) + a.lon) inside = !inside;
  }
  return inside;
}

function createCustomer(house) {
  const c = {
    id: uid(), firstName: '', lastName: '', phone: '', email: '', notes: '', dealValue: 0,
    createdAt: nowISO(), stageId: stages()[0]?.id || null, houseId: house?.id || null,
  };
  S.customers.push(c);
  save();
  return c;
}

function deleteHouse(id) {
  S.houses = S.houses.filter((h) => h.id !== id);
  S.visits = S.visits.filter((v) => v.houseId !== id);
  S.customers.forEach((c) => { if (c.houseId === id) c.houseId = null; });
  save();
}
function deleteCustomer(id) {
  S.customers = S.customers.filter((c) => c.id !== id);
  S.appointments = S.appointments.filter((a) => a.customerId !== id);
  save();
}
function deleteRep(id) {
  S.reps = S.reps.filter((r) => r.id !== id);
  S.visits.forEach((v) => { if (v.repId === id) v.repId = null; });
  S.appointments.forEach((a) => { if (a.setterId === id) a.setterId = null; if (a.closerId === id) a.closerId = null; });
  S.territories.forEach((t) => { if (t.repId === id) t.repId = null; });
  save();
}
function deleteStatus(id) {
  S.statuses = S.statuses.filter((s) => s.id !== id);
  S.visits.forEach((v) => { if (v.statusId === id) v.statusId = null; });
  S.houses.forEach((h) => { if (h.statusId === id) h.statusId = null; });
  save();
}
function deleteStage(id) {
  S.stages = S.stages.filter((s) => s.id !== id);
  S.customers.forEach((c) => { if (c.stageId === id) c.stageId = null; });
  save();
}

/* ---------------------------------------------------------------- demo data */

function loadDemo(center) {
  const st = statuses(), sg = stages();
  if (!S.reps.length) S.reps.push({ id: uid(), name: 'Me', colorHex: '#0090FF', isMe: true });
  for (const [name, hex] of [['Jordan', '#F76B15'], ['Priya', '#30A46C'], ['Marcus', '#D6409F']]) {
    if (!S.reps.some((r) => r.name === name)) S.reps.push({ id: uid(), name, colorHex: hex, isMe: false });
  }
  const R = S.reps;
  const weights = { 'Not Home': 35, 'Not Interested': 22, 'Come Back': 15, Lead: 12, Appointment: 8, Sold: 5, 'Do Not Knock': 3 };
  const pool = st.flatMap((s) => Array(weights[s.name] ?? 5).fill(s));
  const streets = ['Juniper Ln', 'Alder St', 'Quail Run', 'Larkspur Ave', 'Sorrel Ct', 'Birchwood Dr'];
  const firsts = ['Avery', 'Sam', 'Riley', 'Dana', 'Morgan', 'Casey', 'Jamie', 'Quinn', 'Rowan', 'Hayden', 'Elena', 'Omar', 'Grace', 'Theo', 'Nadia', 'Luis'];
  const lasts = ['Hart', 'Okafor', 'Lindqvist', 'Patel', 'Moreno', 'Kim', 'Fischer', 'Nguyen', 'Brooks', 'Silva', 'Ward', 'Novak'];
  const latStep = 0.0016, lonStep = 0.0008;
  const customers = [];

  streets.forEach((street, si) => {
    for (let hi = 0; hi < 9; hi++) {
      const h = {
        id: uid(), address: `${100 + hi * 12 + (si % 2)} ${street}`, notes: '', createdAt: nowISO(), statusId: null,
        latitude: center[0] + (si - 2.5) * latStep + rnd(-5e-5, 5e-5),
        longitude: center[1] + (hi - 4) * lonStep + rnd(-5e-5, 5e-5),
      };
      S.houses.push(h);
      if (Math.random() >= 0.75 || !pool.length) continue;
      const dates = Array.from({ length: rint(1, 3) }, () => new Date(Date.now() - rint(10, 14 * 24 * 60) * 60000)).sort((a, b) => a - b);
      let last = null;
      for (const d of dates) {
        last = pick(pool);
        S.visits.push({ id: uid(), date: d.toISOString(), note: '', houseId: h.id, repId: pick(R).id, statusId: last.id });
      }
      h.statusId = last.id;
      if (isLeadish(last)) {
        const c = createCustomer(h);
        c.firstName = pick(firsts);
        c.lastName = pick(lasts);
        c.phone = `555-01${rint(10, 99)}`;
        c.dealValue = rint(8, 32) * 1000;
        c.stageId = last.kind === 'sale' ? (sg.find((s) => s.name === 'Won')?.id ?? null) : (sg.length ? pick(sg.slice(0, 3)).id : null);
        customers.push(c);
      }
    }
  });

  for (const c of customers) {
    if (Math.random() < 0.5) continue;
    const day = new Date();
    day.setDate(day.getDate() + rint(-3, 7));
    day.setHours(rint(9, 18), pick([0, 30]), 0, 0);
    const lastRep = visitsOf(get('houses', c.houseId))[0]?.repId;
    S.appointments.push({
      id: uid(), customerId: c.id, start: day.toISOString(), durationMinutes: 60, notes: '',
      setterId: lastRep || R[0].id, closerId: Math.random() < 0.7 ? pick(R).id : null,
      outcome: day < new Date() ? pick(['completed', 'sold', 'noShow']) : 'scheduled',
    });
  }

  const half = 4.5 * lonStep;
  const box = (from, to) => [[-3.1, from], [-3.1, to], [3.1, to], [3.1, from]].map(([la, lo]) => ({ lat: center[0] + la * latStep, lon: center[1] + lo }));
  S.territories.push(
    { id: uid(), name: 'West Side', colorHex: '#3E63DD', points: box(-half - lonStep / 2, -lonStep / 4), repId: R.find((r) => r.name === 'Jordan')?.id || null, createdAt: nowISO() },
    { id: uid(), name: 'East Side', colorHex: '#12A594', points: box(lonStep / 4, half + lonStep / 2), repId: R.find((r) => r.name === 'Priya')?.id || null, createdAt: nowISO() },
  );
  save();
}

/* ---------------------------------------------------------------- ui state */

const ui = {
  tab: 'map',
  stacks: { customers: [], planner: [], pipeline: [], team: [] },
  sheets: [],
  search: '',
  day: dayKey(new Date()),
  month: (() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1); })(),
  period: 'week',
  hidden: new Set(),
  hideUnknocked: false,
  mapMode: 'knock',
  draft: [],
  fitOnShow: false,
  demoMsg: '',
  minimized: null, // an appointment swiped down into its customer: { sheet, customerId }
  ask: { msgs: [], busy: false }, // the Ask Knock chat: [{ role: 'user' | 'assistant', text, proposals, offline }]
};

/* ---------------------------------------------------------------- small html helpers */

const sec = (t) => `<div class="sec">${t}</div>`;
const group = (inner) => `<div class="group">${inner}</div>`;
const foot = (t) => `<div class="foot">${t}</div>`;
// Very dark colors (like Do Not Knock) would vanish on dark backgrounds, so lift them in dark mode.
const darkMode = matchMedia('(prefers-color-scheme: dark)');
/** Appearance setting: 'auto' follows the phone, 'light' / 'dark' force one look. */
const isDark = () => (S.appearance === 'dark') || (S.appearance !== 'light' && darkMode.matches);
let mapIsDark = null; // style key the map was last drawn with (light/dark + satellite)
function applyTheme() {
  const dark = isDark();
  if (S.appearance === 'light' || S.appearance === 'dark') document.documentElement.dataset.theme = S.appearance;
  else delete document.documentElement.dataset.theme;
  $('#theme-color')?.setAttribute('content', dark ? '#000000' : '#f2f2f7');
  // A full style reload (diff: false) fires style.load, which re-adds the houses/territory layers.
  if (map && mapIsDark !== null && mapIsDark !== mapStyleKey()) map.setStyle(mapStyle(dark), { diff: false });
  mapIsDark = mapStyleKey();
}
function tone(hex) {
  if (!isDark()) return hex;
  const n = parseInt(hex.slice(1), 16), r = n >> 16, g = (n >> 8) & 255, b = n & 255;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b < 40 ? '#B0B4BA' : hex;
}
const chip = (text, hex) => { hex = tone(hex); return `<span class="chip" style="background:${hex}2e;color:${hex}">${esc(text)}</span>`; };
const opt = (v, label, cur) => `<option value="${esc(v)}"${v === (cur || '') ? ' selected' : ''}>${esc(label)}</option>`;
const avatar = (r, size = 30) =>
  `<span class="av" style="width:${size}px;height:${size}px;font-size:${size * 0.45}px;background:${r?.colorHex || '#8B8D98'};color:#fff">${esc(r?.name?.[0] || '–')}</span>`;
const empty = (icon, title, text) => `<div class="empty">${ic(icon)}<b>${esc(title)}</b><span>${text}</span></div>`;
const inputRow = (bind, val, placeholder, type = 'text', extra = '') =>
  `<div class="row"><input type="${type}" data-bind="${bind}" value="${esc(val)}" placeholder="${esc(placeholder)}" ${extra}></div>`;

function dot(status, size = 28) {
  const c = status ? status.colorHex : '#ffffff';
  const border = status ? '#ffffff' : '#8B8D98';
  const fg = status ? '#ffffff' : '#8B8D98';
  return `<span class="pin" style="width:${size}px;height:${size}px;background:${c};border-color:${border};color:${fg}">${size >= 20 ? ic(status ? status.symbol : 'house') : ''}</span>`;
}

function swatches(current, attrs) {
  return `<div class="swatches">${PALETTE.map((c) => `<button class="sw" style="background:${c}" ${attrs(c)} aria-label="${c}">${c === current ? ic('check') : ''}</button>`).join('')}</div>`;
}

/* ---------------------------------------------------------------- views
   Each view returns { title, body, left?, right?, flush? }. Views render in a tab page
   or inside a sheet; pushing a view adds it to whichever one the tap came from. */

const V = {};

V.gone = () => ({ title: 'Not found', body: empty('question', 'Not found', 'This item was deleted.') });

/* --- map sheets --- */

V.house = (e) => {
  const h = get('houses', e.id);
  if (!h) return V.gone();
  const vs = visitsOf(h), last = vs[0], cust = customerOf(h);
  const lastRep = last && get('reps', last.repId);
  return {
    title: `<span data-title="${h.id}">${esc(h.address || 'New house')}</span>`,
    body:
      group(
        inputRow(`houses.${h.id}.address`, h.address, 'Address') +
        (last ? `<div class="row"><span class="lbl">Last knock</span><span class="val">${ago(last.date)} · ${esc(lastRep?.name || 'Unknown')}</span></div>` : ''),
      ) +
      sec('Log a knock') +
      group(
        `<div class="row"><input id="visit-note" placeholder="Note (optional)"></div>` +
        `<div class="sgrid">${statuses().map((s) => {
          const on = h.statusId === s.id, c = tone(s.colorHex);
          return `<button class="stile" style="background:${on ? c : c + '24'};color:${on ? '#fff' : c}" data-act="knock" data-house="${h.id}" data-status="${s.id}">${ic(s.symbol)}<span>${esc(s.name)}</span></button>`;
        }).join('')}</div>`,
      ) +
      followUpHTML(h) +
      sec('Customer') +
      group(cust ? customerRow(cust) : `<button class="row link" data-act="cust-create" data-house="${h.id}">${ic('person')}Create customer</button>`) +
      sec('House notes') +
      group(`<div class="row"><textarea rows="2" data-bind="houses.${h.id}.notes" placeholder="Dog in yard, gate code, best time…">${esc(h.notes)}</textarea></div>`) +
      (vs.length ? sec(`History (${vs.length})`) + group(vs.map(visitRow).join('')) : '') +
      `<div class="group mt">${`<button class="row danger" data-act="house-del" data-id="${h.id}">Delete house</button>`}</div>`,
  };
};

function followUpHTML(h) {
  const f = h.followUp;
  if (!f) return sec('Follow-up') + group(`<button class="row link" data-act="fu-add" data-id="${h.id}">${ic('clock')}Add a follow-up</button>`);
  const late = new Date(f.dueAt) <= new Date(), rep = get('reps', f.repId);
  return sec('Follow-up') + group(
    `<label class="row"><span class="lbl${late ? ' danger' : ''}">${late ? 'Overdue' : 'Due'}</span><input class="right" type="datetime-local" data-fu="${h.id}" value="${toLocalInput(f.dueAt)}"></label>` +
    `<div class="row"><span class="grow"><span class="t">${esc(rep?.name || 'Unassigned')}</span>${f.note ? `<span class="s">${esc(f.note)}</span>` : ''}</span><button class="mini-btn" data-act="fu-done" data-id="${h.id}">Done</button></div>`,
  ) + foot('A reminder is sent to their phone when it’s due (if notifications are on in Settings).');
}

function visitRow(v) {
  const s = get('statuses', v.statusId), r = get('reps', v.repId);
  return `<div class="row">${dot(s, 24)}<span class="grow"><span class="t">${esc(s?.name || 'Unknown')}</span>${v.note ? `<span class="s">${esc(v.note)}</span>` : ''}</span><span class="right-meta"><span>${fmtDayTime(v.date)}</span><small>${esc(r?.name || '')}</small></span></div>`;
}

V.mapMenu = () => ({
  title: 'Map',
  left: `<button class="pill-btn" data-act="sheet-close">Cancel</button>`,
  right: '',
  body: group(
    `<button class="row" data-act="draw-start">${ic('pencil')}<span class="grow">Draw territory</span></button>` +
    `<button class="row" data-act="open-terrs">${ic('square')}<span class="grow">Territories</span>${ic('chev', 'chev')}</button>` +
    `<button class="row" data-act="map-type">${ic(isSatellite() ? 'map' : 'globe')}<span class="grow">${isSatellite() ? 'Standard map' : 'Satellite view'}</span></button>` +
    (isSatellite() ? `<button class="row" data-act="county-photos">${ic('globe')}<span class="grow"><span class="t">County aerial photos</span><span class="s">${COUNTY_LABELS[countyPhotos()][1]}</span></span><span class="val">${COUNTY_LABELS[countyPhotos()][0]}</span></button>` : '') +
    `<button class="row" data-act="fit">${ic('expand')}<span class="grow">Fit all houses</span></button>` +
    `<button class="row" data-act="theme-toggle">${ic(isDark() ? 'sun' : 'moon')}<span class="grow">${isDark() ? 'Light mode' : 'Dark mode'}</span></button>`,
  ),
});

V.terrNew = (e) => {
  const d = e.draft;
  return {
    title: 'New territory',
    left: `<button class="pill-btn" data-act="sheet-close">Cancel</button>`,
    right: `<button class="pill-btn strong" data-act="terr-save">Save</button>`,
    body:
      group(`<div class="row"><input data-draft="name" value="${esc(d.name)}" placeholder="Territory name"></div>`) +
      sec('Color') + group(swatches(d.colorHex, (c) => `data-act="draft-set" data-field="colorHex" data-val="${c}"`)) +
      `<div class="group mt"><label class="row"><span class="lbl">Assigned rep</span><select data-draft="repId">${opt('', 'Unassigned', d.repId)}${reps().map((r) => opt(r.id, r.name, d.repId)).join('')}</select></label></div>`,
  };
};

V.terrs = () => {
  const list = [...S.territories].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  if (!list.length) return { title: 'Territories', body: empty('square', 'No territories', 'Use “Draw territory” on the map to outline one.') };
  return {
    title: 'Territories',
    body: group(list.map((t) => {
      const inside = S.houses.filter((h) => insideTerritory(t, h.latitude, h.longitude));
      const knocked = inside.filter((h) => h.statusId).length;
      const pct = inside.length ? (knocked / inside.length) * 100 : 0;
      return `<div class="row" data-act="focus-terr" data-id="${t.id}"><span class="tbar" style="background:${t.colorHex}"></span><span class="grow"><span class="t">${esc(t.name)}</span><span class="s">${knocked}/${inside.length} doors knocked</span>${inside.length ? `<span class="prog"><i style="width:${pct}%;background:${t.colorHex}"></i></span>` : ''}</span><select class="mini" data-bind="territories.${t.id}.repId">${opt('', 'Unassigned', t.repId)}${reps().map((r) => opt(r.id, r.name, t.repId)).join('')}</select><button class="icon-btn danger" data-act="terr-del" data-id="${t.id}" aria-label="Delete">${ic('trash')}</button></div>`;
    }).join('')),
  };
};

/* --- customers --- */

function customerRow(c) {
  const st = get('stages', c.stageId), col = st?.colorHex || '#8B8D98', addr = get('houses', c.houseId)?.address;
  return `<button class="row" data-act="push" data-v="customer" data-id="${c.id}"><span class="av" style="background:${col}2e;color:${col}">${esc(initials(c))}</span><span class="grow"><span class="t">${esc(fullName(c))}</span>${addr ? `<span class="s">${esc(addr)}</span>` : ''}</span>${st ? chip(st.name, st.colorHex) : ''}${ic('chev', 'chev')}</button>`;
}

function customerListHTML() {
  const q = ui.search.trim().toLowerCase();
  const all = [...S.customers].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  if (!all.length) return empty('people', 'No customers yet', 'Log a lead on the map or tap + to add one.');
  const list = q
    ? all.filter((c) => fullName(c).toLowerCase().includes(q) || c.phone.includes(q) || (get('houses', c.houseId)?.address || '').toLowerCase().includes(q))
    : all;
  if (!list.length) return empty('search', 'No results', `No customers match “${esc(ui.search)}”.`);
  // Swipe a row left to show Delete (see the gesture handlers near the bottom).
  return group(list.map((c) => `<div class="swipe"><button class="swipe-del" data-act="cust-quick-del" data-id="${c.id}">Delete</button>${customerRow(c)}</div>`).join(''));
}

V.customersRoot = () => ({
  title: 'Customers',
  right: `<button class="nav-btn" data-act="cust-new" aria-label="Add customer">${ic('plus')}</button>`,
  body: `<div class="search">${ic('search')}<input type="search" id="cust-search" value="${esc(ui.search)}" placeholder="Name, phone or address"></div><div id="cust-list">${customerListHTML()}</div>`,
});

function linksHTML(c) {
  const d = c.phone.replace(/[^\d+]/g, '');
  return [
    c.phone && `<a class="lnk" href="tel:${d}">${ic('phone')}Call</a>`,
    c.phone && `<a class="lnk" href="sms:${d}">${ic('message')}Text</a>`,
    c.email && `<a class="lnk" href="mailto:${esc(c.email)}">${ic('mail')}Email</a>`,
  ].filter(Boolean).join('');
}

V.customer = (e) => {
  const c = get('customers', e.id);
  if (!c) return V.gone();
  const b = (f) => `customers.${c.id}.${f}`;
  const house = get('houses', c.houseId), hs = house && get('statuses', house.statusId);
  const appts = S.appointments.filter((a) => a.customerId === c.id).sort((a, b2) => b2.start.localeCompare(a.start));
  return {
    title: `<span data-title="${c.id}">${esc(fullName(c))}</span>`,
    body:
      sec('Contact') +
      group(
        inputRow(b('firstName'), c.firstName, 'First name', 'text', 'autocapitalize="words"') +
        inputRow(b('lastName'), c.lastName, 'Last name', 'text', 'autocapitalize="words"') +
        inputRow(b('phone'), c.phone, 'Phone', 'tel') +
        inputRow(b('email'), c.email, 'Email', 'email') +
        `<div class="row links" id="links-${c.id}">${linksHTML(c)}</div>`,
      ) +
      sec('Deal') +
      group(
        `<label class="row"><span class="lbl">Stage</span><select data-bind="${b('stageId')}">${opt('', 'None', c.stageId)}${stages().map((s) => opt(s.id, s.name, c.stageId)).join('')}</select></label>` +
        `<label class="row"><span class="lbl">Value</span><input class="right" type="number" inputmode="decimal" data-type="number" data-bind="${b('dealValue')}" value="${c.dealValue || ''}" placeholder="$0"></label>` +
        (house ? `<div class="row"><span class="lbl">Address</span><span class="val">${esc(houseName(house))}</span></div>` : '') +
        (hs ? `<div class="row"><span class="lbl">Door status</span><span class="val">${chip(hs.name, hs.colorHex)}</span></div>` : ''),
      ) +
      sec('Appointments') +
      group(
        appts.map((a) => `<button class="row" data-act="appt-edit" data-id="${a.id}">${apptHTML(a, true)}</button>`).join('') +
        `<button class="row link" data-act="appt-new" data-customer="${c.id}">${ic('calendar')}Schedule appointment</button>`,
      ) +
      (PAYMENTS_ON ? sec('Invoices') +
      group(
        S.invoices.filter((i) => i.customerId === c.id).sort((a, b2) => b2.createdAt.localeCompare(a.createdAt)).map(invoiceRow).join('') +
        `<button class="row link" data-act="inv-new" data-customer="${c.id}">${ic('dollar')}New invoice</button>`,
      ) : '') +
      sec('Notes') +
      group(`<div class="row"><textarea rows="3" data-bind="${b('notes')}" placeholder="Notes">${esc(c.notes)}</textarea></div>`) +
      `<div class="group mt"><button class="row danger" data-act="cust-del" data-id="${c.id}">Delete customer</button></div>` +
      draftBarHTML(c.id),
  };
};

// The appointment swiped down into this customer: a bar at the bottom; tap it to keep going.
function draftBarHTML(customerId) {
  const m = ui.minimized;
  if (m?.customerId !== customerId) return '';
  const e = m.sheet.stack[0], d = e.draft;
  return `<button class="draft-bar" data-act="appt-restore">${ic('calendar')}<span class="grow"><span class="t">${e.id ? 'Appointment' : 'New appointment'}</span>` +
    `<span class="s">${esc(fmtDayTime(d.start))} · Not saved</span></span><span class="draft-open">Open</span></button><div class="draft-space"></div>`;
}

/* --- invoices --- */

function invoiceRow(inv) {
  const [label, hex] = INVOICE_STATUS[invoiceStatus(inv)];
  return `<button class="row" data-act="inv-open" data-id="${inv.id}"><span class="grow"><span class="t">Invoice #${esc(inv.number)}</span>` +
    `<span class="s">${fmtDay(inv.createdAt)}${inv.dueDate ? ` · due ${fmtDay(keyToDate(inv.dueDate))}` : ''}</span></span>${chip(label, hex)}<span class="val">${cents(invoiceTotal(inv))}</span></button>`;
}

V.invoice = (e) => {
  const d = e.draft, inv = e.id && get('invoices', e.id);
  const st = inv ? invoiceStatus(inv) : 'draft', [label, hex] = INVOICE_STATUS[st];
  const c = get('customers', d.customerId), ps = inv ? paymentsOf(inv) : [];
  const open = st !== 'paid' && st !== 'void';
  const line = (l, i) => `<div class="row inv-line">` +
    `<input class="inv-desc" data-line="${i}" data-field="desc" value="${esc(l.desc)}" placeholder="Item or service" autocapitalize="sentences"${open ? '' : ' disabled'}>` +
    `<input class="inv-qty" data-line="${i}" data-field="qty" type="text" inputmode="decimal" value="${esc(l.qty)}" aria-label="Quantity"${open ? '' : ' disabled'}>` +
    `<span class="inv-x">×</span>` +
    `<input class="inv-price" data-line="${i}" data-field="price" type="text" inputmode="decimal" value="${l.unitCents ? (l.unitCents / 100).toFixed(2) : ''}" placeholder="$0.00" aria-label="Price"${open ? '' : ' disabled'}>` +
    (open ? `<button class="icon-btn" data-act="inv-line-del" data-i="${i}" aria-label="Remove item">${ic('x')}</button>` : '') + `</div>`;
  const link = e.link || (inv?.checkoutUrl && inv.checkoutExpiresAt > Date.now() + 60000 ? { url: inv.checkoutUrl, expiresAt: inv.checkoutExpiresAt } : null);
  return {
    title: `Invoice #${esc(d.number)}`,
    left: `<button class="pill-btn" data-act="sheet-close">${open ? 'Cancel' : 'Close'}</button>`,
    right: open ? `<button class="pill-btn strong" data-act="inv-save">Save</button>` : '',
    body:
      group(
        `<div class="row"><span class="lbl">Customer</span><span class="val">${esc(c ? fullName(c) : 'No customer')}</span></div>` +
        `<div class="row"><span class="lbl">Status</span><span class="val">${chip(label, hex)}</span></div>`,
      ) +
      sec('Items') +
      group(
        d.lineItems.map(line).join('') +
        (open ? `<button class="row link" data-act="inv-line-add">${ic('plus')}Add item</button>` : '') +
        `<div class="row inv-total"><span class="grow">Total</span><b id="inv-total">${cents(invoiceTotal(d))}</b></div>`,
      ) +
      sec('Details') +
      group(
        `<label class="row"><span class="lbl">Due</span><input class="right" type="date" data-draft="dueDate" value="${esc(d.dueDate || '')}"${open ? '' : ' disabled'}></label>` +
        `<div class="row"><textarea rows="2" data-draft="notes" placeholder="Notes for this invoice"${open ? '' : ' disabled'}>${esc(d.notes)}</textarea></div>`,
      ) +
      (ps.length ? sec('Payments') + group(ps.map((p) => `<div class="row"><span class="grow"><span class="t">${cents(p.amountCents)} · ${PAY_METHODS[p.method] || esc(p.method)}</span><span class="s">${fmtDayTime(p.paidAt)}</span></span></div>`).join('')) : '') +
      (open ? sec('Get paid') + group(
        (link
          ? `<div class="row"><span class="grow"><span class="t">Payment link ready</span><span class="s">Card or Apple Pay · works until ${fmtDayTime(new Date(link.expiresAt).toISOString())}</span></span></div>` +
            `<button class="row link" data-act="inv-text">${ic('message')}Text link to ${esc(c?.firstName || 'customer')}</button>` +
            `<button class="row link" data-act="inv-share">${ic('upload')}Share or copy link</button>`
          : `<button class="row link" data-act="inv-link"${e.busy ? ' disabled' : ''}>${ic('dollar')}${e.busy ? 'Creating payment link…' : 'Get card payment link'}</button>`) +
        `<div class="row"><span class="grow">Paid another way</span><button class="mini-btn" data-act="inv-paid" data-m="cash">Cash</button><button class="mini-btn" data-act="inv-paid" data-m="check">Check</button></div>`,
      ) + foot('The payment link opens a secure Stripe page. When the customer pays, this invoice turns Paid on everyone’s phone.') : '') +
      (inv ? `<div class="group mt">${open
        ? (st === 'draft' && !ps.length ? `<button class="row danger" data-act="inv-del">Delete invoice</button>` : `<button class="row danger" data-act="inv-void">Void invoice</button>`)
        : ''}</div>` : ''),
  };
};

function invoiceDraft(inv) {
  return {
    customerId: inv.customerId || '', number: inv.number, repId: inv.repId || null, status: inv.status || 'draft',
    dueDate: inv.dueDate || '', notes: inv.notes || '',
    lineItems: (inv.lineItems?.length ? inv.lineItems : [{ desc: '', qty: 1, unitCents: 0 }]).map((l) => ({ ...l })),
  };
}

// Writes the open invoice sheet's draft into S (creating the invoice the first time); returns it.
function saveInvoice(e) {
  const d = e.draft;
  const lineItems = d.lineItems
    .map((l) => ({ desc: String(l.desc || '').trim(), qty: Number(l.qty) || 1, unitCents: Math.max(0, Math.round(Number(l.unitCents) || 0)) }))
    .filter((l) => l.desc || l.unitCents);
  const rec = { ...d, lineItems, totalCents: lineItems.reduce((t, l) => t + lineCents(l), 0), updatedAt: nowISO() };
  let inv = e.id && get('invoices', e.id);
  if (inv) Object.assign(inv, rec, { status: inv.status === 'void' ? 'void' : inv.status === 'draft' ? rec.status : inv.status });
  else { S.invoices.push(inv = { id: uid(), createdAt: nowISO(), ...rec }); e.id = inv.id; }
  e.draft.lineItems = lineItems.length ? lineItems.map((l) => ({ ...l })) : [{ desc: '', qty: 1, unitCents: 0 }];
  save();
  return inv;
}

const nextInvoiceNumber = () => Math.max(1000, ...S.invoices.map((i) => Number(i.number) || 0)) + 1;

/* --- Ask Knock (step 7) ---
   Questions go to the server (askKnock: Claude with read-only lookups into the team's data). With no
   signal, or before the server is set up, simple questions are answered here from this phone's data. */

const ASK_SUGGESTIONS = ['How many doors have I knocked today?', 'Who do I need to go back to?', 'What appointments are today?', 'How’s the pipeline looking?'];

V.ask = () => {
  const { msgs, busy } = ui.ask;
  const bubble = (m, i) => `<div class="ask-msg ${m.role}">${esc(m.text).replace(/\n/g, '<br>')}` +
    (m.proposals || []).map((p, j) => p.type === 'followUp'
      ? `<button class="ask-prop${p.done ? ' done' : ''}" data-act="ask-confirm" data-i="${i}" data-j="${j}"${p.done ? ' disabled' : ''}>${ic(p.done ? 'check' : 'clock')}` +
        `<span>${p.done ? 'Follow-up added' : 'Confirm follow-up'}: ${esc(p.address || 'house')}, ${esc(fmtDay(p.dueAt))} ${esc(fmtTime(p.dueAt))}</span></button>`
      : '').join('') +
    (m.offline ? '<small class="ask-note">Answered on this phone (no server)</small>' : '') + `</div>`;
  return {
    title: `${ic('wand')} Ask Knock`,
    body: `<div class="ask">` +
      (msgs.length
        ? msgs.map(bubble).join('') + (busy ? '<div class="ask-msg assistant busy"><i></i><i></i><i></i></div>' : '')
        : `<div class="ask-intro">Ask about your doors, follow-ups, appointments and pipeline.</div>` +
          `<div class="ask-chips">${ASK_SUGGESTIONS.map((q) => `<button class="ask-chip" data-act="ask-send" data-q="${esc(q)}">${esc(q)}</button>`).join('')}</div>`) +
      `<form class="ask-bar" data-act-submit="ask-send"><input id="ask-input" placeholder="Ask a question" autocomplete="off" enterkeyhint="send"${busy ? ' disabled' : ''}>` +
      `<button type="button" class="ask-send" data-act="ask-send" aria-label="Send"${busy ? ' disabled' : ''}>${ic('chev')}</button></form>` +
      `<div class="foot">Uses your team’s Knock data. Questions are answered by Anthropic’s Claude.</div></div>`,
  };
};

// The phone's clock and day boundaries, so "today" means the rep's today.
function askClock() {
  const now = new Date(), day = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const week = new Date(day); week.setDate(day.getDate() - day.getDay());
  return { todayStart: day.toISOString(), weekStart: week.toISOString(), monthStart: new Date(now.getFullYear(), now.getMonth(), 1).toISOString(), tzOffset: now.getTimezoneOffset() };
}

// No signal: the questions people ask most, answered from this phone's copy of the data.
function offlineAnswer(q) {
  q = q.toLowerCase();
  const list = (xs) => xs.map((x) => `• ${x}`).join('\n');
  if (/follow|go back|come back|call ?back|callback|revisit/.test(q)) {
    const fus = myFollowUps(), due = fus.filter((h) => new Date(h.followUp.dueAt) <= new Date());
    if (!fus.length) return 'You have no follow-ups.';
    return `${due.length} of your ${fus.length} follow-ups ${due.length === 1 ? 'is' : 'are'} due now.\n` +
      list(fus.slice(0, 8).map((h) => `${houseName(h)}: ${get('statuses', h.followUp.statusId)?.name || 'follow up'}, ${fmtDay(h.followUp.dueAt)} ${fmtTime(h.followUp.dueAt)}`));
  }
  if (/appoint|appt|booked|schedule/.test(q)) {
    const today = S.appointments.filter((a) => dayKey(a.start) === dayKey(new Date())).sort((a, b) => a.start.localeCompare(b.start));
    if (!today.length) return 'No appointments today.';
    return `${today.length} appointment${today.length === 1 ? '' : 's'} today:\n` +
      list(today.map((a) => `${fmtTime(a.start)} ${fullName(get('customers', a.customerId) || { firstName: '', lastName: '' })}${a.closerId ? '' : ' (no tech yet)'}`));
  }
  if (/pipeline|stage|deal|customer|won|quote/.test(q)) {
    return list(stages().map((s) => {
      const cs = S.customers.filter((c) => c.stageId === s.id);
      return `${s.name}: ${cs.length}${cs.length ? ` (${money(cs.reduce((t, c) => t + (Number(c.dealValue) || 0), 0))})` : ''}`;
    }));
  }
  if (/door|knock|lead|sale|sold|today|how many/.test(q)) {
    const mine = oneADay(S.visits.filter((v) => v.repId === me()?.id && inPeriod(v.date, 'today')));
    const leads = mine.filter((v) => isLeadish(get('statuses', v.statusId))).length;
    return `You’ve knocked ${mine.length} door${mine.length === 1 ? '' : 's'} today, with ${leads} lead${leads === 1 ? '' : 's'}.`;
  }
  return 'Without a signal I can answer about your doors today, follow-ups, today’s appointments and the pipeline. For anything else, try again when you’re online.';
}

function scrollAskToEnd() {
  const body = [...document.querySelectorAll('.sheet-body')].at(-1);
  if (body?.querySelector('.ask')) body.scrollTop = body.scrollHeight;
}

/* --- planner --- */

function apptHTML(a, showDay) {
  const c = get('customers', a.customerId), st = c && get('stages', c.stageId), addr = c && get('houses', c.houseId)?.address;
  const setter = get('reps', a.setterId), tech = get('reps', a.closerId), o = OUTCOMES[a.outcome] || OUTCOMES.scheduled;
  return `<span class="appt-time">${showDay ? `<b>${fmtDay(a.start)}</b>` : ''}<span>${fmtTime(a.start)}</span><small>${fmtLengthShort(a.durationMinutes)}</small></span>` +
    `<span class="appt-bar" style="background:${st?.colorHex || '#0090FF'}"></span>` +
    `<span class="grow"><span class="t">${esc(c ? fullName(c) : 'No customer')}</span>${addr ? `<span class="s">${esc(addr)}</span>` : ''}` +
    `<span class="s team"><span>${ic('person')}${esc(setter?.name || '—')}</span><span class="${tech ? '' : 'warn'}">${ic('check')}${esc(tech?.name || 'No tech')}</span>${a.bookingType ? `<span>${ic('back')}${esc(BOOKING_TYPES[a.bookingType] || '')}</span>` : ''}</span></span>` +
    `<span class="outc${a.outcome === 'sold' ? ' sold' : ''}">${ic(o[1])}</span>`;
}

function calendarHTML() {
  const m = ui.month, y = m.getFullYear(), mo = m.getMonth();
  const start = new Date(y, mo, 1).getDay(), days = new Date(y, mo + 1, 0).getDate();
  const busy = new Set(S.appointments.map((a) => dayKey(a.start)));
  const today = dayKey(new Date());
  let cells = '';
  for (let i = 0; i < start; i++) cells += '<span></span>';
  for (let d = 1; d <= days; d++) {
    const k = `${y}-${pad(mo + 1)}-${pad(d)}`;
    cells += `<button class="day${k === today ? ' today' : ''}${k === ui.day ? ' sel' : ''}" data-act="day" data-date="${k}">${d}${busy.has(k) ? '<i class="dot"></i>' : ''}</button>`;
  }
  const label = m.toLocaleDateString([], { month: 'long', year: 'numeric' });
  return `<div class="cal"><div class="cal-head"><b>${label}</b><span class="grow"></span><button class="icon-btn link" data-act="month" data-d="-1" aria-label="Previous month">${ic('left')}</button><button class="icon-btn link" data-act="month" data-d="1" aria-label="Next month">${ic('chev')}</button></div>` +
    `<div class="cal-grid">${['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'].map((d) => `<span class="dow">${d}</span>`).join('')}${cells}</div></div>`;
}

V.plannerRoot = () => {
  const byStart = (a, b) => a.start.localeCompare(b.start);
  const dayAppts = S.appointments.filter((a) => dayKey(a.start) === ui.day).sort(byStart);
  const needs = S.appointments.filter((a) => !a.closerId && new Date(a.start) > new Date() && a.outcome === 'scheduled').sort(byStart);
  const dayLabel = keyToDate(ui.day).toLocaleDateString([], { weekday: 'long', month: 'short', day: 'numeric' });
  return {
    title: 'Planner',
    right: `<button class="pill-btn" data-act="ask">${ic('wand')} Ask</button><button class="pill-btn" data-act="today">Today</button><button class="nav-btn" data-act="appt-new" aria-label="New appointment">${ic('plus')}</button>`,
    body:
      calendarHTML() +
      sec(dayLabel) +
      group(dayAppts.length
        ? dayAppts.map((a) => `<button class="row" data-act="appt-edit" data-id="${a.id}">${apptHTML(a, false)}</button>`).join('')
        : '<div class="row muted">No appointments</div>') +
      followUpListHTML() +
      (needs.length ? sec('Needs a tech') + group(needs.map((a) => `<button class="row" data-act="appt-edit" data-id="${a.id}">${apptHTML(a, true)}</button>`).join('')) : ''),
  };
};

function followUpListHTML() {
  const list = myFollowUps();
  if (!list.length) return '';
  const now = new Date();
  return sec(`Your follow-ups (${list.length})`) + group(list.map((h) => {
    const f = h.followUp, s = get('statuses', f.statusId), late = new Date(f.dueAt) <= now;
    return `<button class="row" data-act="fu-show" data-id="${h.id}">${dot(s, 28)}<span class="grow"><span class="t">${esc(houseName(h))}</span>` +
      `<span class="s">${esc(s?.name || '')}${f.note ? ` · ${esc(f.note)}` : ''}</span></span>` +
      `<span class="right-meta${late ? ' late' : ''}"><span>${late ? 'Overdue' : dayKey(f.dueAt) === dayKey(now) ? 'Today' : fmtDay(f.dueAt)}</span><small>${fmtTime(f.dueAt)}</small></span></button>`;
  }).join(''));
}

V.appt = (e) => {
  const d = e.draft;
  const custs = [...S.customers].sort((a, b) => fullName(a).localeCompare(fullName(b)));
  const repOpts = (cur, none) => opt('', none, cur) + reps().map((r) => opt(r.id, r.name, cur)).join('');
  return {
    title: e.id ? 'Appointment' : 'New appointment',
    left: `<button class="pill-btn" data-act="sheet-close">Cancel</button>`,
    right: `<button class="pill-btn strong" data-act="appt-save">Save</button>`,
    body:
      group(`<label class="row"><span class="lbl">Customer</span><select data-draft="customerId">${opt('', 'None', d.customerId)}${custs.map((c) => opt(c.id, fullName(c), d.customerId)).join('')}</select></label>`) +
      sec('When') +
      group(
        `<label class="row"><span class="lbl">Start</span><input class="right" type="datetime-local" data-draft="start" data-type="datetime" value="${toLocalInput(d.start)}"></label>` +
        `<label class="row"><span class="lbl">Length</span><select data-draft="durationMinutes" data-type="number">${(LENGTHS.includes(d.durationMinutes) ? LENGTHS : [...LENGTHS, d.durationMinutes].sort((a, b) => a - b)).map((n) => `<option value="${n}"${n === d.durationMinutes ? ' selected' : ''}>${fmtLength(n)}</option>`).join('')}</select></label>`,
      ) +
      sec('Booking') +
      group(`<label class="row"><span class="lbl">Booking type</span><select data-draft="bookingType">${Object.entries(BOOKING_TYPES).map(([k, l]) => opt(k, l, d.bookingType)).join('')}</select></label>`) +
      sec('Team') +
      group(
        `<label class="row"><span class="lbl">Setter</span><select data-draft="setterId">${repOpts(d.setterId, 'None')}</select></label>` +
        `<label class="row"><span class="lbl">Tech</span><select data-draft="closerId">${repOpts(d.closerId, 'Unassigned')}</select></label>`,
      ) +
      sec('Outcome') +
      group(
        `<label class="row"><span class="lbl">Outcome</span><select data-draft="outcome">${Object.entries(OUTCOMES).map(([k, [l]]) => opt(k, l, d.outcome)).join('')}</select></label>` +
        `<div class="row"><textarea rows="2" data-draft="notes" placeholder="Notes">${esc(d.notes)}</textarea></div>`,
      ) +
      (e.id ? `<div class="group mt"><button class="row danger" data-act="appt-del" data-id="${e.id}">Delete appointment</button></div>` : ''),
  };
};

/* --- pipeline --- */

function pipelineColumn(name, hex, list) {
  const total = list.reduce((s, c) => s + (c.dealValue || 0), 0);
  const cards = list.sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map((c) => {
    const addr = get('houses', c.houseId)?.address;
    const next = S.appointments.filter((a) => a.customerId === c.id && new Date(a.start) > new Date()).sort((a, b) => a.start.localeCompare(b.start))[0];
    return `<div class="card" data-act="push" data-v="customer" data-id="${c.id}"><div class="card-top"><b>${esc(fullName(c))}</b><span>${money(c.dealValue)}</span></div>` +
      (addr ? `<div class="s">${ic('pin')}${esc(addr)}</div>` : '') +
      (next ? `<div class="s">${ic('calendar')}${fmtDayTime(next.start)}</div>` : '') +
      `<button class="card-move" data-act="move-sheet" data-id="${c.id}" aria-label="Move to stage">${ic('dots')}</button></div>`;
  }).join('') || '<div class="col-empty">Empty</div>';
  return `<section class="col" style="background:${hex}12"><div class="col-head"><i style="background:${hex}"></i><b>${esc(name)}</b><span>${list.length}</span></div><div class="col-total">${money(total)}</div>${cards}</section>`;
}

V.pipelineRoot = () => {
  const cols = stages().map((s) => pipelineColumn(s.name, s.colorHex, S.customers.filter((c) => c.stageId === s.id)));
  const none = S.customers.filter((c) => !get('stages', c.stageId));
  if (none.length) cols.push(pipelineColumn('No stage', '#8B8D98', none));
  return { title: 'Pipeline', flush: true, body: `<div class="board">${cols.join('')}</div>` };
};

V.move = (e) => {
  const c = get('customers', e.id);
  if (!c) return V.gone();
  return {
    title: 'Move to stage',
    left: `<button class="pill-btn" data-act="sheet-close">Cancel</button>`,
    right: '',
    body: group(stages().map((s) => `<button class="row" data-act="move-to" data-id="${c.id}" data-stage="${s.id}"><i class="sdot" style="background:${s.colorHex}"></i><span class="grow">${esc(s.name)}</span>${c.stageId === s.id ? `<span class="link">${ic('check')}</span>` : ''}</button>`).join('')),
  };
};

/* --- team --- */

V.teamRoot = () => {
  const p = ui.period;
  const kind = Object.fromEntries(S.statuses.map((s) => [s.id, s.kind]));
  const rows = reps().map((r) => {
    const mine = oneADay(S.visits.filter((v) => v.repId === r.id && inPeriod(v.date, p)));
    return {
      r,
      doors: mine.length,
      leads: mine.filter((v) => kind[v.statusId] === 'lead').length,
      sales: mine.filter((v) => kind[v.statusId] === 'sale').length,
      appts: S.appointments.filter((a) => a.setterId === r.id && inPeriod(a.start, p)).length,
    };
  }).sort((a, b) => b.sales - a.sales || b.leads - a.leads || b.doors - a.doors);
  const max = Math.max(1, ...rows.map((x) => x.doors));
  const metric = (n, l) => `<span class="metric"><b>${n}</b><small>${l}</small></span>`;
  const medals = ['🥇', '🥈', '🥉'];
  return {
    title: 'Team',
    body:
      group(`<div class="seg-wrap"><div class="seg">${[['today', 'Today'], ['week', 'Week'], ['month', 'Month'], ['all', 'All']].map(([k, l]) => `<button class="${k === p ? 'on' : ''}" data-act="period" data-p="${k}">${l}</button>`).join('')}</div></div>`) +
      sec('Doors knocked') +
      group(`<div class="bars">${rows.map((x) => `<div class="bar-row"><div class="bar-name">${esc(x.r.name)}</div><div class="bar-line"><span class="bar" style="width:${(x.doors / max) * 88}%;background:${x.r.colorHex}"></span><span class="bar-n">${x.doors}</span></div></div>`).join('')}</div>`) +
      sec('Leaderboard') +
      group(rows.map((x, i) => `<div class="row"><span class="rank">${i < 3 ? medals[i] : i + 1}</span>${avatar(x.r)}<span class="grow"><span class="t">${esc(x.r.name)}</span>${x.r === me() ? '<span class="you">You</span>' : ''}</span>${metric(x.leads, 'leads')}${metric(x.appts, 'appts')}${metric(x.sales, 'sales')}</div>`).join('')) +
      sec('Team') +
      group(
        reps().map((r) => `<div class="row">${avatar(r)}<span class="grow"><span class="t">${esc(r.name)}</span></span>${r === me()
          ? `<span class="val">${teamMode() ? 'You' : 'This device'}</span>`
          : `${teamMode() ? '' : `<button class="mini-btn" data-act="set-me" data-id="${r.id}">I'm ${esc(r.name)}</button>`}<button class="icon-btn danger" data-act="rep-del" data-id="${r.id}" aria-label="Remove">${ic('trash')}</button>`}</div>`).join('') +
        `<button class="row link" data-act="rep-add">${ic('person')}Add teammate</button>`,
      ) +
      (teamMode() ? foot('Teammates appear here when they first sign in. Add people who don’t use the app (like techs) with Add teammate.') : '') +
      (teamMode() && Cloud.role === 'owner' ? teamAccessHTML() : '') +
      `<div class="group mt"><button class="row" data-act="push" data-v="settings">${ic('gear')}<span class="grow">Statuses, pipeline & data</span>${ic('chev', 'chev')}</button></div>`,
  };
};

/* --- settings --- */

// Who can sign in to this team. Only the owner sees this section (and only the owner can read the list).
function teamAccessHTML() {
  const owner = true;
  return sec('Team access') +
    group(
      Cloud.members.map((m) => `<div class="row"><span class="grow"><span class="t">${esc(m.email)}</span></span>${m.role === 'owner'
        ? '<span class="val">Owner</span>'
        : owner ? `<button class="icon-btn danger" data-act="member-del" data-email="${esc(m.email)}" aria-label="Remove access">${ic('trash')}</button>` : ''}</div>`).join('') +
      (owner ? `<div class="row"><input id="invite-email" type="email" inputmode="email" autocomplete="off" placeholder="teammate@email.com"><button class="mini-btn" data-act="member-add">Invite</button></div>` : ''),
    ) +
    foot(owner ? 'Invite a teammate’s email, then send them the app link. They sign in with Google or with that email and see every door the team has knocked.' : 'Only the owner can invite or remove people.');
}

// Settings → Sale alerts: a push notification on this phone whenever a teammate logs a sale.
function alertsHTML() {
  const st = Cloud.alertsState();
  const row = (sub, btn) => group(`<div class="row"><span class="grow"><span class="t">Alerts</span><span class="s">${sub}</span></span>${btn}</div>`);
  const body = {
    on: row('On for this phone', '<button class="mini-btn" data-act="alerts-test">Send test</button><button class="mini-btn" data-act="alerts-off">Turn off</button>'),
    off: row('Teammates’ sales and your follow-ups', '<button class="mini-btn" data-act="alerts-on">Turn on</button>'),
    blocked: row('Blocked. Turn on in iPhone Settings → Notifications → Knock', ''),
    homescreen: row('Open Knock from its Home Screen icon to turn these on', ''),
    unsupported: row('This browser can’t show notifications', ''),
  }[st];
  return sec('Notifications') + body + foot('“🎉 Jay made a sale!” when a teammate sells, and “🚪 Time to follow up” when one of your follow-ups is due. They show when Knock is closed or in the background; nothing pops up while you’re using the app.');
}

V.settings = () => ({
  title: 'Settings',
  body:
    sec('Appearance') +
    group(`<div class="seg-wrap"><div class="seg">${[['auto', 'Auto'], ['light', 'Light'], ['dark', 'Dark']].map(([k, l]) => `<button class="${(S.appearance || 'auto') === k ? 'on' : ''}" data-act="appearance" data-v="${k}">${l}</button>`).join('')}</div></div>`) +
    foot('Auto follows your phone’s Light/Dark setting.') +
    sec('Door statuses') +
    group(
      statuses().map((s) => `<button class="row" data-act="push" data-v="status" data-id="${s.id}">${dot(s, 26)}<span class="grow">${esc(s.name)}</span>${s.kind !== 'neutral' ? `<span class="val">${KINDS[s.kind]}</span>` : ''}${ic('chev', 'chev')}</button>`).join('') +
      `<button class="row link" data-act="status-add">${ic('plus')}Add status</button>`,
    ) +
    foot('Shown as quick buttons when you log a knock. Lead and sale statuses feed the leaderboard.') +
    sec('Pipeline stages') +
    group(
      stages().map((s) => `<button class="row" data-act="push" data-v="stage" data-id="${s.id}"><i class="sdot" style="background:${s.colorHex}"></i><span class="grow">${esc(s.name)}</span>${ic('chev', 'chev')}</button>`).join('') +
      `<button class="row link" data-act="stage-add">${ic('plus')}Add stage</button>`,
    ) +
    (teamMode() ? sec('Account') + group(`<div class="row"><span class="grow"><span class="t">${esc(Cloud.email)}</span><span class="s">${Cloud.role === 'owner' ? 'Team owner' : 'Team member'} · syncing</span></span><button class="mini-btn" data-act="sign-out">Sign out</button></div>` +
      (me() ? `<label class="row"><span class="lbl">Your name</span><input class="right" data-bind="reps.${me().id}.name" value="${esc(me().name)}" placeholder="First and last name" autocomplete="name"></label>` : '')) +
      foot('This is the name your team sees on the leaderboard and appointments. Your email is never shown to them.') + alertsHTML() +
      (Cloud.role === 'owner' ? sec('Server') + group(`<div class="row"><span class="grow"><span class="t">Knock server</span><span class="s">Payments, texts and the assistant run here</span></span><button class="mini-btn" data-act="server-test">Test</button></div>`) : '') : '') +
    sec('Data') +
    group(
      (teamMode() ? '' : `<button class="row link" data-act="demo">${ic('wand')}Load demo neighborhood</button>`) +
      `<button class="row link" data-act="export-json">${ic('download')}Export backup</button>` +
      `<label class="row link">${ic('upload')}Restore backup<input type="file" id="import-file" accept="application/json,.json" hidden></label>` +
      `<button class="row link" data-act="export-csv">${ic('download')}Export houses as CSV</button>` +
      (!teamMode() || Cloud.role === 'owner' ? `<button class="row danger" data-act="erase">${ic('trash')}${teamMode() ? 'Erase all team data' : 'Erase all data'}</button>` : ''),
    ) +
    foot(ui.demoMsg || (teamMode() ? 'Saved to your team’s cloud and on this phone. Works offline and syncs when you have signal.' : 'Everything is saved only on this device. Export a backup now and then so you never lose your knocks.')),
});

V.status = (e) => {
  const s = get('statuses', e.id);
  if (!s) return V.gone();
  const b = (f) => `statuses.${s.id}.${f}`;
  return {
    title: `<span data-title="${s.id}">${esc(s.name)}</span>`,
    body:
      group(`<div class="row">${dot(s, 40)}<input class="big" data-bind="${b('name')}" value="${esc(s.name)}" placeholder="Name"></div>`) +
      `<div class="group mt"><label class="row"><span class="lbl">Counts as</span><select data-bind="${b('kind')}">${Object.entries(KINDS).map(([k, l]) => opt(k, l, s.kind)).join('')}</select></label>` +
      `<label class="row"><span class="lbl">Position</span><input class="right" type="number" inputmode="numeric" data-type="pos" data-bind="${b('order')}" value="${s.order + 1}"></label>` +
      `<label class="row"><span class="lbl">Follow up after</span><select data-type="number" data-bind="${b('followUpHours')}">${FOLLOW_UP_CHOICES.map(([h, l]) => opt(String(h), l, String(followUpHours(s)))).join('')}</select></label></div>` +
      foot('Logging this status schedules a follow-up on the house and reminds the rep when it’s due.') +
      sec('Color') + group(swatches(s.colorHex, (c) => `data-act="set" data-bind="${b('colorHex')}" data-val="${c}"`)) +
      sec('Icon') + group(`<div class="igrid">${STATUS_ICONS.map((n) => `<button class="ib" style="background:${n === s.symbol ? s.colorHex : s.colorHex + '1f'};color:${n === s.symbol ? '#fff' : s.colorHex}" data-act="set" data-bind="${b('symbol')}" data-val="${n}" aria-label="${n}">${ic(n)}</button>`).join('')}</div>`) +
      `<div class="group mt"><button class="row danger" data-act="status-del" data-id="${s.id}">Delete status</button></div>`,
  };
};

V.stage = (e) => {
  const s = get('stages', e.id);
  if (!s) return V.gone();
  const b = (f) => `stages.${s.id}.${f}`;
  return {
    title: `<span data-title="${s.id}">${esc(s.name)}</span>`,
    body:
      group(
        `<div class="row"><input data-bind="${b('name')}" value="${esc(s.name)}" placeholder="Name"></div>` +
        `<label class="row"><span class="lbl">Position</span><input class="right" type="number" inputmode="numeric" data-type="pos" data-bind="${b('order')}" value="${s.order + 1}"></label>`,
      ) +
      sec('Color') + group(swatches(s.colorHex, (c) => `data-act="set" data-bind="${b('colorHex')}" data-val="${c}"`)) +
      `<div class="group mt"><button class="row danger" data-act="stage-del" data-id="${s.id}">Delete stage</button></div>`,
  };
};

/* ---------------------------------------------------------------- rendering */

const TABS = [['map', 'Map', 'map'], ['customers', 'Customers', 'people'], ['planner', 'Planner', 'calendar'], ['pipeline', 'Pipeline', 'columns'], ['team', 'Team', 'trophy']];

function render() {
  document.body.dataset.tab = ui.tab;
  const due = followUpsDue();
  $('#tabbar').innerHTML = TABS.map(([k, l, i]) => `<button class="tab${ui.tab === k ? ' on' : ''}" data-act="tab" data-tab="${k}">${ic(i)}<span>${l}</span>` +
    `${k === 'planner' && due ? `<b class="badge" aria-label="${due} follow-ups due">${due}</b>` : ''}</button>`).join('');
  if (ui.tab === 'map') { renderMapUI(); drawMap(); } else renderPage();
  renderSheets();
}

function renderPage() {
  const stack = ui.stacks[ui.tab];
  const e = stack.at(-1) || { v: `${ui.tab}Root` };
  const v = (V[e.v] || V.gone)(e);
  const key = `${ui.tab}:${e.v}:${e.id || ''}`;
  const page = $('#page');
  const top = key === ui.pageKey ? page.scrollTop : 0;
  page.innerHTML =
    `<header class="nav"><div class="nav-row">${stack.length ? `<button class="nav-btn" data-act="pop" aria-label="Back">${ic('left')}</button>` : ''}<span class="grow"></span>${v.right || ''}</div><h1>${v.title}</h1></header>` +
    `<div class="${v.flush ? 'flush' : 'content'}">${v.body}</div>`;
  page.scrollTop = top;
  ui.pageKey = key;
}

function renderSheets() {
  const root = $('#sheets');
  const prev = [...root.querySelectorAll('.sheet-body')].map((b) => b.scrollTop);
  root.innerHTML = ui.sheets.map((s, i) => {
    const e = s.stack.at(-1);
    const v = (V[e.v] || V.gone)(e);
    const left = v.left ?? (s.stack.length > 1 ? `<button class="nav-btn" data-act="pop" aria-label="Back">${ic('left')}</button>` : '');
    const right = v.right ?? `<button class="pill-btn strong" data-act="sheet-close">Done</button>`;
    const anim = s.shown ? '' : ' anim';
    s.shown = true;
    return `<div class="sheet-backdrop" data-act="sheet-dismiss" style="z-index:${2000 + i * 2}"></div>` +
      `<div class="sheet${anim}" data-sheet="${i}" style="z-index:${2001 + i * 2}"><div class="grabber"></div>` +
      `<div class="sheet-head">${left}<div class="sheet-title">${v.title}</div>${right}</div><div class="sheet-body">${v.body}</div></div>`;
  }).join('');
  root.querySelectorAll('.sheet-body').forEach((b, i) => {
    const s = ui.sheets[i], key = s.stack.at(-1).v + (s.stack.at(-1).id || '');
    b.scrollTop = key === s.lastKey ? (prev[i] || 0) : 0;
    s.lastKey = key;
  });
}

function openSheet(sheet) { ui.sheets.push(sheet); render(); }
function closeSheet() { const s = ui.sheets.pop(); render(); s?.onClose?.(); }
function topEntry(el) {
  const i = el?.closest('.sheet')?.dataset.sheet;
  return i != null ? ui.sheets[+i]?.stack.at(-1) : undefined;
}
function push(v, id, fromSheet) {
  if (fromSheet && ui.sheets.length) ui.sheets.at(-1).stack.push({ v, id });
  else if (ui.stacks[ui.tab]) ui.stacks[ui.tab].push({ v, id });
  render();
}
function pop(fromSheet) {
  if (fromSheet && ui.sheets.length) {
    const s = ui.sheets.at(-1);
    if (s.stack.length > 1) s.stack.pop(); else ui.sheets.pop();
  } else ui.stacks[ui.tab]?.pop();
  render();
}

function saveAppt(e) {
  const d = e.draft;
  const clean = { ...d, customerId: d.customerId || null, setterId: d.setterId || null, closerId: d.closerId || null };
  let a;
  const old = e.id && get('appointments', e.id);
  if (old) a = Object.assign(old, clean); else S.appointments.push(a = { ...clean, id: e.id || uid() });
  // A recurring job marked done books its next visit, once.
  const months = BOOKING_MONTHS[a.bookingType];
  if (months && (a.outcome === 'completed' || a.outcome === 'sold') && !get('appointments', a.nextId)) {
    const next = {
      id: uid(), customerId: a.customerId, start: addMonths(a.start, months), durationMinutes: a.durationMinutes,
      bookingType: a.bookingType, setterId: a.setterId, closerId: a.closerId, outcome: 'scheduled', notes: '',
    };
    S.appointments.push(next);
    a.nextId = next.id;
    toast(`Next visit booked for ${fmtDay(next.start)} (${BOOKING_TYPES[a.bookingType]})`);
  }
  save();
}

function toast(msg, action) {
  const t = document.createElement('div');
  t.className = 'toast';
  t.textContent = msg;
  if (action) {
    const b = document.createElement('button');
    b.textContent = action.label;
    b.onclick = () => { t.remove(); action.run(); };
    t.append(b);
  }
  document.body.appendChild(t);
  setTimeout(() => t.remove(), action ? 5000 : 2600);
}

/* --- appointments minimized into a customer ---
   An appointment opened from a customer can be swiped down: it leaves the screen but keeps everything
   typed, and the customer shows a bar to reopen it. Leaving that customer asks to save it first. */

// The view a tap came from: the top of its sheet, or the page.
const viewOf = (el) => (el?.closest('.sheet') ? topEntry(el) : ui.stacks[ui.tab]?.at(-1));

function minimizeAppt() {
  const s = ui.sheets.at(-1);
  if (!s?.fromCustomer) return;
  ui.sheets.pop();
  s.shown = false; // slide up again when reopened
  ui.minimized = { sheet: s, customerId: s.fromCustomer };
  render();
}
function restoreAppt() {
  const m = ui.minimized;
  if (!m) return;
  ui.minimized = null;
  openSheet(m.sheet);
}

// Would this tap leave the customer that holds the minimized appointment?
function leavesDraft(el) {
  const id = ui.minimized?.customerId, act = el.dataset.act;
  const isIt = (e) => e?.v === 'customer' && e.id === id;
  if (act === 'pop') return isIt(viewOf(el));
  if (act === 'sheet-close' || act === 'sheet-dismiss') return !!ui.sheets.at(-1)?.stack.some(isIt);
  if (act === 'tab') return isIt(ui.sheets.at(-1)?.stack.at(-1) || ui.stacks[ui.tab]?.at(-1));
  return false;
}

function askSaveDraft(then) {
  const m = ui.minimized, d = m.sheet.stack[0].draft, c = get('customers', d.customerId);
  const box = document.createElement('div');
  box.className = 'alert-wrap';
  box.innerHTML = `<div class="alert"><div class="alert-text"><b>Save this appointment?</b>` +
    `<span>${esc(fmtDayTime(d.start))}${c ? ` with ${esc(fullName(c))}` : ''} isn’t saved yet.</span></div>` +
    `<button data-a="save" class="strong">Save</button><button data-a="discard" class="danger">Don’t save</button><button data-a="keep">Keep editing</button></div>`;
  box.addEventListener('click', (e) => {
    const a = e.target.closest('button')?.dataset.a;
    if (!a) return;
    box.remove();
    if (a === 'keep') { restoreAppt(); return; }
    ui.minimized = null;
    if (a === 'save') { saveAppt(m.sheet.stack[0]); toast('Appointment saved'); }
    then();
  });
  document.body.appendChild(box);
}

/* ---------------------------------------------------------------- map
   MapLibre + OpenFreeMap vector tiles, styled in mapstyle.js. Houses, territories and the
   drawing draft are GeoJSON sources layered on top of the base map. */

let map, userMarker, userLatLng = null, centeredOnUser = false;
const PIN_ZOOM = 15; // below this, pins become plain dots
// Overture Maps buildings + house numbers for the local area (see data/README.md), read by range requests.
const REGION_URL = new URL('data/region.pmtiles?v=3', location.href).href;
if (window.pmtiles) maplibregl.addProtocol('pmtiles', new pmtiles.Protocol().tile);
const isSatellite = () => S.mapType === 'satellite';
// County aerial photos in satellite view: 'sharp' (default), 'new' or 'off'. Older saves stored true/false.
const countyPhotos = () => (S.countyPhotos === false || S.countyPhotos === 'off' ? 'off' : S.countyPhotos === 'new' ? 'new' : 'sharp');
const COUNTY_LABELS = { sharp: ['Sharpest', 'SB County 2024 · Riverside 2020'], new: ['Newest', 'SB County 2026 (softer) · Riverside 2020'], off: ['Off', 'Esri imagery only'] };
const mapStyle = (dark) => knockMapStyle(dark, window.pmtiles ? REGION_URL : null, isSatellite(), countyPhotos());
const mapStyleKey = () => `${isDark()}|${isSatellite()}|${countyPhotos()}`;
const pinImages = new Set(); // image ids already added to the current style
const FIT_PADDING = { top: 120, bottom: 200, left: 40, right: 40 };

function initMap() {
  const c = S.mapCenter || DEFAULT_CENTER;
  map = new maplibregl.Map({
    container: 'map',
    style: mapStyle(isDark()),
    center: [c[1], c[0]],
    zoom: S.mapZoom && S.mapZoom <= 21 ? S.mapZoom : 16,
    maxZoom: 21,
    attributionControl: false,
    maxPitch: 60,
  });
  map.addControl(new maplibregl.AttributionControl({ compact: true }), 'bottom-left');
  map.touchZoomRotate.enableRotation();

  map.on('style.load', () => { pinImages.clear(); addOverlays(); drawMap(); updateCompass(); });
  // Start the credits collapsed to the small (i) button.
  map.once('load', () => $('.maplibregl-ctrl-attrib')?.classList.remove('maplibregl-compact-show'));
  map.on('styleimagemissing', (e) => {
    // Pins are drawn asynchronously; give MapLibre a blank stand-in until the real one is ready.
    if (!map.hasImage(e.id)) map.addImage(e.id, { width: 1, height: 1, data: new Uint8Array(4) });
  });
  map.on('click', onMapClick);
  map.on('moveend', () => {
    const m = map.getCenter();
    S.mapCenter = [m.lat, m.lng];
    S.mapZoom = map.getZoom();
    save();
  });
  map.on('rotate', updateCompass);
  map.on('pitch', updateCompass);

  if (!S.mapCenter && S.houses.length) map.once('load', fitHouses);

  if ('geolocation' in navigator) {
    navigator.geolocation.watchPosition((pos) => {
      userLatLng = [pos.coords.latitude, pos.coords.longitude];
      if (!userMarker) {
        const el = document.createElement('div');
        el.className = 'user-dot';
        userMarker = new maplibregl.Marker({ element: el }).setLngLat([userLatLng[1], userLatLng[0]]).addTo(map);
      } else userMarker.setLngLat([userLatLng[1], userLatLng[0]]);
      if (!centeredOnUser && !S.mapCenter) { map.jumpTo({ center: [userLatLng[1], userLatLng[0]], zoom: 16 }); centeredOnUser = true; }
    }, () => {}, { enableHighAccuracy: true, maximumAge: 10000 });
  }
}

function addOverlays() {
  const empty = { type: 'FeatureCollection', features: [] };
  for (const id of ['terr', 'draft', 'houses']) if (!map.getSource(id)) map.addSource(id, { type: 'geojson', data: empty });
  const below = map.getLayer('label-water') ? 'label-water' : undefined;
  map.addLayer({ id: 'terr-fill', type: 'fill', source: 'terr', paint: { 'fill-color': ['get', 'color'], 'fill-opacity': 0.12 } }, below);
  map.addLayer({ id: 'terr-line', type: 'line', source: 'terr', paint: { 'line-color': ['get', 'color'], 'line-width': 2 } }, below);
  map.addLayer({
    id: 'draft-line', type: 'line', source: 'draft', filter: ['==', ['geometry-type'], 'LineString'],
    paint: { 'line-color': '#0090FF', 'line-width': 2, 'line-dasharray': [3, 2] },
  });
  map.addLayer({
    id: 'draft-pts', type: 'circle', source: 'draft', filter: ['==', ['geometry-type'], 'Point'],
    paint: { 'circle-radius': 5, 'circle-color': '#0090FF', 'circle-stroke-color': '#fff', 'circle-stroke-width': 2 },
  });
  map.addLayer({
    id: 'houses-dot', type: 'circle', source: 'houses', maxzoom: PIN_ZOOM,
    paint: {
      'circle-radius': ['interpolate', ['linear'], ['zoom'], 11, 3, PIN_ZOOM, 6.5],
      'circle-color': ['get', 'color'], 'circle-stroke-color': ['get', 'stroke'], 'circle-stroke-width': 1.5,
    },
  });
  map.addLayer({
    id: 'houses-pin', type: 'symbol', source: 'houses', minzoom: PIN_ZOOM,
    layout: {
      'icon-image': ['get', 'icon'], 'icon-size': ['interpolate', ['linear'], ['zoom'], PIN_ZOOM, 0.75, 17, 0.9],
      'icon-allow-overlap': true, 'icon-ignore-placement': true,
    },
  });
}

/** A pin image: colored disc, white ring, white status icon (or a white disc with a gray house). */
function pinSVG(status) {
  const fill = status ? status.colorHex : '#FFFFFF', ring = status ? '#FFFFFF' : '#8B8D98', fg = status ? '#FFFFFF' : '#8B8D98';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="72" height="72" viewBox="0 0 36 36">` +
    `<defs><filter id="s" x="-30%" y="-30%" width="160%" height="160%"><feDropShadow dx="0" dy="1" stdDeviation="1.1" flood-opacity=".32"/></filter></defs>` +
    `<circle cx="18" cy="18" r="13.5" fill="${fill}" stroke="${ring}" stroke-width="2.4" filter="url(#s)"/>` +
    `<g transform="translate(11 11) scale(0.5833)" fill="none" stroke="${fg}" color="${fg}" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round">${ICON[status ? status.symbol : 'house'] || ICON.question}</g></svg>`;
}
const pinId = (s) => (s ? `pin:${s.colorHex}:${s.symbol}` : 'pin:none');

function ensurePin(status) {
  const id = pinId(status);
  if (pinImages.has(id)) return;
  pinImages.add(id);
  const img = new Image(72, 72);
  img.onload = () => {
    if (!map.style) return;
    if (map.hasImage(id)) map.removeImage(id);
    map.addImage(id, img, { pixelRatio: 2 });
  };
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(pinSVG(status))}`;
}

function visibleHouses() {
  return S.houses.filter((h) => (h.statusId && get('statuses', h.statusId) ? !ui.hidden.has(h.statusId) : !ui.hideUnknocked));
}

function drawMap() {
  if (!map?.getSource('houses')) return;
  const sById = Object.fromEntries(S.statuses.map((s) => [s.id, s]));
  ensurePin(null);
  S.statuses.forEach(ensurePin);
  map.getSource('houses').setData({
    type: 'FeatureCollection',
    features: visibleHouses().map((h) => {
      const s = sById[h.statusId];
      return {
        type: 'Feature', geometry: { type: 'Point', coordinates: [h.longitude, h.latitude] },
        properties: { id: h.id, icon: pinId(s), color: s ? s.colorHex : '#FFFFFF', stroke: s ? '#FFFFFF' : '#8B8D98' },
      };
    }),
  });
  map.getSource('terr').setData({
    type: 'FeatureCollection',
    features: S.territories.filter((t) => t.points.length >= 3).map((t) => {
      const ring = t.points.map((p) => [p.lon, p.lat]);
      return { type: 'Feature', geometry: { type: 'Polygon', coordinates: [[...ring, ring[0]]] }, properties: { color: t.colorHex } };
    }),
  });
  const d = ui.draft.map((p) => [p.lng, p.lat]);
  map.getSource('draft').setData({
    type: 'FeatureCollection',
    features: [
      ...(d.length > 1 ? [{ type: 'Feature', geometry: { type: 'LineString', coordinates: d.length > 2 ? [...d, d[0]] : d }, properties: {} }] : []),
      ...d.map((c) => ({ type: 'Feature', geometry: { type: 'Point', coordinates: c }, properties: {} })),
    ],
  });
}

function onMapClick(e) {
  if (ui.mapMode === 'drawing') { ui.draft.push(e.lngLat); drawMap(); renderMapUI(); return; }
  // Generous hit box so pins are easy to tap with a finger.
  const p = e.point, r = 14;
  const layers = ['houses-pin', 'houses-dot'].filter((id) => map.getLayer(id));
  const hit = layers.length ? map.queryRenderedFeatures([[p.x - r, p.y - r], [p.x + r, p.y + r]], { layers }) : [];
  if (hit.length) {
    // Several pins can fall inside the hit box on a dense street: open the one closest to the finger.
    const nearest = hit.reduce((best, f) => {
      const h = get('houses', f.properties.id);
      if (!h) return best;
      const q = map.project([h.longitude, h.latitude]);
      const d = (q.x - p.x) ** 2 + (q.y - p.y) ** 2;
      return !best || d < best.d ? { id: h.id, d } : best;
    }, null);
    if (nearest) return openHouse(nearest.id, false);
  }
  addHouse(e.lngLat, e.point);
}

// ---- address of the house under the finger, taken from the map's own data
function pointInRing(x, y, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
function inPolygon(lng, lat, geom) {
  const polys = geom.type === 'Polygon' ? [geom.coordinates] : geom.type === 'MultiPolygon' ? geom.coordinates : [];
  return polys.some((rings) => pointInRing(lng, lat, rings[0]) && !rings.slice(1).some((hole) => pointInRing(lng, lat, hole)));
}

// The building outline the user tapped, if any.
function tappedBuilding(point) {
  const layers = ['region-building', 'building', 'region-building-3d', 'building-3d'].filter((id) => map.getLayer(id));
  const f = map.queryRenderedFeatures(point, { layers })[0];
  return f && /Polygon/.test(f.geometry.type) ? f.geometry : null;
}

// Picks the address point for a tap: one inside the tapped building first, otherwise the nearest within a short reach.
function pickAddressPoint(features, point, building, reachPx) {
  let best = null;
  for (const f of features) {
    if (f.geometry.type !== 'Point') continue;
    const [lng, lat] = f.geometry.coordinates;
    const q = map.project([lng, lat]);
    const d = Math.hypot(q.x - point.x, q.y - point.y);
    const inside = building ? inPolygon(lng, lat, building) : false;
    // Points inside the tapped building always beat points outside it.
    const score = (inside ? 0 : 1e6) + d;
    if ((inside || d <= reachPx) && (!best || score < best.score)) best = { f, score, lng, lat };
  }
  return best;
}

function mapAddressAt(point) {
  const building = tappedBuilding(point);
  if (map.getSource('region')) {
    const pts = map.querySourceFeatures('region', { sourceLayer: 'addresses' });
    const hit = pickAddressPoint(pts, point, building, 28);
    if (hit) {
      const { number, street, unit } = hit.f.properties;
      if (street) {
        // Some county data is ALL CAPS ("VALENCIA RD"); show it as "Valencia Rd". Unit "UNIT 9301" → "#9301".
        const nice = street === street.toUpperCase() ? street.toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase()) : street;
        const apt = unit ? ` #${String(unit).replace(/^(unit|apt|ste|#)\s*/i, '')}` : '';
        return { address: `${number} ${nice}${apt}`, lng: hit.lng, lat: hit.lat, complete: true };
      }
      return { number: String(number), lng: hit.lng, lat: hit.lat, complete: false };
    }
  }
  // OpenStreetMap house numbers carry no street name; keep the number so the lookup below can't swap in a neighbor's.
  if (map.getSource('omt')) {
    const pts = map.querySourceFeatures('omt', { sourceLayer: 'housenumber' });
    const hit = pickAddressPoint(pts, point, building, 22);
    if (hit) return { number: String(hit.f.properties.housenumber), lng: hit.lng, lat: hit.lat, complete: false };
  }
  return null;
}

function updateCompass() {
  const tilted = map.getPitch() > 8;
  for (const flat of ['building', 'region-building']) {
    const raised = `${flat}-3d`;
    if (map.getLayer(raised) && (map.getLayoutProperty(raised, 'visibility') === 'visible') !== tilted) {
      map.setLayoutProperty(raised, 'visibility', tilted ? 'visible' : 'none');
      map.setLayoutProperty(flat, 'visibility', tilted ? 'none' : 'visible');
    }
  }
  const el = $('#compass');
  if (!el) return;
  const b = map.getBearing();
  el.classList.toggle('show', Math.abs(b) > 0.5 || map.getPitch() > 1);
  el.querySelector('.needle').style.transform = `rotate(${-b}deg)`;
}

function boundsOf(points) {
  const b = new maplibregl.LngLatBounds();
  points.forEach(([lat, lon]) => b.extend([lon, lat]));
  return b;
}

function fitHouses() {
  if (!S.houses.length) return;
  map.fitBounds(boundsOf(S.houses.map((h) => [h.latitude, h.longitude])), { padding: FIT_PADDING, maxZoom: 17.5, duration: 700 });
}

function renderMapUI() {
  const prevScroll = $('#map-ui .chips')?.scrollLeft || 0;
  const chips =
    `<button class="fchip${ui.hideUnknocked ? ' off' : ''}" style="background:#8B8D98" data-act="chip" data-id="unknocked">${ic('house')}Unknocked</button>` +
    statuses().map((s) => `<button class="fchip${ui.hidden.has(s.id) ? ' off' : ''}" style="background:${tone(s.colorHex)}" data-act="chip" data-id="${s.id}">${ic(s.symbol)}${esc(s.name)}</button>`).join('');
  let bottom;
  if (ui.mapMode === 'drawing') {
    bottom = `<div class="bar-card"><span class="grow"><b>Drawing territory</b><small>Tap the map to add corners (${ui.draft.length})</small></span>` +
      `<button class="icon-btn link" data-act="draw-undo" aria-label="Undo"${ui.draft.length ? '' : ' disabled'}>${ic('back')}</button>` +
      `<button class="pill-btn" data-act="draw-cancel">Cancel</button><button class="pill-btn primary" data-act="draw-save"${ui.draft.length < 3 ? ' disabled' : ''}>Save</button></div>`;
  } else {
    const mine = oneADay(S.visits.filter((v) => v.repId === me()?.id && inPeriod(v.date, 'today')));
    const leads = mine.filter((v) => isLeadish(get('statuses', v.statusId))).length;
    bottom = `<button class="round-btn ask-btn" data-act="ask" aria-label="Ask Knock">${ic('wand')}</button>` +
      `<div class="bar-card"><span class="stat"><b>${mine.length}</b><small>doors today</small></span><i class="vdiv"></i>` +
      `<span class="stat"><b>${leads}</b><small>leads</small></span><i class="vdiv"></i><span class="stat"><b>${S.houses.length}</b><small>on map</small></span>` +
      `<span class="grow hint">Tap map to add a house</span></div>`;
  }
  $('#map-ui').innerHTML =
    `<div class="map-top"><div class="chips">${chips}</div><button class="round-btn" data-act="map-menu" aria-label="Map menu">${ic('dots')}</button></div>` +
    `<button class="round-btn locate" data-act="locate" aria-label="My location">${ic('locate')}</button>` +
    `<button class="round-btn sat${isSatellite() ? ' on' : ''}" data-act="map-type" aria-label="${isSatellite() ? 'Standard map' : 'Satellite view'}">${ic(isSatellite() ? 'map' : 'globe')}</button>` +
    `<button class="round-btn compass" id="compass" data-act="north" aria-label="Face north"><span class="needle"><i></i><b>N</b></span></button>` +
    `<div class="map-bottom">${bottom}</div>`;
  const ch = $('#map-ui .chips');
  if (ch) ch.scrollLeft = prevScroll;
  if (map) updateCompass();
}

let geoQueue = Promise.resolve();
// knownNumber: house number already read off the map. Nominatim only supplies the street then,
// because its nearest match is often the house next door.
function reverseGeocode(lat, lon, knownNumber) {
  // Nominatim allows about one request per second.
  const job = geoQueue.then(async () => {
    try {
      const r = await fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lon}&zoom=18&addressdetails=1`);
      const j = await r.json();
      const a = j.address || {};
      if (knownNumber) return a.road ? `${knownNumber} ${a.road}` : knownNumber;
      return [a.house_number, a.road].filter(Boolean).join(' ') || (j.display_name || '').split(',')[0] || null;
    } catch { return knownNumber || null; }
  });
  geoQueue = job.then(() => new Promise((res) => setTimeout(res, 1100)));
  return job;
}

function addHouse(latlng, point) {
  const found = point ? mapAddressAt(point) : null;
  // Put the pin on the house's own address point so it sits on the right roof.
  const lat = found ? found.lat : latlng.lat, lng = found ? found.lng : latlng.lng;
  // Tapping the roof of a house that's already saved opens that house instead of adding it twice.
  if (found) {
    const same = S.houses.find((o) => (found.complete && o.address === found.address) ||
      (Math.abs(o.latitude - lat) < 0.00003 && Math.abs(o.longitude - lng) < 0.00003));
    if (same) return openHouse(same.id, false);
  }
  const h = { id: uid(), latitude: lat, longitude: lng, address: found?.complete ? found.address : '', notes: '', statusId: null, createdAt: nowISO() };
  S.houses.push(h);
  save();
  openHouse(h.id, true);
  if (found?.complete) return;
  reverseGeocode(h.latitude, h.longitude, found?.number).then((addr) => {
    const cur = get('houses', h.id);
    if (!addr || !cur || cur.address) return;
    cur.address = addr;
    save();
    const input = document.querySelector(`[data-bind="houses.${h.id}.address"]`);
    if (input && document.activeElement !== input) input.value = addr;
    document.querySelectorAll(`[data-title="${h.id}"]`).forEach((el) => { el.textContent = addr; });
  });
}

// Switches to the map, centers on the house and opens it.
function showHouse(id) {
  const h = get('houses', id);
  if (!h) return;
  ui.tab = 'map';
  ui.sheets = [];
  render();
  setTimeout(() => {
    if (!map) return;
    map.resize();
    map.jumpTo({ center: [h.longitude, h.latitude], zoom: Math.max(map.getZoom(), 17.5) });
  }, 0);
  openHouse(h.id, false);
}

function openHouse(id, isNew) {
  openSheet({
    stack: [{ v: 'house', id }],
    // A house added by tapping the map is thrown away if the sheet closes without anything logged.
    onClose: () => {
      const h = get('houses', id);
      if (isNew && h && !h.statusId && !visitsOf(h).length && !h.notes && !customerOf(h)) {
        deleteHouse(id);
        drawMap();
        renderMapUI();
      } else if (ui.tab === 'map') drawMap();
    },
  });
}

/* ---------------------------------------------------------------- files */

async function shareOrDownload(name, text, type) {
  const file = new File([text], name, { type });
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], title: name }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}

function housesCSV() {
  const q = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const rows = [['Address', 'Latitude', 'Longitude', 'Status', 'Last knock', 'Last rep', 'Knocks', 'Customer', 'Phone', 'Email', 'Stage', 'Deal value', 'House notes']];
  for (const h of S.houses) {
    const vs = visitsOf(h), c = customerOf(h);
    rows.push([
      h.address, h.latitude.toFixed(6), h.longitude.toFixed(6), get('statuses', h.statusId)?.name || '',
      vs[0] ? new Date(vs[0].date).toLocaleString() : '', get('reps', vs[0]?.repId)?.name || '', vs.length,
      c ? fullName(c) : '', c?.phone || '', c?.email || '', get('stages', c?.stageId)?.name || '', c?.dealValue || '', h.notes,
    ]);
  }
  return rows.map((r) => r.map(q).join(',')).join('\n');
}

function importBackup(file) {
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const j = JSON.parse(reader.result);
      const data = j.data || j;
      const need = ['reps', 'statuses', 'stages', 'houses', 'visits', 'customers', 'appointments', 'territories'];
      if (!need.every((k) => Array.isArray(data[k]))) throw new Error('bad file');
      if (!confirm('Replace everything in Knock with this backup?')) return;
      S = addMissing(data);
      save();
      ui.stacks = { customers: [], planner: [], pipeline: [], team: [] };
      ui.sheets = [];
      render();
      toast('Backup restored');
    } catch { alert('That file is not a Knock backup.'); }
  };
  reader.readAsText(file);
}

/* ---------------------------------------------------------------- actions */

const A = {
  tab({ tab }) {
    if (ui.tab === tab && ui.stacks[tab]) ui.stacks[tab] = [];
    ui.tab = tab;
    render();
    if (tab === 'map') setTimeout(() => {
      map.resize();
      if (ui.fitOnShow) { fitHouses(); ui.fitOnShow = false; }
    }, 0);
  },
  push({ v, id }, el) { push(v, id, !!el.closest('.sheet')); },
  pop(_, el) { pop(!!el.closest('.sheet')); },
  'sheet-close': () => closeSheet(),
  // Tapping outside an appointment opened from a customer minimizes it rather than losing what was typed.
  'sheet-dismiss': () => { if (ui.sheets.at(-1)?.fromCustomer) minimizeAppt(); else closeSheet(); },

  knock({ house, status }) {
    const h = get('houses', house), s = get('statuses', status);
    if (!h || !s) return;
    const repId = me()?.id || null, today = dayKey(new Date());
    // Tapping another status for a house you already knocked today replaces that knock, so the door
    // counts once. It gets a new id (a fresh record), so a change to Sold still sends the sale alert.
    const earlier = S.visits.filter((v) => v.houseId === h.id && v.repId === repId && dayKey(v.date) === today);
    const note = $('#visit-note')?.value.trim() || earlier.map((v) => v.note).filter(Boolean).at(-1) || '';
    if (earlier.length) S.visits = S.visits.filter((v) => !earlier.includes(v));
    S.visits.push({ id: uid(), date: nowISO(), note, houseId: h.id, repId, statusId: s.id });
    h.statusId = s.id;
    // A status with a follow-up rule schedules a new one; other neutral statuses (like Not Home) keep the
    // one already there; leads without a rule, sales and no's clear it.
    const hours = followUpHours(s);
    if (hours) h.followUp = { dueAt: new Date(Date.now() + hours * 3600e3).toISOString(), repId, statusId: s.id, note, createdAt: nowISO() };
    else if (s.kind !== 'neutral') h.followUp = null;
    save();
    navigator.vibrate?.(12);
    if (isLeadish(s) && !customerOf(h)) { const c = createCustomer(h); push('customer', c.id, true); } else render();
    drawMap();
  },
  'fu-add'({ id }) {
    const h = get('houses', id);
    if (!h) return;
    h.followUp = { dueAt: new Date(Date.now() + 24 * 3600e3).toISOString(), repId: me()?.id || null, statusId: h.statusId || null, note: '', createdAt: nowISO() };
    save();
    render();
  },
  'fu-done'({ id }) {
    const h = get('houses', id);
    if (!h) return;
    h.followUp = null;
    save();
    render();
    toast('Follow-up done');
  },
  'fu-show'({ id }) { showHouse(id); },

  ask(_, el) {
    if (el.closest('.sheet')) { ui.sheets.at(-1).stack.push({ v: 'ask' }); render(); }
    else openSheet({ stack: [{ v: 'ask' }] });
    setTimeout(() => { scrollAskToEnd(); $('#ask-input')?.focus(); }, 50);
  },
  async 'ask-send'({ q }) {
    const input = $('#ask-input'), text = (q || input?.value || '').trim();
    if (!text || ui.ask.busy) return;
    const history = ui.ask.msgs.slice(-10).map(({ role, text: t }) => ({ role, text: t }));
    ui.ask.msgs.push({ role: 'user', text });
    const local = () => ui.ask.msgs.push({ role: 'assistant', text: offlineAnswer(text), offline: true });
    if (!teamMode() || !navigator.onLine) { local(); render(); scrollAskToEnd(); return; }
    ui.ask.busy = true; render(); scrollAskToEnd();
    try {
      const r = await Cloud.call('askKnock', { message: text, history, clock: askClock() });
      ui.ask.msgs.push({ role: 'assistant', text: r.text, proposals: r.proposals || [] });
    } catch (e) {
      const code = String(e.code || '').replace('functions/', '');
      // Server not reachable or not set up yet: answer what we can here.
      if (['not-found', 'internal', 'unavailable', 'deadline-exceeded'].includes(code) || e.message === 'offline') local();
      else ui.ask.msgs.push({ role: 'assistant', text: e.message || 'Something went wrong. Try again.' });
    }
    ui.ask.busy = false;
    render();
    scrollAskToEnd();
  },
  'ask-confirm'({ i, j }) {
    const p = ui.ask.msgs[+i]?.proposals?.[+j], h = p && get('houses', p.houseId);
    if (!h || p.done) { if (!h) toast('That house isn’t on this phone yet'); return; }
    h.followUp = { dueAt: p.dueAt, repId: me()?.id || null, statusId: h.statusId || null, note: p.note || '', createdAt: nowISO() };
    p.done = true;
    save();
    render();
    toast(`Follow-up set for ${fmtDay(p.dueAt)} ${fmtTime(p.dueAt)}`);
  },
  'cust-create'({ house }) { const c = createCustomer(get('houses', house)); push('customer', c.id, true); },
  'cust-new'() { const c = createCustomer(null); push('customer', c.id, false); },
  'cust-del'({ id }, el) {
    if (!confirm('Delete this customer and their appointments?')) return;
    if (ui.minimized?.customerId === id) ui.minimized = null;
    deleteCustomer(id);
    pop(!!el.closest('.sheet'));
  },
  'cust-quick-del'({ id }) {
    const c = get('customers', id);
    if (!c) return;
    const appts = S.appointments.filter((a) => a.customerId === id);
    if (ui.minimized?.customerId === id) ui.minimized = null;
    openSwipe = null;
    deleteCustomer(id);
    render();
    toast(`${fullName(c)} deleted`, { label: 'Undo', run() { S.customers.push(c); S.appointments.push(...appts); save(); render(); } });
  },
  'house-del'({ id }) {
    if (!confirm('Delete this house and its history?')) return;
    deleteHouse(id);
    closeSheet();
  },

  'appt-new'({ customer }, el) {
    const from = viewOf(el), fromCustomer = from?.v === 'customer' ? from.id : null;
    if (fromCustomer && ui.minimized?.customerId === fromCustomer) { restoreAppt(); return; }
    const base = ui.tab === 'planner' ? keyToDate(ui.day) : new Date();
    const start = new Date(base);
    if (dayKey(base) === dayKey(new Date())) { start.setTime(Date.now()); start.setMinutes(0, 0, 0); start.setHours(start.getHours() + 1); } else start.setHours(10, 0, 0, 0);
    const draft = { customerId: customer || '', start: start.toISOString(), durationMinutes: 60, bookingType: 'oneTime', setterId: me()?.id || '', closerId: '', outcome: 'scheduled', notes: '' };
    openSheet({ stack: [{ v: 'appt', draft }], fromCustomer });
  },
  'appt-edit'({ id }, el) {
    const a = get('appointments', id);
    if (!a) return;
    const from = viewOf(el), fromCustomer = from?.v === 'customer' ? from.id : null;
    const open = () => openSheet({ stack: [{ v: 'appt', id, draft: { bookingType: 'oneTime', ...a, customerId: a.customerId || '', setterId: a.setterId || '', closerId: a.closerId || '' } }], fromCustomer });
    if (ui.minimized) askSaveDraft(open); else open();
  },
  'appt-restore'() { restoreAppt(); },

  'inv-new'({ customer }) {
    const due = new Date(); due.setDate(due.getDate() + 14);
    openSheet({ stack: [{ v: 'invoice', draft: invoiceDraft({ customerId: customer, number: nextInvoiceNumber(), repId: me()?.id || null, dueDate: dayKey(due) }) }] });
  },
  'inv-open'({ id }) {
    const inv = get('invoices', id);
    if (inv) openSheet({ stack: [{ v: 'invoice', id, draft: invoiceDraft(inv) }] });
  },
  'inv-line-add'(_, el) { const e = topEntry(el); e.draft.lineItems.push({ desc: '', qty: 1, unitCents: 0 }); render(); },
  'inv-line-del'({ i }, el) {
    const e = topEntry(el);
    e.draft.lineItems.splice(+i, 1);
    if (!e.draft.lineItems.length) e.draft.lineItems.push({ desc: '', qty: 1, unitCents: 0 });
    render();
  },
  'inv-save'(_, el) {
    const e = topEntry(el);
    if (!e.draft.lineItems.some((l) => l.desc || l.unitCents)) { toast('Add an item first'); return; }
    saveInvoice(e);
    closeSheet();
  },
  async 'inv-link'(_, el) {
    const e = topEntry(el);
    if (!teamMode()) { toast('Sign in to your team to take card payments'); return; }
    if (!navigator.onLine) { toast('Payment links need a signal'); return; }
    if (Cloud.blocked.has('invoices')) { toast('Invoices can’t sync yet: the database rules need updating'); return; }
    const inv = saveInvoice(e);
    if (invoiceTotal(inv) < 50) { toast('Card payments need a total of at least $0.50'); render(); return; }
    e.busy = true; render();
    try {
      await Promise.race([Cloud.flush(), new Promise((_, no) => setTimeout(() => no(new Error('Still syncing — try again in a moment')), 15000))]);
      e.link = await Cloud.call('createCheckoutLink', { invoiceId: inv.id });
    } catch (err) {
      toast(err.code === 'permission-denied' && Cloud.blocked.has('invoices') ? 'Invoices can’t sync yet: the database rules need updating' : err.message === 'offline' ? 'Payment links need a signal' : err.message || 'Couldn’t create the link');
    }
    e.busy = false;
    render();
  },
  'inv-text'(_, el) {
    const e = topEntry(el), c = get('customers', e.draft.customerId), link = e.link?.url || get('invoices', e.id)?.checkoutUrl;
    if (!link) return;
    const body = `Hi${c?.firstName ? ` ${c.firstName}` : ''}, here’s invoice #${e.draft.number} for ${cents(invoiceTotal(e.draft))}. You can pay securely here: ${link}`;
    const to = (c?.phone || '').replace(/[^\d+]/g, '');
    location.href = `sms:${to}${/iPhone|iPad|Macintosh/.test(navigator.userAgent) ? '&' : '?'}body=${encodeURIComponent(body)}`;
  },
  async 'inv-share'(_, el) {
    const e = topEntry(el), link = e.link?.url || get('invoices', e.id)?.checkoutUrl;
    if (!link) return;
    try {
      if (navigator.share) await navigator.share({ title: `Invoice #${e.draft.number}`, url: link });
      else { await navigator.clipboard.writeText(link); toast('Link copied'); }
    } catch (err) { if (err.name !== 'AbortError') toast('Couldn’t share the link'); }
  },
  'inv-paid'({ m }, el) {
    const e = topEntry(el);
    if (!e.draft.lineItems.some((l) => l.desc || l.unitCents)) { toast('Add an item first'); return; }
    const inv = saveInvoice(e);
    const due = invoiceTotal(inv) - paymentsOf(inv).reduce((t, p) => t + (p.amountCents || 0), 0);
    if (due <= 0 || !confirm(`Record ${cents(due)} paid by ${PAY_METHODS[m].toLowerCase()}?`)) { render(); return; }
    S.payments.push({ id: uid(), invoiceId: inv.id, customerId: inv.customerId || null, amountCents: due, method: m, paidAt: nowISO(), recordedBy: me()?.id || null });
    inv.status = 'paid';
    inv.paidAt = nowISO();
    save();
    render();
  },
  'inv-void'(_, el) {
    const e = topEntry(el), inv = get('invoices', e.id);
    if (!inv || !confirm('Void this invoice? Its payment link stops being offered here.')) return;
    inv.status = 'void';
    save();
    closeSheet();
  },
  'inv-del'(_, el) {
    const e = topEntry(el);
    if (!confirm('Delete this draft invoice?')) return;
    S.invoices = S.invoices.filter((i) => i.id !== e.id);
    save();
    closeSheet();
  },
  'appt-save'(_, el) {
    saveAppt(topEntry(el));
    closeSheet();
  },
  'appt-del'({ id }) {
    if (!confirm('Delete this appointment?')) return;
    S.appointments = S.appointments.filter((a) => a.id !== id);
    save();
    closeSheet();
  },
  today() { ui.day = dayKey(new Date()); const d = new Date(); ui.month = new Date(d.getFullYear(), d.getMonth(), 1); render(); },
  day({ date }) { ui.day = date; render(); },
  month({ d }) { ui.month = new Date(ui.month.getFullYear(), ui.month.getMonth() + Number(d), 1); render(); },

  'move-sheet'({ id }) { openSheet({ stack: [{ v: 'move', id }] }); },
  'move-to'({ id, stage }) { const c = get('customers', id); if (c) c.stageId = stage; save(); closeSheet(); },

  period({ p }) { ui.period = p; render(); },
  'rep-add'() {
    const name = prompt('New teammate')?.trim();
    if (!name) return;
    S.reps.push({ id: uid(), name, colorHex: PALETTE[S.reps.length % PALETTE.length], isMe: false });
    save();
    render();
  },
  'set-me'({ id }) { S.reps.forEach((r) => { r.isMe = r.id === id; }); save(); render(); },
  'member-add'() { const el = $('#invite-email'); if (el?.value) Cloud.invite(el.value).then(() => { el.value = ''; }).catch(() => toast('Only the owner can invite')); },
  'member-del'({ email }) { if (confirm(`Remove ${email} from the team? They won’t be able to open the team’s data.`)) Cloud.removeMember(email); },
  'alerts-on'() { Cloud.enableAlerts().catch((e) => { toast('Couldn’t turn on alerts'); console.error(e); render(); }); },
  'alerts-off'() { Cloud.disableAlerts(); },
  async 'alerts-test'() {
    if (!navigator.onLine) { toast('You’re offline'); return; }
    // Re-register this phone first, so the test reaches it even if its token changed.
    await Cloud.saveToken().catch(() => {});
    toast('Now close Knock. A test notification arrives in about 15 seconds.');
    try {
      const r = await Cloud.call('testPush');
      if (!r.phones) toast('This phone isn’t registered. Turn alerts off and on again.');
      else if (!r.delivered) toast('The notification service refused it. Turn alerts off and on again.');
      else toast('Test sent. It only shows while Knock is closed or in the background.');
    } catch (e) {
      toast(e.code === 'functions/not-found' || e.code === 'not-found' ? 'The server needs updating before tests work' : `Couldn’t send: ${e.message}`);
    }
  },
  'server-test'() {
    toast('Checking the server…');
    Cloud.call('hello')
      .then((r) => toast(`Server is working (${r.role})`))
      .catch((e) => toast(e.code === 'functions/not-found' || e.code === 'not-found' ? 'Server isn’t set up yet' : e.message === 'offline' ? 'You’re offline' : `Server error: ${e.message}`));
  },
  'sign-out'() { if (confirm('Sign out of Knock on this phone?')) { Cloud.signOut(); ui.sheets = []; ui.stacks = { customers: [], planner: [], pipeline: [], team: [] }; } },
  'rep-del'({ id }) { if (confirm('Remove this teammate? Their past knocks stay, unassigned.')) { deleteRep(id); render(); } },

  'status-add'() {
    const s = { id: uid(), name: 'New status', symbol: 'question', colorHex: PALETTE[5], kind: 'neutral', order: Math.max(-1, ...S.statuses.map((x) => x.order)) + 1 };
    S.statuses.push(s);
    save();
    push('status', s.id, false);
  },
  'status-del'({ id }) { if (confirm('Delete this status? Houses using it become unknocked.')) { deleteStatus(id); pop(false); } },
  'stage-add'() {
    const s = { id: uid(), name: 'New stage', colorHex: PALETTE[3], order: Math.max(-1, ...S.stages.map((x) => x.order)) + 1 };
    S.stages.push(s);
    save();
    push('stage', s.id, false);
  },
  'stage-del'({ id }) { if (confirm('Delete this stage? Its customers move to “No stage”.')) { deleteStage(id); pop(false); } },
  set({ bind, val }) { setBind(bind, val); render(); },
  'draft-set'({ field, val }, el) { const e = topEntry(el); if (e) e.draft[field] = val; render(); },

  demo() {
    const c = map ? map.getCenter() : null;
    loadDemo(c ? [c.lat, c.lng] : (userLatLng || DEFAULT_CENTER));
    ui.fitOnShow = true;
    ui.demoMsg = 'Demo loaded — check the Map tab.';
    render();
  },
  'export-json'() {
    shareOrDownload(`knock-backup-${dayKey(new Date())}.json`, JSON.stringify({ app: 'Knock', exportedAt: nowISO(), data: S }, null, 1), 'application/json');
  },
  'export-csv'() { shareOrDownload(`knock-houses-${dayKey(new Date())}.csv`, housesCSV(), 'text/csv'); },
  erase() {
    if (!confirm(teamMode() ? 'Erase every house, customer and appointment for the WHOLE TEAM? This cannot be undone.' : 'Erase every house, customer and appointment? This cannot be undone.')) return;
    const keepMe = teamMode() && me();
    S = { ...defaults(), appearance: S.appearance, mapCenter: S.mapCenter, mapZoom: S.mapZoom };
    if (keepMe) S.reps = [keepMe];
    save();
    ui.demoMsg = '';
    render();
  },

  chip({ id }) {
    if (id === 'unknocked') ui.hideUnknocked = !ui.hideUnknocked;
    else if (ui.hidden.has(id)) ui.hidden.delete(id); else ui.hidden.add(id);
    render();
  },
  'map-menu'() { openSheet({ stack: [{ v: 'mapMenu' }] }); },
  'draw-start'() { ui.sheets = []; ui.mapMode = 'drawing'; ui.draft = []; render(); },
  'draw-undo'() { ui.draft.pop(); render(); },
  'draw-cancel'() { ui.mapMode = 'knock'; ui.draft = []; render(); },
  'draw-save'() { if (ui.draft.length >= 3) openSheet({ stack: [{ v: 'terrNew', draft: { name: '', colorHex: PALETTE[6], repId: '' } }] }); },
  'terr-save'(_, el) {
    const d = topEntry(el).draft;
    S.territories.push({ id: uid(), name: d.name.trim() || 'Territory', colorHex: d.colorHex, repId: d.repId || null, createdAt: nowISO(), points: ui.draft.map((p) => ({ lat: p.lat, lon: p.lng })) });
    save();
    ui.draft = [];
    ui.mapMode = 'knock';
    closeSheet();
  },
  'open-terrs'(_, el) { const s = ui.sheets.at(-1); if (s && el.closest('.sheet')) { s.stack.push({ v: 'terrs' }); render(); } else openSheet({ stack: [{ v: 'terrs' }] }); },
  'focus-terr'({ id }) {
    const t = get('territories', id);
    if (!t) return;
    ui.sheets = [];
    render();
    map.fitBounds(boundsOf(t.points.map((p) => [p.lat, p.lon])), { padding: FIT_PADDING, duration: 700 });
  },
  'terr-del'({ id }) {
    if (!confirm('Delete this territory?')) return;
    S.territories = S.territories.filter((t) => t.id !== id);
    save();
    render();
  },
  fit() { ui.sheets = []; render(); fitHouses(); },
  'county-photos'() { S.countyPhotos = { sharp: 'new', new: 'off', off: 'sharp' }[countyPhotos()]; save(); applyTheme(); render(); },
  'map-type'(_, el) {
    S.mapType = isSatellite() ? 'standard' : 'satellite';
    save();
    if (el.closest('.sheet')) ui.sheets = [];
    applyTheme();
    render();
  },
  north() { map.easeTo({ bearing: 0, pitch: 0, duration: 500 }); },
  appearance({ v }) { S.appearance = v; save(); applyTheme(); render(); },
  'theme-toggle'() { S.appearance = isDark() ? 'light' : 'dark'; save(); ui.sheets = []; applyTheme(); render(); },
  locate() {
    const go = () => map.easeTo({ center: [userLatLng[1], userLatLng[0]], zoom: Math.max(map.getZoom(), 16.5), duration: 600 });
    if (userLatLng) { go(); return; }
    navigator.geolocation?.getCurrentPosition(
      (p) => { userLatLng = [p.coords.latitude, p.coords.longitude]; go(); },
      () => toast('Location is off — allow it in Settings to center the map on you'),
    );
  },
};

/* ---------------------------------------------------------------- binding */

function convert(t) {
  const type = t.dataset.type;
  if (type === 'number') return parseFloat(t.value) || 0;
  if (type === 'pos') return Math.max(0, (parseInt(t.value, 10) || 1) - 1);
  if (type === 'datetime') return t.value ? new Date(t.value).toISOString() : nowISO();
  if (t.tagName === 'SELECT' && t.dataset.bind?.endsWith('Id')) return t.value || null;
  return t.value;
}

function setBind(path, val) {
  const [coll, id, field] = path.split('.');
  const o = get(coll, id);
  if (!o) return;
  o[field] = val;
  save();
  if (coll === 'customers' && (field === 'firstName' || field === 'lastName')) setTitle(id, fullName(o));
  if (coll === 'customers' && (field === 'phone' || field === 'email')) { const l = $(`#links-${id}`); if (l) l.innerHTML = linksHTML(o); }
  if (coll === 'houses' && field === 'address') setTitle(id, o.address || 'New house');
  if ((coll === 'statuses' || coll === 'stages') && field === 'name') setTitle(id, o.name);
}
const setTitle = (id, text) => document.querySelectorAll(`[data-title="${id}"]`).forEach((el) => { el.textContent = text; });

document.addEventListener('click', (e) => {
  if (e.target.closest('select, input, textarea')) return;
  const el = e.target.closest('[data-act]');
  if (!el || el.disabled) return;
  const fn = A[el.dataset.act];
  if (!fn) return;
  if (ui.minimized && leavesDraft(el)) { askSaveDraft(() => fn(el.dataset, el)); return; }
  fn(el.dataset, el);
});

/* ---------------------------------------------------------------- gestures */

// Customer list: swipe a row left to show Delete; swipe it most of the way across to delete at once.
const SWIPE_W = 92;
let swipe = null, openSwipe = null, eatClick = false;
function setSwipe(wrap, x, animate) {
  wrap.classList.toggle('dragging', !animate);
  wrap.querySelector('.row').style.transform = x ? `translateX(${x}px)` : '';
}
function closeOpenSwipe() { if (openSwipe) setSwipe(openSwipe, 0, true); openSwipe = null; }

// Appointment sheet opened from a customer: drag its top bar down to minimize it into the customer.
let drag = null;

document.addEventListener('pointerdown', (e) => {
  eatClick = false;
  const wrap = e.target.closest('.swipe'), onDelete = !!e.target.closest('.swipe-del');
  // While a row shows Delete, any other tap just closes it.
  if (openSwipe && !(wrap === openSwipe && onDelete)) { closeOpenSwipe(); eatClick = true; return; }
  if (wrap && !onDelete) swipe = { wrap, x0: e.clientX, y0: e.clientY, axis: null, x: 0 };
  const sheet = e.target.closest('.sheet');
  if (sheet && +sheet.dataset.sheet === ui.sheets.length - 1 && ui.sheets.at(-1).fromCustomer && e.target.closest('.grabber, .sheet-head')) {
    drag = { sheet, y0: e.clientY, y: 0, on: false };
  }
});
document.addEventListener('pointermove', (e) => {
  if (swipe) {
    const dx = e.clientX - swipe.x0, dy = e.clientY - swipe.y0;
    if (!swipe.axis && Math.hypot(dx, dy) > 8) swipe.axis = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y';
    if (swipe.axis === 'x') { swipe.x = Math.min(0, dx); setSwipe(swipe.wrap, swipe.x, false); }
  }
  if (drag) {
    drag.y = Math.max(0, e.clientY - drag.y0);
    if (drag.y > 8) drag.on = true;
    if (drag.on) { drag.sheet.style.transition = 'none'; drag.sheet.style.transform = `translateY(${drag.y}px)`; }
  }
});
function endGesture() {
  if (swipe?.axis === 'x') {
    eatClick = true; // lifting the finger after a swipe isn't a tap
    const w = swipe.wrap, id = w.querySelector('.swipe-del').dataset.id;
    if (-swipe.x > w.offsetWidth * 0.6) { setSwipe(w, -w.offsetWidth, true); setTimeout(() => A['cust-quick-del']({ id }), 180); }
    else if (-swipe.x > SWIPE_W / 2) { setSwipe(w, -SWIPE_W, true); openSwipe = w; }
    else setSwipe(w, 0, true);
  }
  swipe = null;
  if (drag?.on) {
    eatClick = true;
    const { sheet, y } = drag;
    sheet.style.transition = 'transform 0.22s ease-out';
    if (y > 110) { sheet.style.transform = 'translateY(110%)'; setTimeout(minimizeAppt, 200); }
    else sheet.style.transform = '';
  }
  drag = null;
}
document.addEventListener('pointerup', endGesture);
document.addEventListener('pointercancel', endGesture);
document.addEventListener('click', (e) => { if (eatClick) { eatClick = false; e.stopPropagation(); e.preventDefault(); } }, true);

document.addEventListener('submit', (e) => {
  if (e.target.dataset.actSubmit) { e.preventDefault(); A[e.target.dataset.actSubmit]?.({}, e.target); }
});

document.addEventListener('input', (e) => {
  const t = e.target;
  if (t.id === 'cust-search') { ui.search = t.value; $('#cust-list').innerHTML = customerListHTML(); return; }
  if (t.dataset.bind) setBind(t.dataset.bind, convert(t));
  if (t.dataset.draft) { const entry = topEntry(t); if (entry) entry.draft[t.dataset.draft] = convert(t); }
  if (t.dataset.line != null) {
    const entry = topEntry(t), l = entry?.draft.lineItems[+t.dataset.line];
    if (!l) return;
    if (t.dataset.field === 'desc') l.desc = t.value;
    else if (t.dataset.field === 'qty') l.qty = parseFloat(t.value) || 0;
    else l.unitCents = toCents(t.value);
    const total = $('#inv-total');
    if (total) total.textContent = cents(invoiceTotal(entry.draft));
  }
});

document.addEventListener('change', (e) => {
  const t = e.target;
  if (t.id === 'import-file' && t.files[0]) { importBackup(t.files[0]); t.value = ''; return; }
  if (t.tagName === 'SELECT' && t.dataset.bind) { setBind(t.dataset.bind, convert(t)); render(); }
  if (t.dataset.fu && t.value) {
    const h = get('houses', t.dataset.fu);
    if (h?.followUp) { h.followUp = { ...h.followUp, dueAt: new Date(t.value).toISOString() }; save(); render(); }
  }
  if (t.dataset.bind?.endsWith('.order')) render();
});

/* ---------------------------------------------------------------- boot */

applyTheme();
Cloud.init();
initMap();
mapIsDark = mapStyleKey();
render();
darkMode.addEventListener('change', () => { applyTheme(); render(); });
navigator.storage?.persist?.();
if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js');
