# Gapguard

Gap-risk protection for Phoenix perps. Gapguard warns traders before earnings reports, weekend market closes and macro releases that can gap a position straight through its liquidation price, shows how often that asset has moved that far before, and builds a one-tap fix.

Built for the Solana Perps and Prediction Markets hackathon, Dec 2026.

Live: https://gapguard-vert.vercel.app (Gap board: [/board](https://gapguard-vert.vercel.app/board), example market: [/m/AVGO](https://gapguard-vert.vercel.app/m/AVGO)). Telegram: [@Gapguard_SOL_Bot](https://t.me/Gapguard_SOL_Bot).

![Replay of CRM earnings on Dec 2](docs/img/replay.png)

## The problem

Phoenix lists 52 equity and 4 commodity perps that trade around the clock while the underlying market sleeps. When a company reports after the close, or the market reopens after a weekend, the price can jump further in one candle than a leveraged position can absorb. Stop-losses and liquidation alerts react after the move, which is too late in a gap.

On Phoenix, in the first hours after earnings this week:

| Market | Report | Worst mark move |
|---|---|---|
| CRDO | Dec 1, after close | -13.0% |
| MRVL | Dec 1, after close | -9.4% |
| SNOW | Dec 2, after close | +13.0% |
| CRM | Dec 2, after close | -13.0% within one hour |

At 10x with Phoenix's default maintenance margin, a position is liquidated after roughly a 5% adverse move. Every one of these events would have liquidated max-leverage traders on the wrong side.

## What Gapguard does

1. **Warn.** Every open position is checked against each catalyst in the next 14 days: earnings dates and session times published by Phoenix, the weekend window when Phoenix prices the market internally, and US CPI and FOMC releases.
2. **Odds.** Distance to liquidation is compared with that asset's own history on the same kind of event, stated plainly: "5 of 35 past weekends would reach it". With too little history, Gapguard says so and uses a stated guide move instead of guessing.
3. **Fix.** Cut size (reduce-only market order) or add collateral, built for the real position and simulated on mainnet before the trader signs.
4. **Alert.** A Telegram bot ([@Gapguard_SOL_Bot](https://t.me/Gapguard_SOL_Bot)) sends the warning ahead of the event, at a lead time the trader chooses, with a link straight to the fix and a "Sign cut in wallet" button.
5. **Before the trade.** The Gap board lists every Phoenix equity and commodity perp with its next earnings, worst past move, and the highest leverage at which no past event would have liquidated a fresh position. Each market page replays every past earnings report and weekend against a side and leverage you pick. No wallet needed, and every page has a share image with the numbers.
6. **Prediction-market odds.** FOMC and CPI catalysts show Kalshi's implied odds, and flag releases where traders disagree (top outcome under 80%), when a surprise and a gap are more likely.
7. **Blinks.** Every cut is also a Solana Action (`/api/actions/fix`, discoverable through `/actions.json`), so the fix opens as a Blink and can be signed from Solflare, Phantom or any wallet on any device. The Action refuses to build for any wallet other than the position owner.
8. **Exchange view.** `/exchange` finds Phoenix traders from public fills (signers of taker transactions, read through Helius) and totals their open notional by upcoming catalyst and risk level, with market makers reported separately. Aggregates only, no wallet addresses. Refreshed hourly.

![Dashboard](docs/img/dashboard.png)

## Why Solana and Phoenix

24/7 equity perps exist on-chain and not in traditional brokerages, so the gap problem is specific to on-chain venues. Phoenix publishes earnings dates, trading calendars and liquidation prices through a public API, which lets Gapguard give per-position odds instead of generic warnings. Fixes are ordinary Phoenix instructions the trader signs in their own wallet (Solflare, Phantom or any Wallet Standard wallet). Order fixes can route through Phoenix Flight, which pays a builder fee on each routed order and is the business model.

## Architecture

```
Browser (Next.js, wallet adapter)
  /w/[wallet]   dashboard, streaming scan, fix panel
  /replay       past earnings gaps vs. the original position and each fix
      |
Next.js route handlers (Node runtime)
  /api/scan       scanWallet: positions x catalysts x gap stats -> assessments
  /api/fix        rebuild position server side, build and simulate the fix
  /api/replay     price path and liquidation lines for a past event
  /api/catalysts  upcoming earnings and macro releases
      |
src/lib
  phoenix/  Phoenix REST (trader state, markets, calendars, candles), Nasdaq earnings history, macro calendar
  risk/     liquidation math calibrated to Phoenix, hit rate, levels, fix plans
  tx/       Rise SDK instructions, unsigned v0 transaction, mainnet simulation, optional Flight
  scan.ts   wallet scan across every catalyst in the horizon

worker/ (Node)
  Telegram bot (grammY) + 5 minute scan loop, SQLite store for subscriptions, sent alerts and mutes
```

### Risk model

- Liquidation price comes from Phoenix when it reports one. Gapguard solves `C + q(P - E) = m|q|P` for the collateral `C` that reproduces Phoenix's number, then reuses it to project the liquidation price after a fix.
- Gap stats measure the signed mark move from the last price before each past window to the extreme inside it. Weekends use Phoenix hourly candles. Earnings use Phoenix candles where they exist and Nasdaq daily close-to-open gaps for older reports. Every sample keeps its source.
- Levels: danger when 25% or more of past moves reach liquidation, or distance is inside the 90th percentile move; watch when inside the largest past move. Below 3 samples, Gapguard falls back to a stated guide (10% for earnings, the 1/max-leverage weekend price cap, 6% crypto or 3% equity moves for macro).

## Run it

```
npm install
cp .env.example .env.local      # set SOLANA_RPC_URL and TELEGRAM_BOT_TOKEN
npm run dev                     # web app on http://localhost:3000
npm run worker                  # Telegram bot and alert loop
npm test                        # 112 unit and scenario tests
```

Production runs on Vercel only: the bot is a webhook (`/api/telegram`), alert state is in Upstash Redis, and GitHub Actions triggers `/api/cron/alerts` every 10 minutes. See [docs/DEPLOY.md](docs/DEPLOY.md).

On Windows PowerShell use `npm.cmd run worker -- --once --dry-run` to pass flags through. `--once` runs a single scan tick, `--dry-run` prints alerts instead of sending them.

Useful scripts:

- `npx tsx scripts/smoke.ts <wallet>`: end-to-end scan in the terminal
- `npx tsx scripts/simulate-fix.ts`: build and simulate a reduce and an add-collateral fix
- `npm run fixtures`: refresh the Phoenix fixtures used by tests

## Limits

- Hourly candles understate intra-hour extremes, so historical moves are slightly conservative.
- Phoenix equity markets are months old. Earnings history leans on Nasdaq's public endpoints, which are unofficial and can fail; Gapguard then uses Phoenix history only and says so.
- Macro releases have no per-asset history yet; they use a stated guide move. Kalshi odds are shown as context and do not change the risk level.
- "Safe leverage" on the board is historical: the highest leverage no past event would have liquidated. With fewer than three past events it is greyed out.
- Fix projections ignore fees and leverage tier changes after a cut.
- Reduce-only fixes are market orders with no price limit.
- Gapguard does not predict direction. It reports how often past moves of the same kind were large enough to liquidate the position.

## Threat model

- **No custody.** Gapguard never holds keys or funds. Every fix is an unsigned transaction the trader reviews and signs in their own wallet. There is no session key or auto-execution.
- **Server-side rebuild.** `/api/fix` reloads the position from Phoenix and matches the requested plan against a fresh scan, so a tampered client cannot request a different size or market. Orders are reduce-only, which the Phoenix program enforces.
- **Simulation first.** Every fix is simulated on mainnet before signing, and the result is shown in plain language.
- **Bot data.** The bot stores Telegram chat IDs, public wallet addresses, lead times and sent-alert records. Nothing secret. The bot token lives only in the server environment and is scrubbed from logs.
- **Third-party data.** Phoenix and Nasdaq responses are treated as untrusted input: validated, cached, and failures degrade to "not enough history" rather than a false "safe".

## Built during the hackathon

Everything in this repository was written between Dec 3 and Dec 8, 2026. Mainnet RPC for fix simulation is provided by Helius (Developer plan). It uses the Phoenix Rise SDK (`@ellipsis-labs/rise`), Next.js, Solana wallet adapter, grammY and better-sqlite3.

## Next

- Hedge execution with prediction markets: buy the Kalshi outcome that hurts the position through DFlow, or a PREDICT pm-AMM gap market.
- A Solflare entry point so traders see gap risk where they already trade.
