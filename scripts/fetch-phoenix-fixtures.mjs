import { mkdir, writeFile } from "node:fs/promises";

const API = "https://perp-api.phoenix.trade";
const NASDAQ = "https://api.nasdaq.com/api";
const OUT = new URL("../fixtures/", import.meta.url);
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36";

const getJson = async (url, headers = {}) => {
  const r = await fetch(url, { headers });
  if (!r.ok) throw new Error(`${url} -> ${r.status}`);
  return r.json();
};
const nasdaq = (path) => getJson(`${NASDAQ}${path}`, { "User-Agent": UA, Accept: "application/json" });
const save = (name, data) => writeFile(new URL(name, OUT), JSON.stringify(data, null, 2));

await mkdir(new URL("candles/", OUT), { recursive: true });
await mkdir(new URL("nasdaq/", OUT), { recursive: true });

await save("markets-stats.json", await getJson(`${API}/v1/markets/stats/latest`));
await save("calendar-cme_commodities.json", await getJson("https://phoenixcdn.trade/calendars/cme_commodities.json"));

const weekendFrom = Date.parse("2026-11-20T12:00:00Z");
const weekendTo = Date.parse("2026-11-24T12:00:00Z");
await save(
  "candles/CRM-1h-weekend-2026-11-20.json",
  await getJson(`${API}/v1/candles_v2/CRM?timeframe=1h&from=${weekendFrom}&to=${weekendTo}&limit=200`),
);

for (const symbol of ["CRM", "CRDO"]) {
  await save(`nasdaq/${symbol}-earnings-surprise.json`, await nasdaq(`/company/${symbol}/earnings-surprise`));
  await save(
    `nasdaq/${symbol}-historical.json`,
    await nasdaq(`/quote/${symbol}/historical?assetclass=stocks&fromdate=2025-12-01&todate=2026-12-02&limit=400`),
  );
}

console.log("phoenix fixtures written");
