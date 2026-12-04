# Status

## 2026-12-03

Done
- Repo scaffolded (Next.js 15, Rise SDK, grammY, SQLite, vitest). Shared types and module contracts.
- Phoenix data layer: positions, catalysts (earnings, weekend and holiday closes, CPI, FOMC), gap stats from Phoenix candles plus Nasdaq earnings history.
- Risk engine: liquidation math calibrated to Phoenix, hit rate, levels, fix plans.
- Tx builder: reduce-only and add-collateral fixes, simulated on mainnet. Reduce 1 ORCL and isolated collateral transfer both simulate OK.
- 67 tests passing, typecheck clean. Smoke script runs end to end on a live wallet.

- Telegram bot @Gapguard_SOL_Bot and alert worker (watch, lead time, mute, dedupe, escalation, dry run).
- Web app: landing with evidence, dashboard with streaming scan, fix simulation, earnings replay (CRM, CRDO, SNOW, MRVL), catalysts strip.
- Wallet scan covers every catalyst in 14 days. Candle paging fix: cold gap stats 1-4s per symbol (was about 18s).
- Macro false alarms fixed (per-asset-class guide moves).
- 97 tests passing, typecheck, lint and build clean.

- Browser pass (headless Edge, desktop and 500px): fixed CRDO figure consistency, collapsed mobile input, macro card titles, landing link layout. Added live example wallet link and `/replay?at=end`.
- Cold scan of the 112-position wallet: 40s (was 570s). Worker tick: 49s, no failures.
- README with architecture, risk model, limits, threat model and screenshots. DEPLOY.md and TESTING.md.
- Flight wired: set FLIGHT_BUILDER_AUTHORITY to route order fixes through the builder (pda index 0, subaccount 0 assumed, unverified).

- Builder tested bot and web: all working. Flight builder registered (7rLu...54Wf, 2 bps). Flight-wrapped reduce simulates on mainnet and collects the builder fee; no onboarding needed.
- First real alerts delivered to Telegram (SILVER, CBRS danger; COPPER watch) with a 48h lead.

- Web deployed to Vercel: https://gapguard-vert.vercel.app. Scan, fix simulation, replay and Nasdaq history all work from Vercel.
- Gap board (`/board`) and market pages (`/m/[symbol]`) with a pre-trade leverage check and share images.
- Kalshi implied odds on FOMC and CPI catalysts.
- Fixes served as Solana Actions; alerts carry a "Sign cut in wallet" Blink button.
- 107 tests passing, typecheck, lint and build clean.

- Repo public at github.com/alexcsl/gapguard; Vercel deploys on push.
- Bot hosted: Telegram webhook on Vercel, Upstash Redis store, GitHub Actions alert tick every 10 minutes. First hosted tick: 2 wallets, 1 alert, 39s. Local subscriptions migrated.
- 112 tests passing.
- Helius Developer plan is the server RPC for fix simulation (Vercel and local). The browser keeps the public RPC so the key is never exposed.

## 2026-12-04

Done
- Exchange-wide exposure view (`/exchange`) scanning active Phoenix traders discovered from public fills via Helius, separating market makers from directional traders.
- Pre-trade Telegram command (`/check AVGO 10x long`) and usage telemetry counters.
- Live track record (`/record`): locks in pre-event calls 48h before catalysts across known traders and resolves against Phoenix 1h marks afterwards. Fixed partial-cut preservation so flagged positions cut before an event stay credited as pre-event exits.
- Non-custodial Autopilot: deterministic per-position durable-nonce account, byte-identical signature verification, 60-minute pre-event re-check, priority fees, and on-chain nonce-advance cancellation/invalidation.
- Home page and navigation streamlined around Check, Protect, and Proof (`Markets`, `Record`), plus fast retail trader demo wallet alongside the 112-position market maker.
- Prediction-market upgrades: fixed Kalshi CPI ladder consensus calculation, added Kalshi odds to the wallet position timeline, measured historical 2026 FOMC/CPI moves from Phoenix 1h candles (replacing noisy static fallbacks), and added a Kalshi macro surprise hedge calculator in the Fix panel.
- Wallet signing & integration upgrades: server-relayed `/api/tx/send` and `/api/tx/confirm` via Helius (avoiding public browser RPC 403/429 failures), Solflare mobile deep links in alerts and Fix panel, and public `GET /api/v1/risk` pre-trade API for wallet integrations.
- Clarified two-sided gap magnitude copy so danger/watch rows never contradict a 0-hit directional count.

Next
- Set up a reliable external 5-minute cron pinger (cron-job.org or Upstash QStash) for `/api/cron/alerts`, `/api/cron/autopilot`, `/api/cron/record`, and `/api/cron/exchange` so GitHub Actions schedule delays cannot stall Autopilot or weekend record updates.
- Execute one real self-funded wallet Autopilot cycle on mainnet and add the Solscan tx link to `README.md` and the demo script.
- Refresh screenshots in `docs/img/` (Home, Dashboard with Autopilot and hedge calculator, resolved `/record`).
- Post launch drafts from `docs/launch-posts.md` in Phoenix Discord and X before the weekend close.
- Record the final demo video after Monday Dec 7 `/record` results resolve; submit before Dec 8 20:00 WIB.

At risk
- Autopilot still needs one real wallet execution on mainnet (0.002 SOL + small position) so the demo shows a real Solscan tx rather than simulation only.
- GitHub Actions `schedule` crons experienced >90 minute delays on Dec 4; external cron is required for reliable Autopilot timing.
- Nasdaq endpoints are unofficial; failure falls back to Phoenix history.
- Large market-maker wallets use about 1.1M compute units per fix with Flight (limit 1.4M); retail wallets are far below.
