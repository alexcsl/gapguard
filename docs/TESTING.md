# Manual test checklist

Run `npm run dev` (web) and, in a second terminal, `npm.cmd run worker` (bot). Mark each item and note anything odd.

## Web (http://localhost:3000)

- [ ] Home loads; evidence table shows CRDO -13.0%, MRVL -9.4%, SNOW +13.0%, CRM -13.0%.
- [ ] Upcoming catalysts strip scrolls sideways and shows countdowns.
- [ ] Paste `BdHBxJjFrR8Ra6wQfp3P5VyinXm7u2EcJ1CRwtN38BBA` and press Check positions. Progress bar appears, rows stream in, finishes in under about a minute.
- [ ] Danger rows are on top. Open one: reasons, catalyst timeline, fix cards.
- [ ] Press Simulate on a "Cut size" fix. Expect "Simulation passed" with compute units. If it says the position changed, press Rescan (this wallet is a market maker and trades constantly).
- [ ] Press Simulate on an "Add USDC" fix. Expect a plain-English failure ("Not enough USDC in the wallet") or a pass for isolated positions.
- [ ] Connect Solflare with the Select Wallet button. Your own wallet should show "no Phoenix account" or your positions.
- [ ] Replay page: each of the 4 events plays; the original is liquidated and fixes survive. `/replay?at=end` opens on the finished event.
- [ ] Theme toggle switches to light mode and back; text stays readable.
- [ ] Phone: open the LAN URL printed by `npm run dev` on your phone and repeat the dashboard check.

## Telegram (@Gapguard_SOL_Bot)

- [ ] `/start` replies with a short explanation.
- [ ] `/watch BdHBxJjFrR8Ra6wQfp3P5VyinXm7u2EcJ1CRwtN38BBA` replies "Checking..." then a summary with the riskiest position.
- [ ] `/status` shows the current summary.
- [ ] `/lead 2880` (48h, the maximum) makes the next weekend fall inside the alert window; within 5 minutes an alert should arrive for any watch or danger position. Then set `/lead 120` back.
- [ ] Press "Mute this event" on an alert; the same alert does not repeat.
- [ ] `/unwatch` removes the wallet.

## Report back

Anything confusing in the wording, anything slow, anything that errors. Screenshots help.
