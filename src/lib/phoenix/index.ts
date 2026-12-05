import type { PhoenixData } from "../contracts";
import type { Catalyst, CatalystKind, Position } from "../types";
import { closedWindows, type PhoenixCalendar } from "./calendar";
import {
  earningsCatalysts,
  earningsWindow,
  macroCatalysts,
  macroWindow,
  weekendCatalysts,
  withinHorizon,
  type EarningsTime,
} from "./catalysts";
import { DEFAULT_API_URL, PhoenixHttp, type FetchFn, type MarketConfig } from "./client";
import { POST_WINDOW_MS, phoenixSample, summarize, type DetailedGapStats, type GapSample } from "./gaps";
import { MACRO_EVENTS } from "./macro";
import { dailyEarningsGap, nasdaqDailyBars, nasdaqPastEarningsDates } from "./nasdaq";
import { assetClassOf, mapTraderState } from "./positions";
import { DAY, HOUR, iso, zonedToUtc } from "./time";

export interface PhoenixDataOptions {
  apiUrl?: string;
  fetch?: FetchFn;
  now?: () => number;
  /** Supplement past earnings with Nasdaq's public API (dates and underlying daily gaps). Default true. */
  nasdaq?: boolean;
}

export interface PhoenixDataClient extends PhoenixData {
  loadGapStats(symbol: string, kind: CatalystKind): Promise<DetailedGapStats>;
  market(symbol: string): Promise<MarketConfig>;
  clearCache(): void;
}

const EARNINGS_DEDUPE_MS = 2 * DAY;
const FIVE_MINUTES_MS = 5 * 60_000;

function conventionalTime(market: MarketConfig): EarningsTime {
  const times = (market.metadata?.earningsDatesV2 ?? []).map((e) => e.time).filter((t) => t !== null);
  return times.length > 0 && times.every((t) => t === times[0]) ? times[0] : null;
}

export function createPhoenixData(opts: PhoenixDataOptions = {}): PhoenixDataClient {
  const http = new PhoenixHttp(opts.apiUrl ?? DEFAULT_API_URL, opts.fetch ?? ((...args) => fetch(...args)));
  const now = opts.now ?? Date.now;
  const useNasdaq = opts.nasdaq ?? true;

  async function calendarFor(market: MarketConfig): Promise<PhoenixCalendar | null> {
    try {
      return await http.marketCalendar(market);
    } catch {
      return null;
    }
  }

  async function loadPositions(wallet: string): Promise<Position[]> {
    const [state, markets, marks] = await Promise.all([http.traderState(wallet), http.markets(), http.markPrices()]);
    return mapTraderState(state, markets, marks);
  }

  async function loadCatalysts(symbol: string, horizonDays: number, at: Date = new Date(now())): Promise<Catalyst[]> {
    const market = await http.market(symbol);
    const assetClass = assetClassOf(market);
    const out: Catalyst[] = macroCatalysts(symbol, assetClass);
    if (assetClass !== "crypto") {
      const cal = await calendarFor(market);
      if (assetClass === "equities" || assetClass === "preipo") {
        out.push(...earningsCatalysts(symbol, market.metadata?.earningsDatesV2 ?? [], cal));
      }
      if (cal) out.push(...weekendCatalysts(symbol, cal, at.getTime(), at.getTime() + horizonDays * DAY));
    }
    return withinHorizon(out, at, horizonDays);
  }

  async function weekendSamples(market: MarketConfig, nowMs: number): Promise<GapSample[]> {
    const cal = await calendarFor(market);
    if (!cal) return [];
    const bars = await http.hourlyHistory(market.symbol, nowMs);
    if (bars.length === 0) return [];
    return closedWindows(cal, bars[0].time, nowMs)
      .filter((w) => w.end + POST_WINDOW_MS <= nowMs)
      .map((w) => phoenixSample(bars, w))
      .filter((s): s is GapSample => s !== null);
  }

  async function earningsSamples(market: MarketConfig, nowMs: number): Promise<GapSample[]> {
    const assetClass = assetClassOf(market);
    if (assetClass !== "equities" && assetClass !== "preipo") return [];
    const cal = await calendarFor(market);
    const phoenixDates = market.metadata?.earningsDatesV2 ?? [];
    const fallbackTime = conventionalTime(market);

    const events: { date: string; time: EarningsTime; origin: string }[] = phoenixDates.map((e) => ({
      ...e,
      origin: "phoenix_metadata",
    }));
    let daily: Awaited<ReturnType<typeof nasdaqDailyBars>> = [];
    if (useNasdaq) {
      try {
        const [dates, bars] = await Promise.all([
          nasdaqPastEarningsDates(http, market.symbol),
          nasdaqDailyBars(http, market.symbol, nowMs),
        ]);
        daily = bars;
        for (const date of dates) {
          const t = Date.parse(date);
          if (events.some((e) => Math.abs(Date.parse(e.date) - t) <= EARNINGS_DEDUPE_MS)) continue;
          events.push({ date, time: fallbackTime, origin: "nasdaq_earnings_surprise" });
        }
      } catch {
        daily = [];
      }
    }

    const bars = await http.hourlyHistory(market.symbol, nowMs);
    const samples: GapSample[] = [];
    for (const e of events) {
      const w = earningsWindow(cal, e.date, e.time);
      if (w.end + POST_WINDOW_MS > nowMs) continue;
      const note = `${e.date} ${e.time ?? "time unknown"} via ${e.origin}`;
      const fromPhoenix = phoenixSample(bars, w);
      if (fromPhoenix) {
        samples.push({ ...fromPhoenix, note });
        continue;
      }
      const gap = dailyEarningsGap(daily, e.date, e.time);
      if (gap !== null) {
        samples.push({
          startsAt: iso(w.start),
          endsAt: iso(w.end),
          move: gap,
          up: Math.max(gap, 0),
          down: Math.min(gap, 0),
          source: "nasdaq_daily_close_to_open",
          complete: true,
          note,
        });
      }
    }
    return samples;
  }

  /** An hourly bar that straddles a release mixes in pre-release drift, so those windows use 5m bars. */
  async function fineSample(symbol: string, w: { start: number; end: number }): Promise<GapSample | null> {
    if (w.start % HOUR === 0) return null;
    try {
      const bars = await http.fiveMinuteBars(symbol, w.start - HOUR, w.end + POST_WINDOW_MS);
      return phoenixSample(bars, w, FIVE_MINUTES_MS);
    } catch {
      return null;
    }
  }

  async function macroSamples(market: MarketConfig, nowMs: number): Promise<GapSample[]> {
    const assetClass = assetClassOf(market);
    const bars = await http.hourlyHistory(market.symbol, nowMs);
    if (bars.length === 0) return [];
    const samples: GapSample[] = [];
    for (const e of MACRO_EVENTS) {
      if (!e.appliesTo.includes(assetClass)) continue;
      const w = macroWindow(e);
      if (w.end + POST_WINDOW_MS > nowMs) continue;
      const sample = (await fineSample(market.symbol, w)) ?? phoenixSample(bars, w);
      if (sample) samples.push({ ...sample, note: e.label });
    }
    return samples;
  }

  async function loadGapStats(symbol: string, kind: CatalystKind): Promise<DetailedGapStats> {
    const market = await http.market(symbol);
    const nowMs = now();
    let samples: GapSample[] = [];
    if (kind === "weekend") samples = await weekendSamples(market, nowMs);
    else if (kind === "earnings") samples = await earningsSamples(market, nowMs);
    else if (kind === "macro") samples = await macroSamples(market, nowMs);
    return summarize(symbol, kind, samples);
  }

  return { loadPositions, loadCatalysts, loadGapStats, market: (symbol) => http.market(symbol), clearCache: () => http.cache.clear() };
}

export { earningsWindow, zonedToUtc };
export type { DetailedGapStats, GapSample };
