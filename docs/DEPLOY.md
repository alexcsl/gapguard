# Deploy

Two processes: the Next.js web app and the worker (Telegram bot plus alert loop). They share code but not state.

## Web app (Vercel)

1. Import the GitHub repo in Vercel. Framework preset: Next.js. No build settings to change.
2. Environment variables:
   - `SOLANA_RPC_URL`: Helius mainnet URL (server only, used for fix simulation)
   - `NEXT_PUBLIC_SOLANA_RPC_URL`: an RPC URL safe to expose to browsers (used by the wallet adapter)
   - `PHOENIX_API_URL`: `https://perp-api.phoenix.trade`
   - `FLIGHT_BUILDER_AUTHORITY`: builder wallet public address, once registered
3. `/api/scan` declares `maxDuration = 300`. On the Hobby plan this needs Fluid Compute (default for new projects). A cold scan of a 100+ position wallet takes about 40s; retail wallets take a few seconds.
4. After deploy, set `PUBLIC_APP_URL` for the worker to the Vercel URL so Telegram alerts get a "Review fix" button instead of a plain link.

## Worker (Railway, Fly, or any always-on host)

- Start command: `npm run worker`
- Needs a persistent volume for SQLite. Set `DATABASE_PATH` to a path on the volume, for example `/data/gapguard.db`.
- Environment: `TELEGRAM_BOT_TOKEN`, `PUBLIC_APP_URL`, `PHOENIX_API_URL`, `SOLANA_RPC_URL`.
- Only one worker instance may poll a bot token at a time. Stop the local worker before starting the hosted one.

For the demo the worker can also run on a laptop: `npm.cmd run worker`.
