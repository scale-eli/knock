You are working on Knock, my door-to-door canvassing + light-CRM app (vanilla JS PWA, Firebase
Auth + Firestore with offline persistence + Cloud Messaging, MapLibre/PMTiles maps, hosted on
GitHub Pages). State lives in an in-memory object `S` and syncs per-record to Firestore; existing
collections include members, pushTokens, reps, customers, houses, appointments, territories, plus
customizable `stages` (New Lead→Quote Sent→Booked→Won→Lost) and door `statuses`.

I want to add six capabilities WITHOUT bloating the app or losing its offline, map-first feel:
(1) Money — invoices → payments → Stripe, plus recurring plans
(2) Comms — SMS/email/voice, an Inbox, and automations
(3) Inbound lead capture — Meta Lead Ads, Google Ads, and a public form/QR
(4) Service plans with agreements + e-signatures
(5) An AI assistant ("Ask Knock")
(6) The automations engine that ties them together

## The core architectural decision — do this first
Knock is a static site + the Firebase CLIENT SDK, which CANNOT hold a secret. Stripe's secret key,
Twilio's auth token, the email provider key, and the LLM API key must never ship in app.js. So add
**Firebase Cloud Functions** to the existing Firebase project as the secret-holding backend. Use
three function shapes: callable (app→server), HTTP webhooks (Stripe/Twilio/Meta→server), and
triggers/scheduled (automations). Requires the Blaze plan. Put secrets in Secret Manager
(`firebase functions:secrets:set NAME`), never in code.

Keep Knock's offline superpower with an **outbox pattern**: the client never calls Stripe/Twilio
directly — it writes an intent doc to Firestore (queues offline), and a trigger does the real work
on reconnect. Payments that need live card entry are the one online-only exception.

IMPORTANT: Cloud Functions run as admin and bypass Firestore security rules, so every function must
enforce team-scoping in code (look up members/{email}.teamId from the auth context and reject
mismatches). The security rules protect the CLIENT.

## 1. Money (collections + functions)
Collections: `invoices` (customerId, number, status[draft|sent|paid|overdue|void], lineItems[{desc,qty,unitCents}],
totalCents, dueDate, stripeCheckoutId, repId, teamId), `payments` (invoiceId, customerId, amountCents,
method, stripeId, paidAt, teamId), `plans` (customerId, name, priceCents, interval, stripeSubscriptionId,
status, teamId). Store only safe card metadata on the customer (cardBrand, cardLast4, stripeCustomerId,
stripePaymentMethodId) — Stripe is the vault.
Functions:
- `createCheckoutLink({invoiceId})` callable → creates a Stripe Checkout Session with the invoice's
  line items, metadata {invoiceId, teamId}, returns the URL for the rep to text.
- `stripeWebhook` HTTP → verify signature with STRIPE_WEBHOOK_SECRET; on checkout.session.completed /
  payment_intent.succeeded write a payments doc, flip the invoice to paid, queue a receipt text + rep push.
- `activatePlan({planId})` callable → create a Stripe Subscription (customer must have a saved card),
  store stripeSubscriptionId, status=active.
Secrets: STRIPE_SECRET, STRIPE_WEBHOOK_SECRET. v1 = just Checkout links + the webhook (no card handling in-app).

## 2. Comms (SMS/email/voice, Inbox, automations)
Collections: `conversations` (teamId, phone, customerId, channel, lastMessage, lastAt, unreadCount) with a
`messages` subcollection (direction[in|out], body, status, providerSid, createdAt), `outbox` (teamId,
channel, to, body, customerId, repId, status[pending|sent|failed]) — the offline queue, `numbers`
(e164 → teamId).
Functions:
- `sendOutbox` trigger on outbox/{id} create → send via Twilio (SMS), log to the conversation, mark sent.
  (Email: call Resend/Postmark the same way.)
- `twilioInbound` HTTP → validate the Twilio signature, map the receiving number to a team via numbers/{e164},
  attach to the customer by phone, append to the conversation, bump unreadCount, push the assigned rep.
Voice later: click-to-call via a Twilio function + callLogs; in-app calling via the Twilio Voice JS SDK token.
Automations (rules stored as data in `automations` {trigger, condition, action, template, delayMinutes,
enabled, teamId}): implement with a Firestore trigger for events and a scheduled function ('every 15 minutes')
for time-based rules. Build the highest-leverage rule first: door status → "Come Back"/"Lead" creates a
`followups` task + a push reminder.
Secrets: TWILIO_SID, TWILIO_AUTH_TOKEN, TWILIO_FROM. Note A2P 10DLC registration is required and slow — start it.

## 3. Inbound lead capture
A lead from any source becomes a `customers` doc (isLead:true, stage:'New Lead', leadSource, campaign,
metaLeadgenId, assignedRepId, lat/lng) + a `houses` map pin, auto-assigned and auto-texted.
Shared tail `ingestLead(teamId, {...})`: dedupe by phone/email/metaLeadgenId, geocode the address to a pin,
assign a rep (round-robin or territory), push + welcome text.
Functions:
- `metaWebhook` HTTP → GET verifies hub.challenge against META_VERIFY_TOKEN; POST verifies the
  X-Hub-Signature-256, and for each leadgen change fetches the lead data from the Graph API with the Page
  token, maps fields → ingestLead. Map pages/{pageId} → teamId at connect time.
- `submitLead` HTTP (CORS) → public form/QR endpoint; verify Cloudflare Turnstile, then ingestLead.
  Attribution via querystring: ?team=&src=qr&rep=&terr=.
- Google Ads lead forms POST to a webhook validated by a configured key → same ingestLead.
Secrets: META_VERIFY_TOKEN, META_PAGE_TOKEN, META_APP_SECRET, GOOGLE_LEAD_KEY. Meta's leads_retrieval
permission needs App Review before it works on a live Page — start that early.

## 4. Service plans, agreements & e-signatures
Collections: `agreementTemplates` (name, bodyTemplate with merge fields {first}{price}{frequency}, teamId),
`agreements` (customerId, planId, contentSnapshot, status[draft|sent|signed|void], signingToken, signedAt,
signerName, signatureImagePath, signerIp, userAgent, auditTrail[], supersedesId, supersededById, teamId).
Two patterns: snapshot the rendered content at send time so later template edits never change a signed doc,
and a version chain (supersedes/supersededBy) so renewals create new signed versions, never mutate old ones.
Functions:
- `createSigningLink({customerId, planId, templateId, teamId})` callable → render template, create agreement
  with an unguessable signingToken, return a link to a public signing page (sign.html?token=...).
- `getAgreement` HTTP → return ONLY that token's contentSnapshot (never other team data).
- `finalizeSignature` HTTP → accept name + signature PNG dataURL + consent; upload the PNG to Storage,
  record timestamp/IP/userAgent in an immutable auditTrail, burn the single-use token, flip to signed,
  then activate the Stripe plan. (ESIGN/UETA: capture consent, audit trail, downloadable copy.)
Also build a standalone public `sign.html` page (canvas signature pad, consent checkbox) hosted alongside
the app — it talks only to getAgreement/finalizeSignature.

## 5. AI assistant "Ask Knock"
Callable `askKnock({message, teamId, repId, history})` → run a server-side Anthropic tool-calling loop
(use a current Claude model; Haiku for cheap Q&A). Read-only tools, each hard-scoped to the caller's teamId
from the auth context: get_todays_doors, get_overdue_invoices, who_needs_callback, pipeline_summary. Write
actions (send a text, create a follow-up) are returned as PROPOSALS the rep taps to confirm — never executed
server-side. Rate-limit and cap tokens.
Client: an "Ask Knock" sheet. Keep a small rule-based OFFLINE fallback that answers doors/callbacks/invoices/
pipeline from local `S` so the rep never hits a dead end with no signal; use the LLM only when online.
Secret: ANTHROPIC_KEY.

## Client integration (app.js)
Add the Functions compat SDK to index.html:
  <script src="https://www.gstatic.com/firebasejs/10.14.1/firebase-functions-compat.js"></script>
Add a small client layer exposing: payInvoice(id) [createCheckoutLink→open url], sendText(to,body,custId)
[writes an outbox doc — offline-safe], renderInbox(mount) [live conversations list + thread], openAssistant()
[the Ask Knock sheet]. Hooks: add an Inbox tab to TABS and render it in renderPage(); add Ask / Collect /
Message buttons where they belong. Public pages: sign.html and lead-form.html (form posts to submitLead,
with Turnstile).

## Security rules (Firestore, for the client)
Everyone is a member of one team via members/{email}.{teamId, role, active}. Every team-scoped collection
(customers, houses, invoices, payments, plans, agreements, agreementTemplates, conversations+messages,
outbox, automations, followups, appointments, reps, territories, numbers, pages, pushTokens, pushOutbox)
must allow read/write only when the doc's teamId == the caller's team, and block cross-team updates. The
public signing page does NOT use the client SDK — it goes through getAgreement/finalizeSignature — so no
public read rule is needed. Firestore rules can't filter a match by a list of collection names, so write one
match block per collection calling shared guard functions.

## Build order (each ships independently)
1. Stand up Cloud Functions + Secret Manager + Blaze; one hello callable to prove wiring.
2. Money v1: invoices + createCheckoutLink + stripeWebhook.
3. Comms v1: outbox trigger + twilioInbound + Inbox sheet.
4. Automations v1: door-status → follow-up + push reminder.
5. Lead capture v1: submitLead + Turnstile + QR, then the Meta leadgen webhook.
6. Plans & e-sign v1: templates → signing link → finalizeSignature → Stripe Subscription.
7. AI v1: askKnock with 3–4 read tools + the offline fallback.
8. Iterate: Google/TikTok adapters, card-on-file, voice, email, PDF generation, confirm-to-act AI tools.

## Deploy & config
firebase init functions (JavaScript, existing project) → write the functions → cd functions && npm install
(deps: firebase-admin, firebase-functions, stripe, twilio, @anthropic-ai/sdk) → set the secrets above →
firebase deploy --only functions → firebase deploy --only firestore:rules. Then paste the printed function
URLs into Stripe (webhook), Twilio (inbound), and Meta (leadgen webhook + verify token), and set each
page's functions base URL in sign.html / lead-form.html. Test everything in Stripe/Twilio/Meta TEST modes
before going live.

Please implement this step by step, matching Knock's existing code style and conventions (the `S` state,
the $/esc/uid/ic helpers, the tabs and sheets layout, the Firebase compat SDK). Start with the build order
above and show me each piece before moving on.
