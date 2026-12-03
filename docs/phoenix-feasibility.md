# Phoenix feasibility (Gapguard)

Checked 2026-12-03 against the live API and docs.

## Verdict: full MVP feasible

All read paths needed for the MVP are public and were called successfully. Transaction building exists in the TS SDK. Open items are listed at the end.

## Proven against live data

Base URL: `https://perp-api.phoenix.trade` (no auth for market data).

| Need | Endpoint | Result |
|---|---|---|
| Market list, leverage tiers, fees, risk factors | `GET /v1/view/exchange/markets` | 115 markets: 52 equities, 4 commodities, 3 FX, rest crypto |
| Earnings dates | same, `metadata.earningsDatesV2` (`{date, time: amc/bmo}`) | Present for equities |
| Trading sessions | `metadata.calendar.calendarUri` -> `https://phoenixcdn.trade/calendars/us_equities_extended.json`, plus `nextMarketTransitionUtc` | Weekly schedule with CASH_SESSION, PRE/POST_MARKET, OVERNIGHT, INTERNAL. Commodities use `cme_commodities` |
| Price history | `GET /v1/candles_v2/{symbol}?timeframe=1h&from=&to=&limit=` | Mark and trade OHLC, volume |
| Live stats | `GET /v1/market/{symbol}/stats/latest` | mark, oracle, OI, funding |

Equity markets use an extended calendar (24/5 with overnight sessions). INTERNAL pricing, where no external price exists, runs Fri 20:00 ET to Sun 20:00 ET. During INTERNAL periods the mark is capped at 1/maxLeverage from the last external price (5% at 20x). The external price snaps back when the overnight session opens.

## Evidence from Phoenix this week (mark price, first 20h after the earnings close)

| Symbol | Earnings | Worst move | Max leverage |
|---|---|---|---|
| CRDO | 2026-12-01 amc | -13.0% from the close (-16.0% from 15:00 ET) | 10x |
| MRVL | 2026-12-01 amc | -9.4% | 10x |
| SNOW | 2026-12-02 amc | +13.0% (shorts hit) | 10x |
| CRM | 2026-12-02 amc | -13.0% (in one hour) | 10x |

Maintenance margin is 50% of initial margin in the default risk factors, so a max-leverage position at 10x is liquidatable after roughly a 5% adverse move. All four events exceeded that for one side of the book.

Upcoming catalysts during judging: AVGO 2026-12-09 amc, ORCL 2026-12-14 amc, and the weekend of 5 to 6 Dec.

## SDK (TypeScript)

- Package: `@ellipsis-labs/rise`. Client: `createPhoenixClient({ apiUrl, rpcUrl, flight })`.
- Trader state: `client.api.traders().getTraderStateSnapshot(authority, { traderPdaIndex })`.
- Candles: `client.api.candles().getCandlesV2(symbol, { timeframe, from, to, limit })`.
- WebSocket: `wss://perp-api.phoenix.trade/v1/ws`, channels include `markPrice`, `traderState`, `fundingRate`.
- Orders: `client.orderPackets.buildMarketOrderPacket(...)` then `client.ixs.placeMarketOrder(...)`.
- Deposit: `buildDepositFlow`.
- Liquidation history: `GET /v1/users/{user_pubkey}/liquidation-history`.

## Liquidation math (from docs)

Solve for P: `C + U_other + q(P - P_entry) = M_other + f_maint * |q| * P / L`
where C is collateral, q is signed size, L is the active leverage tier and f_maint is the maintenance factor. Phoenix calls it an estimate. Effective collateral includes discounted SOL/cbBTC (80%) and unsettled funding.

## Flight (builder fees)

- Config: `flight: { builderAuthority, builderPdaIndex, builderSubaccountIndex }`; order instructions are wrapped automatically.
- Register: `flight.buildRegisterBuilderIx({ ..., feeBps })` or https://flight.phoenix.trade. Use a fresh wallet.
- Fee applies on top of base fees; market orders pay immediately, resting fills settle T+1.
- Beta. Fee cap not documented.

## Open items (verify on day 1)

1. Reduce-only flag name for market orders. UNVERIFIED.
2. Exact deposit / add-collateral builder for isolated positions. UNVERIFIED.
3. Trader state on a real wallet with an open equity position (needs a funded test wallet). UNVERIFIED.
4. Devnet: none found. Demo uses mainnet with a small position, plus a replay mode on historical candles.
5. Rate limits: none published; SDK backs off on 429.
6. DFlow prediction markets API access (key, Kalshi market search, order building) for the hedge step. UNVERIFIED.
7. Flight fee cap and onboarding allowance. UNVERIFIED.
