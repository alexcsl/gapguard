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

Next
- Find retail wallets with equity positions using Helius.
- Dec 6: go/no-go on the prediction-market hedge stretch.
- Demo video on Dec 7.

At risk
- No test funds: fixes are shown via simulation only.
- Nasdaq endpoints are unofficial; failure falls back to Phoenix history.
- Large wallets use about 1.1M compute units per fix with Flight; the limit is 1.4M. Retail wallets are far below.
