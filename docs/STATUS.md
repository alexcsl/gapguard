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

Next
- Builder: register Phoenix Flight with a fresh Solflare account; send the public address.
- Browser pass on all pages (desktop and phone width), then polish.
- Deploy: web on Vercel, worker on Railway or Fly (SQLite needs a volume).
- Find retail wallets with equity positions once the Helius RPC key is available.
- README: architecture, limits, threat model. Demo video on Dec 7.

At risk
- No test funds: fixes are shown via simulation only; Flight registration blocked (needs rent).
- Nasdaq endpoints are unofficial; failure falls back to Phoenix history.
- Assess all catalysts in the horizon, not only the next one (AVGO weekend hides AVGO earnings on Dec 9).
