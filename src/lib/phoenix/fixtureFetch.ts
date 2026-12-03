import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { FetchFn } from "./client";

const FIXTURES = join(process.cwd(), "fixtures");

const load = (rel: string): unknown => JSON.parse(readFileSync(join(FIXTURES, rel), "utf8"));

function candles(symbol: string) {
  const files = readdirSync(join(FIXTURES, "candles")).filter((f) => f.startsWith(`${symbol}-1h`));
  const bars = files.flatMap((f) => (load(`candles/${f}`) as { bars: { time: number }[] }).bars);
  return { symbol, timeframe: "1h", bars, page: { hasMore: false, nextCursor: null } };
}

function route(url: string): unknown {
  const u = new URL(url);
  const p = u.pathname;
  if (p === "/v1/view/exchange/markets") return load("markets.json");
  if (p === "/v1/markets/stats/latest") return load("markets-stats.json");
  if (p.startsWith("/v1/trader/state/")) return load("trader-state.json");
  if (p.endsWith("/calendars/us_equities_extended.json")) return load("calendar-us_equities_extended.json");
  if (p.endsWith("/calendars/cme_commodities.json")) return load("calendar-cme_commodities.json");
  let m = /^\/v1\/candles_v2\/([^/]+)$/.exec(p);
  if (m) return candles(decodeURIComponent(m[1]));
  m = /^\/api\/company\/([^/]+)\/earnings-surprise$/.exec(p);
  if (m) return load(`nasdaq/${m[1]}-earnings-surprise.json`);
  m = /^\/api\/quote\/([^/]+)\/historical$/.exec(p);
  if (m) return load(`nasdaq/${m[1]}-historical.json`);
  return undefined;
}

/** Fetch stand-in that serves recorded responses from fixtures/ and 404s everything else. */
export function fixtureFetch(calls: string[] = []): FetchFn {
  return (async (input: RequestInfo | URL) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    calls.push(url);
    let body: unknown;
    try {
      body = route(url);
    } catch {
      body = undefined;
    }
    if (body === undefined) return new Response("not found", { status: 404 });
    return new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
  }) as FetchFn;
}
