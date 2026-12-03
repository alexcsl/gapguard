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

Next
- Deploy: web on Vercel, worker on Railway or Fly (SQLite needs a volume).
- Find retail wallets with equity positions once the Helius RPC key is available.
- README: architecture, limits, threat model. Demo video on Dec 7.

At risk
- No test funds: fixes are shown via simulation only; Flight registration blocked (needs rent).
- Nasdaq endpoints are unofficial; failure falls back to Phoenix history.
- Assess all catalysts in the horizon, not only the next one (AVGO weekend hides AVGO earnings on Dec 9).
