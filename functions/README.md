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

## Tests

```bash
cd functions && npm test
```
