# End-to-end tests (Playwright)

Real browser, real frontend, real backend — on your machine, against a
throwaway SQLite database. Nothing touches production, no texts are sent
(`SMS_DRY_RUN`), and emails are written to `e2e/.outbox.jsonl` instead.

## Setup (once)

1. Check out **steward-bank** next to this repo (`../steward-bank`), or set
   `STEWARD_BANK_DIR` to its path. Run `yarn install` there, and make sure it
   has a `.env` (`cp .env.example .env`; the secrets can stay as the example
   values, but `GOOGLE_CLOUD_CREDENTIALS` must be any service-account-shaped
   JSON and `RESEND_API_KEY` any non-empty value so Strapi boots).
2. Here: `yarn install`, then `npx playwright install chromium`
   (or set `PW_CHROME_PATH` to an installed Chrome).

## Run

```bash
yarn test:e2e            # starts both servers, runs every spec
yarn test:e2e --ui       # watch it click through
```

Playwright starts steward-bank on :1337 (via `e2e/backend-server.cjs`, which
seeds a garden, project, task and a phone user) and Vite on :5173 pointed at
it. If you already have them running it reuses them, but the specs expect the
seed data, so a fresh start is safest.

## Specs

- `interest.spec.js` — signed-out "I'm interested", email confirmation link,
  garden opt-in, button states, single-use link.
- `login.spec.js` — the phone-or-email sign-in field; emailed code signs in an
  interest-form account; phone reaches the text-code step.
- `task-signup.spec.js` — task sign-up by email (code sign-in, then signed up)
  and by phone (text flow).
- `event-plants.spec.js` — plants attached to an event show on its page (and
  no section when none are); a manager attaches one in the event editor.

Run these before pushing changes to sign-in, sign-up or interest flows.
