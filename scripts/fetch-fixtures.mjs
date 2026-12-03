import { mkdir, writeFile } from "node:fs/promises";

const API = "https://perp-api.phoenix.trade";
const OUT = new URL("../fixtures/", import.meta.url);
const DEMO_WALLET = "BdHBxJjFrR8Ra6wQfp3P5VyinXm7u2EcJ1CRwtN38BBA";

const events = [
  ["CRDO", "2026-12-01"],
  ["MRVL", "2026-12-01"],
  ["SNOW", "2026-12-02"],
  ["CRM", "2026-12-02"],
];

const get = async (path) => {
  const r = await fetch(`${API}${path}`);
  if (!r.ok) throw new Error(`${path} -> ${r.status}`);
  return r.json();
};
const save = (name, data) => writeFile(new URL(name, OUT), JSON.stringify(data, null, 2));

await mkdir(new URL("candles/", OUT), { recursive: true });

await save("markets.json", await get("/v1/view/exchange/markets"));
await save("calendar-us_equities_extended.json", await fetch("https://phoenixcdn.trade/calendars/us_equities_extended.json").then((r) => r.json()));
await save("trader-state.json", await get(`/v1/trader/state/${DEMO_WALLET}`));

for (const [symbol, day] of events) {
  const from = Date.parse(`${day}T00:00:00Z`) - 2 * 86_400_000;
  const to = Date.parse(`${day}T00:00:00Z`) + 3 * 86_400_000;
  await save(`candles/${symbol}-1h.json`, await get(`/v1/candles_v2/${symbol}?timeframe=1h&from=${from}&to=${to}&limit=200`));
}

console.log("fixtures written");
