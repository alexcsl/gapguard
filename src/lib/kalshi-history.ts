import { fedStance, KALSHI_API_URL, MAX_SPREAD, type MacroHedgeEstimate, type MacroTopic } from "./kalshi";

export type Surprise = MacroHedgeEstimate["pays"] | "inline";

export interface SettledOutcome {
  label: string;
  /** Strike of an "Above x%" rung, when the series is a ladder. */
  strike: number | null;
  result: "yes" | "no";
  /** Mid of the last tight quote at least an hour before the market closed. */
  preProbability: number | null;
}

export interface SettledEvent {
  topic: MacroTopic;
  eventTicker: string;
  /** UTC date (YYYY-MM-DD) of the release. */
  date: string;
  surprise: Surprise;
}

const LEAD_S = 3600;
const LOOKBACK_S = 12 * 3600;
const CONCURRENCY = 3;
export const KALSHI_HISTORY_TIMEOUT_MS = 10_000;

/**
 * FOMC: the outcome that settled YES against the one Kalshi priced highest beforehand.
 * CPI ladder: a rung priced under 50% that settled YES is a hot print; one priced over 50% that settled NO is a cool one.
 */
export function classifySurprise(topic: MacroTopic, outcomes: SettledOutcome[]): Surprise | null {
  const priced = outcomes.filter((o) => o.preProbability !== null);
  if (priced.length === 0) return null;
  if (topic === "FOMC") {
    const consensus = [...priced].sort((a, b) => b.preProbability! - a.preProbability!)[0];
    const actual = outcomes.find((o) => o.result === "yes");
    if (!actual) return null;
    if (actual.label === consensus.label) return "inline";
    const a = fedStance(actual.label);
    const c = fedStance(consensus.label);
    if (a === null || c === null || a === c) return "inline";
    return a > c ? "hawkish" : "dovish";
  }
  if (priced.some((o) => o.result === "yes" && o.preProbability! < 0.5)) return "hot";
  if (priced.some((o) => o.result === "no" && o.preProbability! > 0.5)) return "cool";
  return "inline";
}

type Close = { close_dollars?: string; close?: string };

interface Quote {
  end_period_ts: number;
  yes_bid?: Close;
  yes_ask?: Close;
}

const closeOf = (c: Close | undefined) => Number(c?.close_dollars ?? c?.close);

export function lastTightMid(candles: Quote[], beforeTs: number): number | null {
  for (const c of [...candles].sort((a, b) => b.end_period_ts - a.end_period_ts)) {
    if (c.end_period_ts > beforeTs) continue;
    const bid = closeOf(c.yes_bid);
    const ask = closeOf(c.yes_ask);
    if (Number.isFinite(bid) && Number.isFinite(ask) && ask > 0 && ask >= bid && ask - bid <= MAX_SPREAD) return (bid + ask) / 2;
  }
  return null;
}

const SERIES: Record<MacroTopic, string> = { FOMC: "KXFEDDECISION", CPI: "KXCPI" };

interface RawMarket {
  ticker: string;
  yes_sub_title?: string;
  floor_strike?: number;
  result?: string;
  close_time: string;
}

/**
 * The rungs that decide a ladder's classification: the highest that settled YES and the lowest that settled NO.
 * Every other rung is further from the money, so it cannot change the answer.
 */
function boundaryRungs(markets: RawMarket[]): RawMarket[] {
  const withStrike = markets.filter((m) => typeof m.floor_strike === "number");
  const yes = withStrike.filter((m) => m.result === "yes").sort((a, b) => b.floor_strike! - a.floor_strike!)[0];
  const no = withStrike.filter((m) => m.result === "no").sort((a, b) => a.floor_strike! - b.floor_strike!)[0];
  return [yes, no].filter((m): m is RawMarket => m !== undefined);
}

/** Settled Kalshi events for a topic since `sinceMs`, each classified by how the result compared with the pre-release price. */
export async function loadSettledEvents(
  topic: MacroTopic,
  sinceMs: number,
  fetchFn: typeof fetch = fetch,
  timeoutMs = KALSHI_HISTORY_TIMEOUT_MS,
): Promise<SettledEvent[]> {
  const series = SERIES[topic];
  const get = async <T>(path: string): Promise<T> => {
    const req = () =>
      fetchFn(`${KALSHI_API_URL}${path}`, { headers: { accept: "application/json" }, signal: AbortSignal.timeout(timeoutMs) });
    let res = await req();
    for (let attempt = 1; res.status === 429 && attempt <= 3; attempt++) {
      await new Promise((r) => setTimeout(r, 1000 * attempt));
      res = await req();
    }
    if (!res.ok) throw new Error(`Kalshi ${path.split("?")[0]} -> ${res.status}`);
    return (await res.json()) as T;
  };
  const { events = [] } = await get<{ events?: { event_ticker: string; strike_date?: string }[] }>(
    `/events?series_ticker=${series}&status=settled&limit=30`,
  );
  const classify = async (e: (typeof events)[number]): Promise<SettledEvent | null> => {
    if (e.strike_date && Date.parse(e.strike_date) < sinceMs) return null;
    let historical = false;
    let { markets = [] } = await get<{ markets?: RawMarket[] }>(`/markets?event_ticker=${e.event_ticker}&limit=50`);
    if (markets.length === 0) {
      historical = true;
      markets = (await get<{ markets?: RawMarket[] }>(`/historical/markets?event_ticker=${e.event_ticker}&limit=50`)).markets ?? [];
    }
    const settled = markets.filter((m) => m.result === "yes" || m.result === "no");
    const close = Math.min(...settled.map((m) => Date.parse(m.close_time)).filter(Number.isFinite));
    if (!Number.isFinite(close) || close < sinceMs) return null;
    const endTs = Math.floor(close / 1000) - LEAD_S;
    const range = `start_ts=${endTs - LOOKBACK_S}&end_ts=${endTs}&period_interval=60`;
    const priced = topic === "CPI" ? boundaryRungs(settled) : settled;
    const quotes = new Map<string, Quote[]>();
    if (historical) {
      for (const m of priced) {
        const r = await get<{ candlesticks?: Quote[] }>(`/historical/markets/${m.ticker}/candlesticks?${range}`);
        quotes.set(m.ticker, r.candlesticks ?? []);
      }
    } else {
      const r = await get<{ market_tickers?: string[]; market_candlesticks?: Quote[][] }>(
        `/series/${series}/events/${e.event_ticker}/candlesticks?${range}`,
      );
      (r.market_tickers ?? []).forEach((t, i) => quotes.set(t, r.market_candlesticks?.[i] ?? []));
    }
    const outcomes: SettledOutcome[] = priced.map((m) => ({
      label: m.yes_sub_title ?? m.ticker,
      strike: m.floor_strike ?? null,
      result: m.result as "yes" | "no",
      preProbability: lastTightMid(quotes.get(m.ticker) ?? [], endTs),
    }));
    if (topic === "FOMC" && !outcomes.some((o) => o.result === "yes")) return null;
    const surprise = classifySurprise(topic, outcomes);
    return surprise ? { topic, eventTicker: e.event_ticker, date: new Date(close).toISOString().slice(0, 10), surprise } : null;
  };
  const settled: (SettledEvent | null)[] = [];
  let next = 0;
  const worker = async () => {
    while (next < events.length) {
      const i = next++;
      settled[i] = await classify(events[i]);
    }
  };
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));
  return settled.filter((e): e is SettledEvent => e !== null);
}

export interface SurpriseEvidence {
  topic: MacroTopic;
  pays: MacroHedgeEstimate["pays"];
  /** Adverse moves for this side on releases that surprised the way the hedge pays. */
  surprise: number[];
  /** Adverse moves on releases that came in as priced. */
  inline: number[];
}

export interface DatedMove {
  startsAt: string;
  up: number;
  down: number;
}

/** Pairs this asset's past release-window moves with how each release compared with Kalshi's price beforehand. */
export function surpriseEvidence(
  topic: MacroTopic,
  pays: MacroHedgeEstimate["pays"],
  side: 1 | -1,
  moves: DatedMove[],
  events: SettledEvent[],
): SurpriseEvidence {
  const byDate = new Map(events.filter((e) => e.topic === topic).map((e) => [e.date, e.surprise]));
  const out: SurpriseEvidence = { topic, pays, surprise: [], inline: [] };
  for (const m of moves) {
    const kind = byDate.get(m.startsAt.slice(0, 10));
    if (!kind) continue;
    const adverse = Math.abs(side > 0 ? Math.min(m.down, 0) : Math.max(m.up, 0));
    if (kind === pays) out.surprise.push(adverse);
    else if (kind === "inline") out.inline.push(adverse);
  }
  return out;
}
