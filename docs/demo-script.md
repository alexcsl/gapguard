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

Click "No Phoenix wallet? Try a live one". Wait for the scan to finish. Expand the top danger row (WTIOIL or whichever is first).

> This is a real Phoenix trader. Gapguard reads every open position and tests it against what's coming: earnings, the weekend close, CPI and FOMC. For this position it doesn't just say "risky". It says how many past weekends on this exact market moved far enough to reach this liquidation price.

Point at the "X of Y past weekends" line, then at the cut options.

> Below that it gives the fix: cut this much and the liquidation price moves outside every past move. The cut is a reduce-only Phoenix order, built for this position and simulated on mainnet before you sign. It also works as a Blink in Solflare or Phantom.

## 3. Autopilot (1:05 to 1:35), same page, scroll to the Autopilot card

> Most of these gaps happen while traders sleep. With Autopilot, you sign the cut once, now. It's a durable-nonce transaction, so it stays valid until it's used. An hour before the event, Gapguard checks the position again. If it's still at risk, it sends your signed cut. If you've already closed it or the risk went away, it does nothing. You can cancel at any time, which invalidates the signature on-chain. Gapguard never holds your keys.

Do not click "Turn on Autopilot" unless you are connected with your own wallet that has a Phoenix position.

## 4. Before the trade (1:35 to 2:00), tab 2 (/m/AVGO)

Set side to Long and leverage to 10x.

> Before you open a position, you can check the market. AVGO reports next week. At 10x long, 3 of its last 4 reports on Phoenix would have liquidated you. The highest leverage that survived all four is shown right here.

Switch to Telegram and send `/check AVGO 10x long`.

> The same answer is one message away in Telegram, and the bot alerts you before each event with a button to sign the cut.

## 5. Proof (2:00 to 2:35), tab 3 (/record)

Show the Weekend market close card with its danger rows.

> A risk tool is only useful if it's right, so Gapguard keeps a public record. Before this weekend's close it locked in a call on every known Phoenix position facing it: 7 danger, 5 watch and 77 safe across the two closes. The calls can't be edited. On Monday, after the reopen, each one is checked against the worst Phoenix mark. The safe calls are tracked too, so misses show up.

On Monday after the results are in, record this segment again:

> Here are the results: X of Y danger calls went through their liquidation price, and Z of the safe ones did.

## 6. For Phoenix itself (2:35 to 2:55), tab 4 (/exchange)

> The same engine runs across the exchange. From public fills, Gapguard found about 100 active traders with $1.4M of open positions, and around $200K of it sits inside the range of past moves for the next event. That's liquidations Phoenix can see coming, and every cut routed through Phoenix Flight earns a builder fee.

## 7. Close (2:55 to 3:00), tab 1

> Gapguard: check your positions, protect them before the gap, and see the record. It's live on mainnet now.
