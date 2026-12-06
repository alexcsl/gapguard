import type { CatalystKind } from "../types";
import type { DetailedGapStats } from "./gaps";
import type { PhoenixDataClient } from "./index";

/** Minimal Redis surface used here, so tests can pass a fake. */
export interface StatsKv {
  cmd<T = unknown>(...command: (string | number)[]): Promise<T>;
}

/** Bump when the DetailedGapStats shape changes so old entries are ignored. */
const VERSION = "v4";
export const SHARED_STATS_TTL_SECONDS = 24 * 3600;
const LOCAL_TTL_MS = 10 * 60_000;

export const sharedStatsKey = (symbol: string, kind: CatalystKind) => `gg:gapstats:${VERSION}:${symbol}:${kind}`;

/**
 * Wraps loadGapStats with a Redis read-through cache shared by every serverless instance, so a
 * cold instance does not page a year of hourly candles before answering. Redis errors fall back
 * to computing the stats directly.
 */
export function withSharedStats(data: PhoenixDataClient, kv: StatsKv | null, now: () => number = Date.now): PhoenixDataClient {
  if (!kv) return data;
  const local = new Map<string, { expires: number; value: Promise<DetailedGapStats> }>();

  async function load(symbol: string, kind: CatalystKind): Promise<DetailedGapStats> {
    const key = sharedStatsKey(symbol, kind);
    try {
      const raw = await kv!.cmd<string | null>("GET", key);
      if (raw) return JSON.parse(raw) as DetailedGapStats;
    } catch {
      // fall through to a direct load
    }
    const stats = await data.loadGapStats(symbol, kind);
    kv!.cmd("SET", key, JSON.stringify(stats), "EX", SHARED_STATS_TTL_SECONDS).catch(() => undefined);
    return stats;
  }

  return {
    ...data,
    loadGapStats(symbol, kind) {
      const key = sharedStatsKey(symbol, kind);
      const hit = local.get(key);
      const t = now();
      if (hit && hit.expires > t) return hit.value;
      const value = load(symbol, kind);
      local.set(key, { expires: t + LOCAL_TTL_MS, value });
      value.catch(() => local.delete(key));
      return value;
    },
  };
}
