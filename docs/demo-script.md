# Demo recording script

Target length: about 3 minutes. Record in a desktop browser at 1440px wide with dark mode on.

## Before you record

1. **Pick the wallet to show.** The best take uses your own wallet with a small risky position, because then you can sign a real cut on camera. Open about $20 of AVGO (or NVDA) long at 10x on Phoenix from your test wallet. It faces FOMC on Dec 9, AVGO earnings the same day and CPI on Dec 10, so it shows as danger with the Kalshi hedge card.
   If you do not fund one, use a live trader that currently has a danger row. Positions change hourly, so open the wallet first and check it has a red row. As of Dec 5 these had one: `GJgwbyn1KqzzraMFYWCiXKjC6hoTAnvU2bE2XKWMwD36` (SKHY long, Fed; this is the homepage "Try a live trader" link), `27dXTu5QFzoJpCW6P4bJFa7jpgsQdak7JRohgWp5PTTA` (NVDA long, FOMC), `5xd9R93vWirYt3NjgWgmsesNwQNH26dHDwkRUqp6hS8U` (MSTR long, weekend), `FgPkyoZoiy1Y8caAEJybqcTTubRou8v7t7XdmkjmD2AS` (GOLD short, macro).
2. **Warm the pages.** Load each tab once a minute before recording so market history is cached and every scan answers in seconds:
   1. https://gapguard-vert.vercel.app
   2. https://gapguard-vert.vercel.app/m/AVGO
   3. https://gapguard-vert.vercel.app/w/YOUR_WALLET
   4. https://gapguard-vert.vercel.app/record
   5. https://gapguard-vert.vercel.app/exchange
3. Check the numbers on screen against the lines below and say what the screen shows if they differ.
## 1. The problem (0:00 to 0:25), tab 1, top of the home page

Show the headline, then scroll slowly to the "This week on Phoenix" table.

> Phoenix stock perps trade 24/7, but the stock market doesn't. When a company reports earnings or the market reopens on Monday, the price jumps in one move. This week CRM fell 13% on Phoenix within an hour of its report. A stop-loss can't fill inside a gap, so a 10x trader on the wrong side is liquidated before anything can react. Gapguard cuts the position before the gap opens.

## 2. Check a wallet (0:25 to 1:10), tab 3

Expand the danger row.

> This is a live Phoenix position. Gapguard tests it against everything coming up: earnings, the weekend close, the Fed decision and the CPI print, each measured from this asset's own past moves. It doesn't just say "risky". It shows how many past events moved far enough to reach this liquidation price, and for the Fed and CPI it puts live Kalshi odds right in the timeline.

Point at the Recommended cut and click Simulate.

> The fix is a reduce-only Phoenix order built for this exact position. Here it is simulated on mainnet before anything is signed.

If this is your wallet, click "Sign in wallet", approve, and show the Solscan link (about 10 seconds):

> Signed, sent through Phoenix Flight, confirmed on mainnet. Every rescue order earns a 2 bps builder fee, which is the business model.

## 3. The prediction-market hedge (1:10 to 1:30), same panel, Kalshi card

> Cutting is one answer. The other is to hedge the event itself. A long is hurt by a hawkish Fed, so Gapguard sizes the Kalshi contract that pays if the Fed surprises hawkish, priced at the live ask. Kalshi gives that about this much chance. If it happens, the hedge pays roughly the loss at liquidation. If the print is in line, you lose the premium and the gap risk is still there, so the card says so. Underneath, it shows the evidence: Gapguard classifies every settled Kalshi Fed market by its price an hour before the decision, and lines that up with how this asset moved. Read the line on screen.

## 4. Autopilot (1:30 to 1:55), same page, Autopilot card

> Most of these gaps happen while traders sleep. With Autopilot you sign the cut once, now, as a Solana durable-nonce transaction: no vault, no session key, no custom contract. An hour before the event Gapguard checks again. If the position is still at risk it sends your signed cut. If you closed it, changed its size, or the risk went away, it stands down. Cancel any time by advancing the nonce on-chain.

If this is your wallet, click "Turn on Autopilot" and sign. Say "armed", not "executed": the first window it can fire in is an hour before FOMC on Dec 9.
## 5. Before the trade and wallet API (1:55 to 2:15), tab 2 (/m/AVGO)

Set side to Long and leverage to 10x.

> Before you open a position you can check any market. On Wednesday AVGO has the Fed at 2pm and earnings at 4pm Eastern. At 10x long, 3 of its last 4 reports would have liquidated you, and the highest leverage that survived all four is shown right here. The same check is one call to our public `/api/v1/risk` endpoint, so a wallet like Solflare can show it on the order ticket, and it runs in Telegram with `/check AVGO 10x long`.

Skip the Telegram switch unless you have spare time; a 3 second cut-in is enough.

## 6. Proof (2:15 to 2:40), tab 4 (/record)

Show the Weekend market close card with its danger rows.

> A risk tool is only useful if it's right, so Gapguard keeps a public record. Before this weekend's close it locked in a call on every known Phoenix position facing it, safe calls included so misses show up too. Flagged positions that traders cut before the close stay tracked as pre-event exits. On Monday, after the reopen, each call is checked against the worst Phoenix mark, and positions that were cut first are counted separately from ones held into it.

Results post on Monday Dec 7 at 04:00 UTC (11:00 WIB). Re-record only this segment after that and splice it in:

> Here are the results from this weekend's reopen: X of Y danger calls went through their liquidation price, and Z of the safe ones did. Read the grey line too if it shows: it says how many flagged traders cut before the close.

## 7. For Phoenix and Solflare (2:40 to 2:55), tab 5 (/exchange)

Read the live numbers on `/exchange`, including how many known wallets the snapshot scanned.

> The same engine runs across the exchange. From public fills, Gapguard finds active Phoenix traders and totals their open notional facing each upcoming weekend, earnings, FOMC, and CPI window. That's liquidation exposure Phoenix can see coming, and every rescue order routed through Phoenix Flight earns a 2 bps builder fee.

## 8. Close (2:55 to 3:00), tab 1

> Gapguard: see the gap coming, cut or hedge before it opens. Live on Solana mainnet for Phoenix traders today.
