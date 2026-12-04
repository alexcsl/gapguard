# Deploy

Production runs entirely on Vercel: https://gapguard-vert.vercel.app. The Telegram bot is a webhook route, alert state lives in Upstash Redis, and a GitHub Actions schedule triggers the alert tick every 10 minutes. The long-running worker (`npm run worker`, SQLite) is kept for local development.

## Vercel project

- Connected to `alexcsl/gapguard`; every push to `main` deploys to production.
- Upstash for Redis (`gapguard-kv`) is installed from the Vercel Marketplace and injects `KV_REST_API_URL` and `KV_REST_API_TOKEN`.
- Environment variables (production):
  - `PHOENIX_API_URL`: `https://perp-api.phoenix.trade`
  - `SOLANA_RPC_URL`: Helius mainnet URL, sensitive, server only (fix simulation)
  - `NEXT_PUBLIC_SOLANA_RPC_URL`: public mainnet RPC; it ships to browsers, so it must not carry the Helius key
  - `FLIGHT_BUILDER_AUTHORITY`: builder wallet public address
  - `PUBLIC_APP_URL`: `https://gapguard-vert.vercel.app`
  - `TELEGRAM_BOT_TOKEN`, `TELEGRAM_WEBHOOK_SECRET`, `CRON_SECRET`: sensitive
- `/api/scan`, `/api/telegram` and `/api/cron/alerts` declare `maxDuration = 300` (Fluid Compute).

## Telegram webhook

`npx tsx scripts/set-webhook.ts` registers `https://<app>/api/telegram` with the secret token and refreshes the command menu. Telegram calls the route with `X-Telegram-Bot-Api-Secret-Token`; anything else gets 401.

Only one consumer can own the bot. While the webhook is set, the local worker's polling fails. To develop locally, run `npx tsx scripts/set-webhook.ts --delete`, then set the webhook again when done.

## Alert tick

`.github/workflows/alerts.yml` calls `GET /api/cron/alerts` with `Authorization: Bearer $CRON_SECRET` every 10 minutes (repo secret `CRON_SECRET`). GitHub may delay scheduled runs by a few minutes, well inside the default 2-hour alert lead time. Run it on demand with `gh workflow run alerts.yml`.

## Moving local subscriptions

`vercel env pull .env.vercel --environment production`, then `npx tsx scripts/migrate-store.ts` copies watched wallets and lead times from `data/gapguard.db` into Redis.
