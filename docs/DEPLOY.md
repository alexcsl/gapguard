# Deploy

Production runs entirely on Vercel: https://gapguard-vert.vercel.app. The Telegram bot is a webhook route, alert state lives in Upstash Redis, and a GitHub Actions schedule triggers the alert tick every 10 minutes. The long-running worker (`npm run worker`, SQLite) is kept for local development.

## Vercel project

- Connected to `alexcsl/gapguard`; every push to `main` deploys to production.
- Upstash for Redis (`gapguard-kv`) is installed from the Vercel Marketplace and injects `KV_REST_API_URL` and `KV_REST_API_TOKEN`.
- Environment variables (production):
  - `PHOENIX_API_URL`: `https://perp-api.phoenix.trade`
  - `SOLANA_RPC_URL`: Helius mainnet URL, sensitive, server only (fix simulation, Autopilot, and relayed wallet broadcast via `/api/tx/send` and `/api/tx/confirm`)
  - `NEXT_PUBLIC_SOLANA_RPC_URL`: optional browser RPC fallback; wallet-signed fixes and Autopilot setup/cancel relay through `/api/tx/*` so browsers do not depend on public `api.mainnet-beta.solana.com`
  - `FLIGHT_BUILDER_AUTHORITY`: builder wallet public address
  - `PUBLIC_APP_URL`: `https://gapguard-vert.vercel.app`
  - `TELEGRAM_BOT_TOKEN`, `TELEGRAM_WEBHOOK_SECRET`, `CRON_SECRET`: sensitive
- `/api/scan`, `/api/telegram`, `/api/cron/alerts`, and `/api/cron/exchange` declare `maxDuration = 300` (Fluid Compute).

## Telegram webhook

`npx tsx scripts/set-webhook.ts` registers `https://<app>/api/telegram` with the secret token and refreshes the command menu. Telegram calls the route with `X-Telegram-Bot-Api-Secret-Token`; anything else gets 401.

Only one consumer can own the bot. While the webhook is set, the local worker's polling fails. To develop locally, run `npx tsx scripts/set-webhook.ts --delete`, then set the webhook again when done.

## Scheduled jobs (alerts, Autopilot, record, exchange)

`.github/workflows/alerts.yml` (every 10 minutes) triggers `/api/cron/alerts`, `/api/cron/autopilot`, and `/api/cron/record`, and `.github/workflows/exchange.yml` (hourly) triggers `/api/cron/exchange`, all authenticating with `Authorization: Bearer $CRON_SECRET`.

Because GitHub Actions `schedule` triggers can lag by 60-90+ minutes on low-activity repos (which risks missing Autopilot's 60-minute pre-event window), configure an external cron service (such as cron-job.org or Upstash QStash) to call the same four endpoints with `Authorization: Bearer <CRON_SECRET>`:

- Every 5 minutes: `GET https://gapguard-vert.vercel.app/api/cron/autopilot`
- Every 10 minutes: `GET https://gapguard-vert.vercel.app/api/cron/alerts` and `GET https://gapguard-vert.vercel.app/api/cron/record`
- Every 30 minutes: `GET https://gapguard-vert.vercel.app/api/cron/exchange`

Keep the GitHub Actions workflows enabled as a fallback, or trigger them manually with `gh workflow run alerts.yml` and `gh workflow run exchange.yml`.

## Moving local subscriptions

`vercel env pull .env.vercel --environment production`, then `npx tsx scripts/migrate-store.ts` copies watched wallets and lead times from `data/gapguard.db` into Redis.
