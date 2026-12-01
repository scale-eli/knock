# Knock server (Firebase Cloud Functions)

The app is a public website, so it can't hold secret keys. Anything that needs one (Stripe, Twilio,
email, the AI assistant) runs here, in the same Firebase project as the app (`knock-817e0`).

These functions are their own **codebase**, `knock-server` (see `firebase.json`). Deploying them never
touches functions deployed from somewhere else, like the existing `saleAlert`.

## One-time setup (on your Mac)

1. **Turn on the Blaze plan.** Firebase console → knock-817e0 → bottom left **Upgrade** → Blaze.
   It's pay-as-you-go with a free monthly allowance; a small team's usage normally stays inside it.
   Set a budget alert while you're there (Google Cloud → Billing → Budgets & alerts), e.g. $10.
2. **Install the Firebase CLI** and sign in:
   ```bash
   npm install -g firebase-tools
   firebase login
   ```
3. **Get the code** (clone the repo, or pull if you already have it), then:
   ```bash
   cd knock/functions
   npm install
   ```

## Deploy

From the `knock` folder:

```bash
firebase deploy --only functions:knock-server
```

Never add `--force` to a deploy.

## Check it works

Open Knock as the team owner → **Team → Statuses, pipeline & data → Server → Test**.
You should see "Server is working (owner)". Members don't see this button.

## Secrets (from step 2 on)

Each secret is set once, from the `knock` folder, and the CLI asks you to paste the value:

```bash
firebase functions:secrets:set STRIPE_SECRET
```

Secrets live in Google Secret Manager. Never put them in code, in `.env` files in this repo, or in
the app.

## Step 7: "Ask Knock" assistant

In the app: the ✨ button on the map (top left) or **Ask** in Planner opens a chat. Reps ask about their
doors, follow-ups, appointments and pipeline in plain words. Claude answers using read-only lookups into
the team's data (`lib/assistant.js`). It can't change anything: when asked to schedule a follow-up it
shows a **Confirm** button, and only the rep's tap saves it. With no signal (or before this is set up),
the app answers the common questions itself from the phone's data.

- Model: `claude-haiku-5-5` (fast and cheap for short answers). Change `MODEL` in `lib/assistant.js`.
- Limits: 60 questions per person per day (`aiUsage`, server-only), short answers, at most 6 lookup rounds.
- Privacy: the question and the looked-up data (names, addresses, counts) are sent to Anthropic's API.

Setup:

1. Create an API key at **console.anthropic.com** → API keys (add a payment method and, under
   Limits, a monthly spend limit, e.g. $10).
2. From the `knock` folder:
   ```bash
   firebase functions:secrets:set ANTHROPIC_KEY
   firebase deploy --only functions:knock-server
   ```
3. In Knock, tap ✨ and ask "How many doors have I knocked today?". Answers without the small grey
   "Answered on this phone" note come from Claude.

## Step 4: follow-up reminders

In the app: logging **Come Back** or **Lead** schedules a follow-up on the house (1 day later; change
it per status in Settings → a status → Follow up after). Your follow-ups are listed in **Planner**, with
a red count on the Planner tab when some are due. Open a house to change the time or mark it **Done**.

On the server: `followUpReminders` runs every 15 minutes and pushes "🚪 Time to follow up" to the rep's
phone when one comes due (only phones with **Settings → Notifications → Alerts** turned on). Each
reminder is sent once; it keeps a record in `followUpNotices` (server-only, no rules needed).

Setup: just deploy. The first deploy of a scheduled function may ask to enable the Cloud Scheduler
API; say yes.

```bash
firebase deploy --only functions:knock-server
```

## Step 2: invoices and Stripe payment links

> **Status: built, switched OFF.** Turn it on by setting `PAYMENTS_ON = true` in both
> `functions/index.js` and `cloud.js`, then do the setup below. See `docs/ROADMAP.md`.

What it adds: **Customers → a customer → New invoice**. Add items, then **Get card payment link** and
text it to the customer. When they pay on Stripe's page, the invoice turns **Paid** on every phone and
the rep who wrote it gets a "💵 Invoice paid" push (if they turned on alerts). Cash and check payments
are recorded by tapping **Cash** or **Check**.

Functions: `createCheckoutLink` (the app asks for a payment page) and `stripeWebhook` (Stripe reports
a payment). Payments are written by the server into `payments`; the app treats an invoice as paid when
its payments cover the total.

Setup, in this order:

1. **Database rules.** The app now syncs two new collections, `invoices` and `payments`. In the
   Firebase console → Firestore → Rules, add rules for both that are the same as the existing rule for
   `customers` (team members can read and write), then Publish. Until then the app shows "Invoices
   can't sync yet" and everything else keeps working.
2. **Stripe account.** Sign up at stripe.com. Start in **Test mode** (toggle at the top of the
   dashboard). Under Settings → Customer emails, turn on **Successful payments** so customers get receipts.
3. **Secret key.** Developers → API keys → Secret key (`sk_test_...` in test mode), then:
   ```bash
   firebase functions:secrets:set STRIPE_SECRET
   ```
4. **Webhook secret.** Deploy once so the webhook exists, then in Stripe: Developers → Webhooks →
   Add endpoint:
   - URL: `https://us-central1-knock-817e0.cloudfunctions.net/stripeWebhook`
   - Events: `checkout.session.completed` and `checkout.session.async_payment_succeeded`

   Copy its signing secret (`whsec_...`) and run:
   ```bash
   firebase functions:secrets:set STRIPE_WEBHOOK_SECRET
   firebase deploy --only functions:knock-server
   ```
   (The first deploy asks for both secrets; if STRIPE_WEBHOOK_SECRET doesn't exist yet, set it to
   `placeholder`, deploy, create the webhook, then set the real value and deploy again.)
5. **Try it in test mode.** Make an invoice, get the link, open it, and pay with card
   `4242 4242 4242 4242`, any future date, any CVC. The invoice should turn Paid within seconds.
6. **Go live.** Switch Stripe to live mode, set `STRIPE_SECRET` to the live `sk_live_...` key, add the
   same webhook in live mode, set its `whsec_...` as `STRIPE_WEBHOOK_SECRET`, and deploy again.

## Tests

```bash
cd functions && npm test
```
