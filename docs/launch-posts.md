# Launch posts (drafts)

Numbers checked Dec 4. Recheck the AVGO and exchange figures right before posting; they change with every report and every hour.

## X: main post

AVGO reports Wednesday after the close.

A 10x AVGO long would have been liquidated by 3 of its last 4 earnings reports, measured on Phoenix marks and Nasdaq daily gaps. The highest leverage that survived all four: 4.5x.

I built Gapguard to check this for every Phoenix stock perp before you trade:
https://gapguard-vert.vercel.app/m/AVGO

## X: reply 1 (the problem)

Phoenix equity perps trade 24/7 while the stock market sleeps. Earnings and the Monday reopen land as a gap, and a gap jumps straight past stop-losses and liquidation prices.

This week CRDO, MRVL, SNOW and CRM moved 9 to 13% on Phoenix within hours of reporting.

## X: reply 2 (what it does)

- Check: paste a wallet, and each position is tested against its next earnings, weekend close, CPI and FOMC
- Protect: cut now in one signed transaction, or turn on Autopilot. You sign the cut once, and it is sent an hour before the event only if you are still at risk
- Proof: every call is recorded before the event and checked after it, in public: gapguard-vert.vercel.app/record

## X: reply 3 (exchange view)

*(Replace `<TRADERS>`, `<NOTIONAL>`, and `<AT_RISK>` with the live figures on /exchange right before posting.)*

I found `<TRADERS>` active Phoenix traders from public fills holding `<NOTIONAL>` of open notional into the weekend close, FOMC, and CPI, with `<AT_RISK>` sitting inside the range of past catalyst moves.
https://gapguard-vert.vercel.app/exchange

Built for the Solana Perps and Prediction Markets hackathon. Feedback welcome, especially from people trading stock perps on Phoenix or Solflare.

## X: Monday Dec 7 follow-up (track record results)

*(Post after Monday's reopen resolves /record. Replace placeholders with the live numbers on /record.)*

Before Friday's close, Gapguard locked in public risk calls on `<TOTAL>` Phoenix equity and commodity positions: `<DANGER>` danger, `<WATCH>` watch, `<SAFE>` safe.

After Monday's reopen:
- `<DANGER_HIT>` of `<DANGER>` danger calls went through their liquidation price (`<EXITED>` traders cut or closed beforehand)
- `<SAFE_HIT>` of `<SAFE>` safe calls did

Full public record: https://gapguard-vert.vercel.app/record

Next up: AVGO earnings (Dec 9) and FOMC / CPI next week. Check your wallet before the gap: https://gapguard-vert.vercel.app

## Phoenix Discord (#general or #feedback)

Hi all. I built a free tool for Phoenix stock and commodity perps: it warns you before earnings, weekend closes and CPI/FOMC when the usual gap would go through your liquidation price.

- Before a trade: https://gapguard-vert.vercel.app/board (or /check AVGO 10x long in the bot)
- For open positions: paste your wallet at https://gapguard-vert.vercel.app (read only, nothing to sign)
- Alerts: https://t.me/Gapguard_SOL_Bot, /watch <wallet>

Example: a 10x AVGO long would have been liquidated by 3 of the last 4 earnings reports. AVGO reports Dec 9.

It's built on Phoenix's public API and the Rise SDK, and fixes route through Flight. I'd love to hear what's wrong or missing.

## Telegram / Solana trader groups (short)

AVGO earnings on Dec 9: 10x longs would have been liquidated by 3 of its last 4 reports. Check any stock perp before you trade: /check AVGO 10x long in t.me/Gapguard_SOL_Bot, or https://gapguard-vert.vercel.app/board
