# Status

## 2026-12-03

Done
- Repo scaffolded (Next.js 15, Rise SDK, grammY, SQLite, vitest). Shared types and module contracts.
- Phoenix data layer: positions, catalysts (earnings, weekend and holiday closes, CPI, FOMC), gap stats from Phoenix candles plus Nasdaq earnings history.
- Risk engine: liquidation math calibrated to Phoenix, hit rate, levels, fix plans.
- Tx builder: reduce-only and add-collateral fixes, simulated on mainnet. Reduce 1 ORCL and isolated collateral transfer both simulate OK.
- 67 tests passing, typecheck clean. Smoke script runs end to end on a live wallet.

Next
- Alerts worker and Telegram bot (needs bot token from BotFather).
- Web app: wallet connect or paste address, positions by risk, catalyst timeline, fix panel with simulation, replay mode.
- Find retail wallets with equity positions once the Helius RPC key is available.

At risk
- No test funds: fixes are shown via simulation only; Flight registration blocked (needs rent).
- Nasdaq endpoints are unofficial; failure falls back to Phoenix history.
- Assess all catalysts in the horizon, not only the next one (AVGO weekend hides AVGO earnings on Dec 9).
