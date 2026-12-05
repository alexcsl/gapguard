import { describe, expect, it } from "vitest";
import { fixtureFetch } from "./fixtureFetch";
import { measureWindow, summarize, type GapSample } from "./gaps";
import { createPhoenixData } from "./index";

const now = () => Date.parse("2026-12-04T00:00:00Z");

describe("loadGapStats earnings", () => {
  const data = createPhoenixData({ fetch: fixtureFetch(), now });

  it("measures the CRM Dec 2 drop from Phoenix marks", async () => {
    const s = await data.loadGapStats("CRM", "earnings");
    const dec2 = s.sampleDetails.find((x) => x.startsAt === "2026-12-02T21:00:00.000Z")!;
    expect(dec2.source).toBe("phoenix_mark_1h");
    expect(dec2.move).toBeCloseTo(167.6 / 192.7 - 1, 6);
    expect(dec2.complete).toBe(false);
    expect(s.max).toBeGreaterThanOrEqual(Math.abs(dec2.move));
  });

  it("measures the CRDO Dec 1 drop from the 16:00 ET mark (the 15:00 ET hour fell a further 3.5%)", async () => {
    const s = await data.loadGapStats("CRDO", "earnings");
    const dec1 = s.sampleDetails.find((x) => x.startsAt === "2026-12-01T21:00:00.000Z")!;
    expect(dec1.source).toBe("phoenix_mark_1h");
    expect(dec1.complete).toBe(true);
    expect(dec1.move).toBeCloseTo(102.06 / 117.26 - 1, 6);
  });

  it("fills older quarters from Nasdaq daily gaps and tags them", async () => {
    const s = await data.loadGapStats("CRM", "earnings");
    const nasdaq = s.sampleDetails.filter((x) => x.source === "nasdaq_daily_close_to_open");
    expect(nasdaq.length).toBeGreaterThanOrEqual(3);
    expect(s.samples).toBe(s.moves.length);
    expect(s.sampleDetails.every((x) => Date.parse(x.startsAt) < now())).toBe(true);
    expect(s.sampleDetails.some((x) => x.startsAt.startsWith("2027"))).toBe(false);
  });

  it("works without Nasdaq, using Phoenix history only", async () => {
    const only = createPhoenixData({ fetch: fixtureFetch(), now, nasdaq: false });
    const s = await only.loadGapStats("CRDO", "earnings");
    expect(s.sampleDetails.every((x) => x.source === "phoenix_mark_1h")).toBe(true);
    expect(s.samples).toBe(1);
  });
});

describe("loadGapStats weekend", () => {
  it("measures past INTERNAL weekends that Phoenix candles cover", async () => {
    const data = createPhoenixData({ fetch: fixtureFetch(), now });
    const s = await data.loadGapStats("CRM", "weekend");
    expect(s.sampleDetails.map((x) => x.startsAt)).toContain("2026-11-21T01:00:00.000Z");
    const w = s.sampleDetails.find((x) => x.startsAt === "2026-11-21T01:00:00.000Z")!;
    expect(w.complete).toBe(true);
    expect(Math.abs(w.move)).toBeLessThan(0.1);
  });

  it("has no samples for crypto", async () => {
    const data = createPhoenixData({ fetch: fixtureFetch(), now });
    const s = await data.loadGapStats("BTC", "weekend");
    expect(s.samples).toBe(0);
  });
});

describe("loadGapStats macro", () => {
  it("measures past CPI windows from 5m candles, so the pre-release half hour is not counted", async () => {
    const base = fixtureFetch();
    const cpiStart = Date.parse("2026-11-10T13:30:00Z");
    const mockBars = [
      { time: Date.parse("2026-11-10T12:00:00Z"), markOpen: 100, markHigh: 100.5, markLow: 99.5, markClose: 100 },
      { time: Date.parse("2026-11-10T13:00:00Z"), markOpen: 100, markHigh: 101, markLow: 97, markClose: 98 },
      { time: Date.parse("2026-11-10T14:00:00Z"), markOpen: 98, markHigh: 99, markLow: 96.5, markClose: 97 },
      { time: Date.parse("2026-11-10T15:00:00Z"), markOpen: 97, markHigh: 98, markLow: 97, markClose: 97.5 },
      { time: Date.parse("2026-11-10T16:00:00Z"), markOpen: 97.5, markHigh: 98, markLow: 97, markClose: 97.5 },
      { time: Date.parse("2026-11-10T17:00:00Z"), markOpen: 97.5, markHigh: 98, markLow: 97, markClose: 97.5 },
    ];
    const M = 5 * 60_000;
    const fineBars = Array.from({ length: 60 }, (_, i) => {
      const time = cpiStart - 6 * M + i * M;
      const close = time < cpiStart ? 99 : 97;
      return { time, markOpen: close, markHigh: close + 0.5, markLow: time === cpiStart ? 96.5 : close - 0.2, markClose: close };
    });
    const fetchWithMacro: typeof fetch = async (input, init) => {
      const url = String(input);
      if (url.includes("/v1/candles_v2/BTC")) {
        const bars = url.includes("timeframe=5m") ? fineBars : mockBars;
        return new Response(JSON.stringify({ bars, page: { hasMore: false } }), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      return base(input, init);
    };
    const data = createPhoenixData({ fetch: fetchWithMacro, now });
    const s = await data.loadGapStats("BTC", "macro");
    const novCpi = s.sampleDetails.find((x) => Date.parse(x.startsAt) === cpiStart);
    expect(novCpi).toBeDefined();
    expect(novCpi!.source).toBe("phoenix_mark_5m");
    expect(novCpi!.move).toBeCloseTo(96.5 / 99 - 1, 6);
  });
});

describe("summarize", () => {
  it("computes percentiles over absolute moves", () => {
    const mk = (move: number, i: number): GapSample => ({
      startsAt: `2026-0${i + 1}-01T00:00:00.000Z`,
      endsAt: `2026-0${i + 1}-02T00:00:00.000Z`,
      move,
      up: Math.max(move, 0),
      down: Math.min(move, 0),
      source: "phoenix_mark_1h",
      complete: true,
    });
    const s = summarize("X", "weekend", [-0.1, 0.02, 0.04, -0.03, 0.05].map(mk));
    expect(s.moves).toEqual([-0.1, 0.02, 0.04, -0.03, 0.05]);
    expect(s.p50).toBeCloseTo(0.04, 9);
    expect(s.p90).toBeCloseTo(0.08, 9);
    expect(s.max).toBeCloseTo(0.1, 9);
  });
});

describe("measureWindow", () => {
  const H = 3_600_000;
  const bar = (time: number, high: number, low: number, close: number) => ({ time, markOpen: close, markHigh: high, markLow: low, markClose: close });

  it("keeps both the rise and the fall so each side is scored on its own adverse move", () => {
    const start = 10 * H;
    const bars = [bar(start - H, 100, 100, 100), bar(start, 108, 99, 104), bar(start + H, 105, 94, 97), bar(start + 2 * H, 98, 96, 97)];
    const m = measureWindow(bars, { start, end: start + H })!;
    expect(m.move).toBeCloseTo(0.08);
    expect(m.up).toBeCloseTo(0.08);
    expect(m.down).toBeCloseTo(-0.06);
  });

  it("with 5m bars, starts the window at a half-hour release instead of the hour before it", () => {
    const M = 5 * 60_000;
    const start = 10 * H + 30 * 60_000;
    const preRelease = Array.from({ length: 6 }, (_, i) => bar(start - (6 - i) * M, 103, 97, i === 5 ? 100 : 98));
    const after = Array.from({ length: 54 }, (_, i) => bar(start + i * M, 101, 99, 100));
    const m = measureWindow([...preRelease, ...after], { start, end: start + 30 * M }, M)!;
    expect(m.up).toBeCloseTo(0.01);
    expect(m.down).toBeCloseTo(-0.01);
    expect(m.complete).toBe(true);
  });
});
