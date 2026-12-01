# Knock roadmap: server features

The full plan is in [`build-plan.md`](build-plan.md): money, texting, lead capture, e-signatures,
the "Ask Knock" assistant and automations, built on Firebase Cloud Functions in `functions/`.

**For Claude:** when asked to continue this plan, read this file first, then `build-plan.md`, then
`functions/README.md`. Show each step before moving to the next, and send setup that needs the
owner's accounts (Firebase deploys, Stripe, Twilio, Meta) as instructions for Claude on their Mac.

## Status

| Step | What | Status |
|---|---|---|
| 1 | Cloud Functions + `hello` check (Settings → Server → Test) | **Live** (deployed, working) |
| 2 | Invoices + Stripe payment links | **Built, switched off.** Waiting on a Stripe account |
| 3 | Texting (Twilio) + Inbox | **On hold.** Waiting on Twilio + A2P 10DLC registration |
| 4 | Automations: door status → follow-up + reminder | **Built.** Follow-ups work in the app now; push reminders start once `followUpReminders` is deployed |
| 5 | Lead capture: public form/QR, then Meta Lead Ads | **Saved for later.** Not started; doesn’t need Stripe or Twilio |
| 6 | Service plans + agreements + e-signatures | Not started (needs step 2) |
| 7 | "Ask Knock" AI assistant | **Built.** Offline answers work now; Claude answers once `ANTHROPIC_KEY` is set and `askKnock` is deployed |

Next up when the owner is ready: step 5 (no outside accounts needed for the public form/QR part; Meta Lead Ads needs a Meta app and App Review). After that, turn on step 2 once Stripe is set up, then step 3 once Twilio is approved, then step 6.

## Decisions made

- **One team per Firebase project.** Knock has no `teamId`: the team is everyone in `members/{email}`.
  The plan's `teamId` scoping was replaced by "caller must be in `members`"
  (`functions/lib/guard.js`). Supporting many companies would be its own migration.
- **Firestore security rules live only in the Firebase console**, not in this repo. Never deploy
  `firestore:rules` from here without first copying the current rules in and building on them.
- **Server code is its own codebase, `knock-server`.** Deploy with
  `firebase deploy --only functions:knock-server`, never `--force`. `saleAlert` is deployed from
  elsewhere and must not be deleted.
- **New collections sync separately** (`EXTRA` in `cloud.js`): if the rules refuse them, only they
  pause, and nobody is locked out.
- **Follow-ups live on the house** (`houses/{id}.followUp = { dueAt, repId, statusId, note }`), not
  in a `followups` collection, so they work offline and need no rules change. The rule is per status
  (`followUpHours`, set in Settings → a status; Come Back and Lead default to 1 day). The plan's general
  `automations` collection is not built yet; add it when there's a second kind of automation.
- **Ask Knock** uses `claude-haiku-5-5` with a manual tool loop (no beta helpers) in `lib/assistant.js`.
  Lookups are read-only; the only "write" is a follow-up *proposal* the rep confirms in the app. Not
  built yet from the plan: overdue invoices (needs step 2) and sending texts (needs step 3).
- **Payments decide "Paid".** Stripe payments are server-written records in `payments`; the app counts
  an invoice as paid when its payments cover the total.

## Turning on step 2 (Stripe)

1. Set `PAYMENTS_ON = true` in `functions/index.js` **and** in `cloud.js`. Bump `VERSION` in `sw.js`.
2. Push to `main`.
3. On the Mac, follow `functions/README.md` → "Step 2": add Firestore rules for `invoices` and
   `payments` (same as `customers`), create a Stripe account in test mode, set `STRIPE_SECRET` and
   `STRIPE_WEBHOOK_SECRET`, deploy, add the webhook, test with card 4242 4242 4242 4242, then go live.

## Starting step 3 (texting)

Before any code: a Twilio account, a phone number, and **A2P 10DLC registration** (takes 1–3 weeks).
Then build `outbox` → `sendOutbox` trigger, `twilioInbound` webhook and an Inbox, per `build-plan.md`.
