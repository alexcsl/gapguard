import { redisConfigFromEnv, RedisStore } from "@/lib/store/redis";

export const USAGE_COUNTERS = ["scans", "fix_simulations", "blink_builds", "market_views", "autopilot_armed"] as const;
export type UsageCounter = (typeof USAGE_COUNTERS)[number];

let store: RedisStore | null | undefined;

function usageStore(): RedisStore | null {
  if (store === undefined) {
    const cfg = redisConfigFromEnv();
    store = cfg ? new RedisStore(cfg) : null;
  }
  return store;
}

/** Counts product usage in Redis. Never throws and never blocks the request on failure. */
export function countUsage(name: UsageCounter): void {
  usageStore()
    ?.incr(name)
    .catch(() => undefined);
}

export async function usageCounts(): Promise<Record<UsageCounter, number> | null> {
  const s = usageStore();
  if (!s) return null;
  return (await s.counts(USAGE_COUNTERS)) as Record<UsageCounter, number>;
}
