import { describe, expect, it } from "vitest";
import { classifySurprise, lastTightMid, loadSettledEvents, surpriseEvidence, type SettledEvent } from "./kalshi-history";

const o = (label: string, result: "yes" | "no", preProbability: number | null, strike: number | null = null) => ({
  label,
  strike,
  result,
  preProbability,
});

describe("classifySurprise", () => {
  it("calls a Fed decision in line when the favourite settled YES", () => {
    expect(classifySurprise("FOMC", [o("Fed maintains rate", "yes", 0.9), o("Hike 25bps", "no", 0.08)])).toBe("inline");
  });

  it("calls a Fed decision hawkish or dovish against the favourite", () => {
    expect(classifySurprise("FOMC", [o("Fed maintains rate", "no", 0.7), o("Hike 25bps", "yes", 0.25)])).toBe("hawkish");
    expect(classifySurprise("FOMC", [o("Fed maintains rate", "no", 0.7), o("Cut 25bps", "yes", 0.25)])).toBe("dovish");
  });

  it("calls a CPI print hot or cool from the boundary rungs", () => {
    expect(classifySurprise("CPI", [o("Above 0.3%", "yes", 0.22, 0.3), o("Above 0.4%", "no", 0.03, 0.4)])).toBe("hot");
    expect(classifySurprise("CPI", [o("Above 0.2%", "yes", 0.95, 0.2), o("Above 0.3%", "no", 0.6, 0.3)])).toBe("cool");
    expect(classifySurprise("CPI", [o("Above 0.2%", "yes", 0.6, 0.2), o("Above 0.3%", "no", 0.2, 0.3)])).toBe("inline");
  });

  it("returns null when nothing was quoted before the release", () => {
    expect(classifySurprise("CPI", [o("Above 0.2%", "yes", null, 0.2)])).toBeNull();
  });
});

describe("lastTightMid", () => {
  it("takes the latest tight quote at or before the cutoff, in either field format", () => {
    const candles = [
      { end_period_ts: 100, yes_bid: { close_dollars: "0.20" }, yes_ask: { close_dollars: "0.24" } },
      { end_period_ts: 200, yes_bid: { close: "0.00" }, yes_ask: { close: "0.50" } },
      { end_period_ts: 300, yes_bid: { close: "0.30" }, yes_ask: { close: "0.32" } },
    ];
    expect(lastTightMid(candles, 250)).toBeCloseTo(0.22, 10);
    expect(lastTightMid(candles, 300)).toBeCloseTo(0.31, 10);
  });
});

describe("surpriseEvidence", () => {
  it("splits adverse moves by how each release compared with Kalshi's price", () => {
    const events: SettledEvent[] = [
      { topic: "CPI", eventTicker: "A", date: "2026-11-10", surprise: "hot" },
      { topic: "CPI", eventTicker: "B", date: "2026-10-14", surprise: "inline" },
      { topic: "CPI", eventTicker: "C", date: "2026-07-14", surprise: "cool" },
    ];
    const moves = [
      { startsAt: "2026-11-10T13:30:00.000Z", up: 0.01, down: -0.06 },
      { startsAt: "2026-10-14T12:30:00.000Z", up: 0.02, down: -0.01 },
      { startsAt: "2026-07-14T12:30:00.000Z", up: 0.04, down: -0.02 },
      { startsAt: "2026-06-10T12:30:00.000Z", up: 0.01, down: -0.01 },
    ];
    const long = surpriseEvidence("CPI", "hot", 1, moves, events);
    expect(long.surprise).toEqual([0.06]);
    expect(long.inline).toEqual([0.01]);
    const short = surpriseEvidence("CPI", "cool", -1, moves, events);
    expect(short.surprise).toEqual([0.04]);
    expect(short.inline).toEqual([0.02]);
  });

  it("aborts loadSettledEvents when Kalshi hangs past timeout", async () => {
    const hangingFetch: typeof fetch = (_url, init) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => reject(init.signal!.reason));
      });
    await expect(loadSettledEvents("CPI", 0, hangingFetch, 25)).rejects.toMatchObject({ name: "TimeoutError" });
  });
});
