# Gapguard

A stop-loss can't catch a gap. Gapguard checks Phoenix perp positions against the next earnings report, weekend close and macro release, cuts them before the gap if the trader wants, and publishes how its calls turned out.

Built for the Solana Perps and Prediction Markets hackathon, Dec 2026.

Live: https://gapguard-vert.vercel.app (markets: [/board](https://gapguard-vert.vercel.app/board), track record: [/record](https://gapguard-vert.vercel.app/record), exchange view: [/exchange](https://gapguard-vert.vercel.app/exchange), example market: [/m/AVGO](https://gapguard-vert.vercel.app/m/AVGO)). Telegram: [@Gapguard_SOL_Bot](https://t.me/Gapguard_SOL_Bot).

## Mainnet proof

- **Live track record ([/record](https://gapguard-vert.vercel.app/record)):** Calls are locked in 48 hours before each catalyst across known Phoenix traders and resolved automatically against Phoenix 1h mark candles afterwards. Pre-weekend calls are live now ahead of the Dec 5-6 close; first resolved hit rates publish Monday Dec 7 before judging.
- **Phoenix Flight builder registered on mainnet:** Authority `7rLu...54Wf` at 2 bps. Reduce-only fixes wrapped through Flight simulate cleanly on mainnet and collect the builder fee.
- **Durable-nonce Autopilot verified on mainnet:** A real trader's reduce-only cut simulates inside a durable-nonce transaction on mainnet (`scripts/autopilot-probe.ts`), with server-relayed broadcast and priority fees.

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

### Check

- **Your positions.** Paste a wallet and every open position is checked against each catalyst in the next 14 days: earnings dates and session times published by Phoenix, the weekend window when Phoenix prices the market internally, and US CPI and FOMC releases. Distance to liquidation is compared with that asset's own history on the same kind of event (including past 2026 FOMC and CPI prints from Phoenix candles, 30m around the 8:30 CPI release so pre-release drift is not counted), stated plainly: "5 of 35 past weekends would reach it". Gap magnitude is treated as two-sided so a large past move in either direction still flags risk. With too little history, Gapguard says so and uses a stated guide move instead of guessing.
- **Before the trade.** [Markets](https://gapguard-vert.vercel.app/board) lists every Phoenix equity and commodity perp with its next earnings, worst past move, and the highest leverage at which no past event would have liquidated a fresh position. Each market page replays past events against a side and leverage you pick, `/check AVGO 10x long` gives the same answer in Telegram, and `GET /api/v1/risk?symbol=AVGO&leverage=10&side=long` exposes the same check as a one-call JSON API for wallet order tickets such as Solflare Perps.

### Protect

- **Fix now.** Cut size (reduce-only market order) or add collateral, built for the real position and simulated on mainnet before the trader signs. Every cut is served as a Solana Action (Blink) and paired with a Solflare mobile deep link, and browser signing relays through Gapguard's Helius RPC proxy rather than public RPC.
- **Autopilot.** The trader signs a reduce-only cut once. It is a durable-nonce transaction with a priority fee, so it stays valid until used or cancelled. About an hour before the event, Gapguard re-checks the position and sends the cut only if it is still at risk; otherwise it discards it. Cancelling advances the nonce on-chain, which invalidates the signature. The trader is told only once the cut is confirmed on-chain, or that it failed or is still unconfirmed. Gapguard never holds keys.
- **Side-aware macro hedge.** For FOMC and CPI catalysts, Gapguard shows live Kalshi implied odds in the position timeline and sizes the Kalshi contract that pays if the release surprises against this position: a hawkish Fed or hot CPI for longs, a dovish Fed or cool CPI for shorts. It is priced at the ask, sized to pay about the loss at liquidation, skips empty or wide books, and links to the matching Kalshi market. Under it, Gapguard shows how this asset actually moved on past releases that surprised in the hedged direction versus ones that came in as Kalshi priced, classifying each settled Kalshi event by its price an hour before the release. It is partial cover: a consensus print can still gap the perp, and the card shows by how much.
- **Alerts.** [@Gapguard_SOL_Bot](https://t.me/Gapguard_SOL_Bot) warns ahead of each event at a lead time the trader chooses, with "Review fix", "Open in Solflare", and "Sign cut in wallet" Blink buttons.

### Proof

- **Track record.** 48 hours before each event, Gapguard records its verdict on every known Phoenix trader position that faces it, including the ones it calls safe. Flagged positions that are later cut or closed before the event retain their pre-cut risk call so pre-event exits are counted honestly. After the event it compares the worst Phoenix mark with the liquidation price recorded beforehand and publishes the result, separating positions held into the event from ones cut or closed first, at [/record](https://gapguard-vert.vercel.app/record). Wallets are never shown.
- **Exchange view.** [/exchange](https://gapguard-vert.vercel.app/exchange) finds Phoenix traders from public fills (signers of taker transactions, read through Helius) and totals their open notional by upcoming catalyst and risk level. The page states how many known wallets each snapshot covered.

![Dashboard](docs/img/dashboard.png)

## Why Solana and Phoenix

Gapguard is built around three Solana-native primitives that make pre-gap protection work without custody or a custom smart contract:

1. **Solana Durable Nonces:** Autopilot stores a single user-signed reduce-only order pinned to a deterministic per-position nonce account. There is no vault, no session key, and no approval contract; the trader can revoke it in one on-chain nonce-advance transaction.
2. **Solana Actions (Blinks) and Solflare Perps:** Telegram gap warnings open directly into a signable reduce-only Blink or Solflare mobile deep link, and `GET /api/v1/risk` gives wallets like Solflare a drop-in pre-trade check for Phoenix perps.
3. **Phoenix Rise and Flight:** Phoenix lists 52 equity and 4 commodity perps with public earnings dates, calendars, and liquidation prices. Order fixes route through Phoenix Flight (2 bps builder fee verified on mainnet), aligning Gapguard's business model directly with rescue volume.

## Architecture

```
Browser (Next.js 15, Wallet Standard / Solflare / Phantom)
  /              hero, live evidence, fast trader demo, catalyst strip
  /w/[wallet]    streaming wallet scan, timeline + Kalshi odds, fixes + hedge calc, Autopilot
  /board         Markets pre-trade safe-leverage table
  /m/[symbol]    per-market historical move chart and leverage slider
  /replay        past earnings gaps vs. original position and each fix
  /record        public pre-event call record and post-event outcomes
  /exchange      book-wide Phoenix trader exposure by catalyst
      |
Next.js route handlers (Vercel Node runtime, Upstash Redis)
  /api/scan            streaming scanWallet: positions x catalysts x gap stats
  /api/fix             rebuild position server-side, build and simulate fix
  /api/tx/send,confirm Helius-backed RPC relay for wallet-signed transactions
  /api/autopilot/*     prepare durable-nonce tx, verify signature, cancel via nonce advance
  /api/actions/fix     Solana Actions (Blinks) GET/POST reduce-only cut
  /api/v1/risk         public pre-trade JSON risk check for wallet integrations
  /api/board, /api/market/[symbol], /api/replay, /api/catalysts, /api/macro-odds
  /api/record, /api/exchange
  /api/telegram        Telegram webhook handler (grammY)
  /api/cron/*          alerts, autopilot, record resolution, exchange scan
      |
src/lib
  phoenix/  Phoenix REST (trader state, markets, calendars, 1h candles), Nasdaq earnings, 2026 FOMC/CPI calendar
  risk/     liquidation math calibrated to Phoenix, per-side hit counts with two-sided danger bands, fix plans
  tx/       Rise SDK instructions, unsigned v0 + durable-nonce txs with priority fees, Flight wrapper, simulation
  kalshi.ts Kalshi FOMC/CPI implied odds and consensus/contested detection
  kalshi-history.ts settled Kalshi events classified as surprise or in line, paired with past moves
  record.ts pre-event verdict capture (preserving initial flagged calls across cuts) and mark resolution
  store/    async store interface with Upstash Redis (prod) and SQLite (local worker)
```

### Risk model

- Liquidation price comes from Phoenix when it reports one. Gapguard solves `C + q(P - E) = m|q|P` for the collateral `C` that reproduces Phoenix's number, then reuses it to project the liquidation price after a fix.
- Gap stats measure the signed mark move from the last price before each past window to the extreme inside it. Weekends and FOMC releases use Phoenix hourly candles; CPI releases, which land at 8:30 ET inside an hour, use 30m candles. Earnings use Phoenix candles where they exist and Nasdaq daily close-to-open gaps for older reports. Every sample keeps its source, and the market chart fades Nasdaq-sourced bars.
- Levels: danger when 25% or more of past moves reach liquidation on the adverse side, or distance is inside the 90th percentile unsigned move; watch when inside the largest unsigned past move. Gap magnitude is treated as two-sided so past moves in either direction count toward volatility bounds. Below 3 samples, Gapguard falls back to a stated guide (10% for earnings, the 1/max-leverage weekend price cap, 6% crypto or 3% equity moves for macro).

## Run it

```
npm install
cp .env.example .env.local      # set SOLANA_RPC_URL and TELEGRAM_BOT_TOKEN
npm run dev                     # web app on http://localhost:3000
npm run worker                  # Telegram bot and alert loop
npm test                        # 130 unit and scenario tests
```

Production runs on Vercel: the bot is a webhook (`/api/telegram`), state lives in Upstash Redis, and scheduled ticks trigger `/api/cron/alerts`, `/api/cron/autopilot`, `/api/cron/record`, and `/api/cron/exchange` (external cron recommended for reliable 5-10 minute execution, with GitHub Actions workflows as backup). See [docs/DEPLOY.md](docs/DEPLOY.md).

On Windows PowerShell use `npm.cmd run worker -- --once --dry-run` to pass flags through. `--once` runs a single scan tick, `--dry-run` prints alerts instead of sending them.

Useful scripts:

- `npx tsx scripts/smoke.ts <wallet>`: end-to-end scan in the terminal
- `npx tsx scripts/simulate-fix.ts`: build and simulate a reduce and an add-collateral fix
- `npm run fixtures`: refresh the Phoenix fixtures used by tests
- `npx tsx scripts/autopilot-probe.ts`: simulate a real trader's reduce-only cut inside a durable-nonce transaction

## Limits

- Hourly candles understate intra-hour extremes, so historical moves are slightly conservative.
- Phoenix equity markets are months old. Earnings history leans on Nasdaq's public endpoints, which are unofficial and can fail; Gapguard then uses Phoenix history only and says so.
- Macro releases measure historical 2026 FOMC and CPI windows from Phoenix candles where the listing existed, falling back to a stated guide move for newer listings with fewer than 3 macro samples. Kalshi odds provide event-consensus context and hedge sizing estimates; execution links out to Kalshi until on-chain DFlow settlement is added.
- "Safe leverage" on the board is historical: the highest leverage no past event would have liquidated. With fewer than three past events it is greyed out.
- Fix projections ignore fees and leverage tier changes after a cut.
- Reduce-only fixes are market orders with no price limit.
- Gapguard does not predict direction. It reports how often past moves of the same kind were large enough to liquidate the position.

## Threat model

- **No custody.** Gapguard never holds keys or funds. Every fix is a transaction the trader reviews and signs in their own wallet. There is no session key.
- **Autopilot.** The stored transaction can do exactly one thing: the reduce-only cut the trader signed, on the position's own nonce account (derived from the wallet with a fixed seed). The server accepts it only if its message is byte-identical to the one it built and the signature verifies. Its reduce order is limited to the liquidation price, so a thin book cannot fill it past the point the cut was meant to avoid. It is sent with preflight on, deleted once sent or stood down, and the trader can invalidate it at any time by advancing the nonce.
- **Server-side rebuild.** `/api/fix` reloads the position from Phoenix and matches the requested plan against a fresh scan, so a tampered client cannot request a different size or market. Orders are reduce-only, which the Phoenix program enforces.
- **Simulation first.** Every fix is simulated on mainnet before signing, and the result is shown in plain language.
- **Bot data.** The bot stores Telegram chat IDs, public wallet addresses, lead times and sent-alert records. Nothing secret. The bot token lives only in the server environment and is scrubbed from logs.
- **Third-party data.** Phoenix and Nasdaq responses are treated as untrusted input: validated, cached, and failures degrade to "not enough history" rather than a false "safe".

## Built during the hackathon

Everything in this repository was written between Dec 3 and Dec 8, 2026 for the Solana Perps and Prediction Markets hackathon. Mainnet RPC for fix simulation, durable-nonce Autopilot, and relayed wallet transactions is provided by Helius (Developer plan). Open-source dependencies: Phoenix Rise SDK (`@ellipsis-labs/rise`), Next.js, Solana wallet adapter, grammY, and better-sqlite3.

## Next

- On-chain macro hedge execution via DFlow prediction market routing directly inside the Fix panel.
- Native Solflare Perps order-ticket integration using `GET /api/v1/risk`.
