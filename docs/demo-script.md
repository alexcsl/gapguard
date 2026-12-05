# Demo recording script

Target length: about 3 minutes. Record in a desktop browser at 1440px wide with dark mode on. Open these tabs before you start:

1. https://gapguard-vert.vercel.app
2. https://gapguard-vert.vercel.app/m/AVGO
3. https://gapguard-vert.vercel.app/record
4. https://gapguard-vert.vercel.app/exchange
5. Telegram with @Gapguard_SOL_Bot open

Reload each tab right before recording so the numbers are fresh. Check the numbers on screen against the lines below and say what the screen shows if they differ.

## 1. The problem (0:00 to 0:25), tab 1, top of the home page

Show the headline, then scroll slowly to the "This week on Phoenix" table.

> Phoenix stock perps trade 24/7, but the stock market doesn't. When a company reports earnings or the market reopens on Monday, the price jumps in one move. This week CRM fell 13% on Phoenix within an hour of its report. A stop-loss can't fill inside a gap, so a 10x trader on the wrong side is liquidated before anything can react. Gapguard cuts the position before the gap opens.

## 2. Check a wallet (0:25 to 1:05), tab 1

Click "Try a live trader (8 equity & commodity positions)" so the scan finishes in a few seconds with real positions instead of dust. Expand the top danger row.

> This is a real Phoenix trader. Gapguard reads every open position and tests it against what's coming: earnings, the weekend close, CPI and FOMC, all measured from Phoenix's own historical candles. For this position it doesn't just say "risky". It shows how many past events moved far enough to reach this liquidation price, and for macro catalysts it surfaces live Kalshi implied odds right in the timeline.

Point at the history line, then at the Fix panel (the Recommended cut, the Kalshi macro hedge card if FOMC/CPI is shown, and the Blink / Open in Solflare links). Other cuts and the margin option sit under More options.

> Below that it gives the fix: cut this much and the liquidation price moves outside past moves, or, for a Fed or CPI print, hedge on Kalshi: a long buys the hawkish or hot outcome, a short the dovish or cool one, sized to pay about the loss at liquidation. The cut is a reduce-only Phoenix order built for this position, simulated on mainnet via Helius before you sign, and opens directly as a Blink or inside Solflare.

## 3. Autopilot (1:05 to 1:35), same page, scroll to the Autopilot card

> Most of these gaps happen while traders sleep. With Autopilot, you sign the cut once, now. It's a Solana durable-nonce transaction, so there's no vault, no session key, and no custom contract. An hour before the event, Gapguard checks the position again. If it's still at risk, it sends your signed cut. If you've already closed it or the risk went away, it stands down. You can cancel at any time by advancing the nonce on-chain. Gapguard never holds your keys.

If you ran a self-funded mainnet Autopilot cut before recording, briefly show the Solscan transaction tab here (5 to 10 seconds):

> Here is an Autopilot cut confirmed on Solana mainnet, routed through Phoenix Flight.

Do not click "Turn on Autopilot" during recording unless you are connected with your own wallet that has a Phoenix position.

## 4. Before the trade and wallet API (1:35 to 2:00), tab 2 (/m/AVGO)

Set side to Long and leverage to 10x.

> Before you open a position, you can check any market. AVGO reports next week. At 10x long, 3 of its last 4 reports on Phoenix would have liquidated you, and the highest leverage that survived all four is shown right here. The same check runs in Telegram with `/check AVGO 10x long`, and via our public `/api/v1/risk` endpoint that wallets like Solflare Perps can drop straight into their order ticket.

Switch to Telegram and send `/check AVGO 10x long`.

## 5. Proof (2:00 to 2:35), tab 3 (/record)

Show the Weekend market close card with its danger rows.

> A risk tool is only useful if it's right, so Gapguard keeps a public record. Before this weekend's close it locked in a call on every known Phoenix position facing it, safe calls included so misses show up too. Flagged positions that traders cut before the close stay tracked as pre-event exits. On Monday, after the reopen, each call is checked against the worst Phoenix mark.

On Monday after the results are in, record this segment again:

> Here are the results from this weekend's reopen: X of Y danger calls went through their liquidation price, and Z of the safe ones did.

## 6. For Phoenix and Solflare (2:35 to 2:55), tab 4 (/exchange)

Read the live numbers displayed on `/exchange` (active trader count, open notional, danger/watch total).

> The same engine runs across the entire exchange. From public fills, Gapguard tracks active Phoenix traders and totals their open notional facing each upcoming weekend, earnings, FOMC, and CPI window. That's liquidation exposure Phoenix can see coming, and every rescue order routed through Phoenix Flight earns a 2 bps builder fee.

## 7. Close (2:55 to 3:00), tab 1

> Gapguard: built on Solana durable nonces, Blinks, Phoenix Flight, and Kalshi odds for Phoenix and Solflare Perps traders. Live on mainnet now.
