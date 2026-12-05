import { describe, expect, it, vi } from "vitest";
import type { DetailedGapStats } from "./gaps";
import type { PhoenixDataClient } from "./index";
import { sharedStatsKey, withSharedStats, type StatsKv } from "./shared-stats";

const stats = (symbol: string): DetailedGapStats => ({
  symbol,
  kind: "earnings",
  samples: 1,
  moves: [0.1],
  ups: [0.1],
  downs: [-0.02],
  p50: 0.1,
  p90: 0.1,
  max: 0.1,
  sampleDetails: [],
});

function fakeData(): PhoenixDataClient & { calls: number } {
  const d = {
    calls: 0,
    loadPositions: vi.fn(),
    loadCatalysts: vi.fn(),
    market: vi.fn(),
    clearCache: vi.fn(),
    async loadGapStats(symbol: string) {
      d.calls++;
      return stats(symbol);
    },
  };
  return d as unknown as PhoenixDataClient & { calls: number };
}

function fakeKv(): StatsKv & { store: Map<string, string> } {
  const store = new Map<string, string>();
  return {
    store,
    async cmd<T>(...c: (string | number)[]): Promise<T> {
      if (c[0] === "GET") return (store.get(String(c[1])) ?? null) as T;
      if (c[0] === "SET") store.set(String(c[1]), String(c[2]));
      return "OK" as T;
    },
  };
}

describe("withSharedStats", () => {
  it("serves stats from Redis when another instance already computed them", async () => {
    const kv = fakeKv();
    kv.store.set(sharedStatsKey("AVGO", "earnings"), JSON.stringify(stats("AVGO")));
    const data = fakeData();
    const s = await withSharedStats(data, kv).loadGapStats("AVGO", "earnings");
    expect(s.downs).toEqual([-0.02]);
    expect(data.calls).toBe(0);
  });

  it("computes once, writes through, and dedupes concurrent calls", async () => {
    const kv = fakeKv();
    const data = fakeData();
    const wrapped = withSharedStats(data, kv);
    await Promise.all([wrapped.loadGapStats("MU", "earnings"), wrapped.loadGapStats("MU", "earnings")]);
    await new Promise((r) => setTimeout(r, 0));
    expect(data.calls).toBe(1);
    expect(kv.store.has(sharedStatsKey("MU", "earnings"))).toBe(true);
  });

  it("falls back to a direct load when Redis fails", async () => {
    const data = fakeData();
    const kv: StatsKv = { cmd: () => Promise.reject(new Error("down")) };
    await expect(withSharedStats(data, kv).loadGapStats("X", "earnings")).resolves.toMatchObject({ symbol: "X" });
  });
});
