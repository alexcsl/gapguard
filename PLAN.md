# Gapguard: PLAN

## Problem and user

Phoenix lists 52 equity and 4 commodity perps that trade around the clock while the underlying market sleeps. Prices jump at earnings, at the weekend reopen and on macro prints, and a gap goes straight through stop-losses and liquidation prices. This week alone, CRDO, MRVL, SNOW and CRM moved 9 to 16% within hours of earnings on Phoenix, more than enough to liquidate a 10x position on the wrong side. Existing tools (stop-losses, liquidation alerts) react after price moves, which is too late in a gap.

Target user: a Phoenix or Solflare trader holding leveraged equity, commodity or pre-IPO perps across a scheduled catalyst.

Gapguard warns the trader before the catalyst, shows how likely the gap is to liquidate them using that asset's own history, and lets them fix it with one signed transaction (add margin, cut size, or hedge with a Kalshi contract via DFlow).

Business model: rescue and hedge orders route through Phoenix Flight with a builder fee. Later: paid tier for portfolio-wide automation, API for wallets (Solflare).

## MVP (ship by Dec 7, 23:59 WIB)

1. Wallet connect (read-only), load Phoenix positions and margin.
2. Catalyst engine: for each position, the next events from Phoenix metadata (earnings with amc/bmo, weekend INTERNAL window, session transitions) plus a static macro calendar (CPI, FOMC).
3. Gap risk: liquidation price, distance to liquidation, historical move distribution for that asset over the same catalyst type, and "X of N past events would have liquidated this position".
4. Pre-catalyst alert via Telegram: sent at a user-chosen lead time (default 2h before earnings close or weekend INTERNAL start).
5. One-tap fix: prefilled, user-signed transaction to reduce size (reduce-only market order) or add collateral, routed through Flight.
6. Dashboard: positions table sorted by next-catalyst risk, catalyst timeline, fix panel.
7. Replay mode: load a historical event (CRM 2 Dec) against a simulated position so the demo works without waiting for a live gap.

## Stretch (in order, only after MVP is polished)

1. Gap markets on PREDICT pm-AMM ("Will AVGO move more than 10% after earnings?") as the hedge instrument, targeting the $1,000 Spark bounty. Go/no-go on Dec 6.
2. Fallback hedge if pm-AMM is skipped: Kalshi event market via DFlow, suggestion first, execution second.
3. Public "Gap board": every Phoenix equity's next catalyst and historical gap size, no wallet needed (distribution and SEO).
4. Solflare deep link or in-wallet entry point.

## Cut lines

- Dec 5 night: if trader-state reads fail on a real wallet, switch to pasting a wallet address and reading public routes only.
- Dec 6 night: if Flight order wrapping fails, ship the fix transaction without the builder fee and keep Flight in the README roadmap.
- Dec 7: no new features. Polish, video, submit.

## Decisions (2026-12-03)

- Stack: one TypeScript repo. Next.js with Solana wallet adapter, Node worker, grammY for Telegram, SQLite. Vercel for web, Railway or Fly for the worker.
- Testing: no test funds. Positions are read from public wallets (any address can be watched). Fix transactions are built for the real position and run through mainnet `simulateTransaction` (sigVerify off), and the UI shows the simulated result. Signing stays available for users with funds. Flight registration waits until someone can pay the rent; until then the fix is built without the builder wrapper and the Flight config is behind an env var.
- Dev fixture wallet: `BdHBxJjFrR8Ra6wQfp3P5VyinXm7u2EcJ1CRwtN38BBA` (a market maker with ORCL, AVGO, NVDA and other equity positions). Find retail wallets once the Helius key is in.
- RPC: claim Helius Developer plan (message @bradyowen on Telegram) on Dec 4.
- No user interviews available. Demand evidence comes from Phoenix's own data (post-earnings moves) and public liquidation events.

## Architecture

```
Browser (Next.js + wallet adapter)
  -> /api routes (server) -> Phoenix REST (markets, candles, trader state, stats)
  -> builds unsigned tx via @ellipsis-labs/rise (+ Flight) -> wallet signs -> Solana RPC (Helius)

Worker (Node, same repo)
  -> every 5 min: for each subscribed wallet, load positions, compute catalysts and risk
  -> when an alert window opens: send Telegram message with deep link to the fix panel
  -> Phoenix WebSocket markPrice for live distance updates

Store: SQLite (or Postgres) with subscriptions(wallet, telegram_chat_id, lead_time, thresholds) and alerts_sent
```

## Shared interfaces (fixed before agents start)

```ts
type AssetClass = "equities" | "commodities" | "crypto" | "fx" | "preipo";

interface Position {
  wallet: string; symbol: string; assetClass: AssetClass;
  size: number;            // signed, base units
  entryPrice: number; markPrice: number;
  collateral: number;      // USDC attributed to this position (isolated) or account
  leverage: number; maxLeverage: number;
  maintenanceFactor: number;
  liquidationPrice: number | null;
}

type CatalystKind = "earnings" | "weekend" | "session_open" | "macro";
interface Catalyst {
  symbol: string; kind: CatalystKind;
  startsAt: string; endsAt: string;   // ISO UTC, window during which the gap can happen
  label: string;                      // "AVGO earnings, after close"
  source: "phoenix_metadata" | "phoenix_calendar" | "macro_static";
}

interface GapStats {
  symbol: string; kind: CatalystKind;
  samples: number;                    // past events used
  moves: number[];                    // signed fractional mark moves per event
  p50: number; p90: number; max: number;
}

interface RiskAssessment {
  position: Position; catalyst: Catalyst; stats: GapStats;
  distanceToLiq: number;              // fraction, signed toward loss
  historicalHitRate: number | null;   // share of past moves that reach liquidation; null if samples < 3
  level: "safe" | "watch" | "danger";
  reasons: string[];
}

interface FixOption {
  kind: "reduce" | "add_collateral" | "hedge";
  description: string;                // "Cut size 50%: liquidation moves to -19.4%"
  newDistanceToLiq: number;
  newHitRate: number | null;
  buildTx(): Promise<string>;         // base64 unsigned transaction
}

// module functions
loadPositions(wallet: string): Promise<Position[]>
loadCatalysts(symbol: string, horizonDays: number): Promise<Catalyst[]>
loadGapStats(symbol: string, kind: CatalystKind): Promise<GapStats>
assessRisk(p: Position, c: Catalyst, s: GapStats): RiskAssessment
fixOptions(a: RiskAssessment): FixOption[]
sendAlert(chatId: string, a: RiskAssessment, link: string): Promise<void>
```

Rule: when samples < 3, say "not enough history" and show the general bound (the INTERNAL price cap and max leverage) instead of a hit rate.

## Parallel agent split

| Agent | Module | Depends on |
|---|---|---|
| A | `phoenix/` data layer: positions, markets, calendars, candles, caching | interfaces only |
| B | `risk/`: liquidation math, gap stats, assessRisk, fixOptions math, unit tests | interfaces only |
| C | `tx/`: reduce-only, add collateral, Flight wrapping, simulation | A (market metadata) |
| D | `alerts/`: worker loop, Telegram bot (subscribe, alert, mute), store | A, B |
| E | `web/`: dashboard, catalyst timeline, fix panel, replay mode | all, mocks first |

Each agent works against mocks of the interfaces until integration on Dec 5 evening.

## Schedule

| Day (WIB) | Work | Done means |
|---|---|---|
| Dec 3 | Facts, feasibility, plan, repo, interfaces, mocks | `npm run dev` shows a stub page; interfaces committed |
| Dec 4 | A, B, C, E in parallel | Risk unit tests pass on CRM/CRDO data; positions load for a real wallet |
| Dec 5 | D starts; integrate A+B+E; open a small real equity position to test | Dashboard shows a real position with next catalyst and hit rate |
| Dec 6 | Fix transactions live, Flight, Telegram alerts end to end, capture the weekend INTERNAL window | Alert received on phone; reduce-only tx confirmed on mainnet |
| Dec 7 | Replay mode, polish, README, record video | Video under 3 min, repo public, live URL |
| Dec 8 | Buffer only. Submit by 20:00 WIB Dec 8 (08:00 ET) | Submission page shows all links |

## Test plan

- Unit: liquidation price against the docs worked example; gap stats on fixed candle fixtures; hit-rate edge cases (zero samples, long vs short, isolated vs cross).
- Scenario: replay CRM 2 Dec, CRDO 1 Dec, SNOW 2 Dec (short side), one weekend INTERNAL window.
- Live: one small mainnet position through the full flow (alert, fix, confirmation).
- Manual demo script below, run twice before recording.

## Risk register

| Risk | Mitigation |
|---|---|
| Reduce-only or collateral builders differ from docs | Verify on Dec 4 morning with a $10 position; fall back to closing via plain opposite market order with size cap |
| Short history (Phoenix equity markets are months old) | Show sample count; below 3 samples, fall back to bounds; disclose in README |
| Liquidation estimate differs from Phoenix's | Show Phoenix's own estimate when the API returns one; label ours as estimate |
| Flight beta issues | Cut line on Dec 6 |
| Key handling | No custody, no session keys; every action is user-signed; Telegram bot holds only chat IDs and public wallet addresses |
| Demo depends on a live gap | Replay mode is in MVP scope |

## Demo script (under 3 min)

Revised Dec 4. No test funds: fixes are shown as mainnet simulations and a Blink, not a signed trade.

1. 0:00 Problem. Home page evidence: CRDO, MRVL, SNOW, CRM moved 9 to 13% on Phoenix within hours of earnings. At 10x a 5% move liquidates.
2. 0:20 Before the trade. Gap board, then /m/AVGO: slide to 10x long, "3 of 4 past earnings would have liquidated it", safe 4.5x. AVGO reports Dec 9.
3. 0:45 Replay CRM Dec 2: the 10x long is liquidated, the cut survives.
4. 1:05 Open positions. Paste a live trader wallet; danger rows on top with catalyst, odds and Kalshi odds for FOMC/CPI.
5. 1:35 Fix. Simulate "Cut size" on mainnet (Helius), then open the same fix as a Blink to sign from Solflare.
6. 1:55 Telegram. /check AVGO 10x long, /watch a wallet, an alert with "Review fix" and "Sign cut in wallet".
7. 2:20 Exchange view: $402K of trader notional faces FOMC and CPI, 39% at danger or watch. Useful to Phoenix itself.
8. 2:40 Why Solana and Phoenix, business model (Flight builder fee on every fix, 2 bps verified), next: hedge with Kalshi via DFlow.

## Submission checklist

- [ ] Public GitHub repo, README with setup, architecture, limits, threat model
- [ ] Demo video under 3 min
- [x] Live URL: https://gapguard-vert.vercel.app
- [ ] Mention Helius in the submission (server RPC for fix simulation)
- [ ] State what was built during the hackathon
- [ ] Submitted before Dec 8 20:00 WIB
