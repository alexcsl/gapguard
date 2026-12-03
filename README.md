# Gapguard

Gap-risk protection for Phoenix equity, commodity and pre-IPO perps. Gapguard warns traders before earnings, weekends and macro events that can gap a position through its liquidation price, and offers a one-tap fix.

Built for the Solana Perps and Prediction Markets hackathon (Dec 2026). See [PLAN.md](PLAN.md).

## Setup

```
npm install
cp .env.example .env.local
npm run fixtures
npm run dev
```

## Scripts

- `npm run dev`: web app
- `npm run worker`: alert worker and Telegram bot
- `npm test`: unit and scenario tests
- `npm run fixtures`: refresh Phoenix fixtures used by tests
