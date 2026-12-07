import { describe, expect, it } from "vitest";
import type { EventRisk, MarketRisk } from "./market";
import { adverseMove, evaluateEventRisk, evaluatePreTradeRisk } from "./risk-api";

const baseMarket: MarketRisk = {
  symbol: "TEST",
  name: "Test Corp",
  assetClass: "equities",
  maxLeverage: 10,
  maintenance: 0.05,
  mark: 100,
  dayChange: 0,
  openInterestUsd: 100_000,
  dayVolumeUsd: 500_000,
  generatedAt: "2026-12-04T00:00:00.000Z",
  catalysts: [],
  events: [],
};

describe("adverseMove and shared classification", () => {
  it("uses side-specific down/up move instead of dominant move", () => {
    const m = { startsAt: "2026-09-01T21:00:00Z", move: 0.12, up: 0.12, down: -0.08, source: "phoenix_mark_1h" };
    expect(adverseMove(m, 1)).toBe(-0.08);
    expect(adverseMove(m, -1)).toBe(0.12);

    const ev: EventRisk = {
      kind: "earnings",
      samples: 4,
      moves: [
        m,
        { startsAt: "2026-06-01T21:00:00Z", move: 0.03, up: 0.03, down: -0.01, source: "phoenix_mark_1h" },
        { startsAt: "2026-03-01T21:00:00Z", move: 0.02, up: 0.02, down: -0.01, source: "phoenix_mark_1h" },
        { startsAt: "2025-12-01T21:00:00Z", move: 0.02, up: 0.02, down: -0.01, source: "phoenix_mark_1h" },
      ],
      p50: 0.025,
      p90: 0.12,
      max: 0.12,
      safeLong: 6.5,
      safeShort: 4.5,
    };
    const res = evaluateEventRisk(baseMarket, ev, 1, 10);
    expect(res.hits).toBe(1);
    expect(res.hitRate).toBe(0.25);
    expect(res.level).toBe("danger");
  });

  it("classifies two-sided risk when moves went the other way (0 hits but danger)", () => {
    const ev: EventRisk = {
      kind: "weekend",
      samples: 3,
      moves: [
        { startsAt: "2026-11-01T00:00:00Z", move: 0.08, up: 0.08, down: 0, source: "phoenix_mark_1h" },
        { startsAt: "2026-11-08T00:00:00Z", move: 0.07, up: 0.07, down: 0, source: "phoenix_mark_1h" },
        { startsAt: "2026-11-15T00:00:00Z", move: 0.06, up: 0.06, down: 0, source: "phoenix_mark_1h" },
      ],
      p50: 0.07,
      p90: 0.08,
      max: 0.08,
      safeLong: 10,
      safeShort: 6.5,
    };
    const res = evaluateEventRisk(baseMarket, ev, 1, 10);
    expect(res.hits).toBe(0);
    expect(res.level).toBe("danger");
  });
});

describe("zero-sample markets in evaluatePreTradeRisk", () => {
  it("is not safe at max leverage and returns safeLeverage null when samples are 0", () => {
    const zeroEvent: EventRisk = {
      kind: "earnings",
      samples: 0,
      moves: [],
      p50: 0,
      p90: 0,
      max: 0,
      safeLong: 10,
      safeShort: 10,
    };
    const res = evaluatePreTradeRisk({ ...baseMarket, events: [zeroEvent] }, 1, 10, new Date("2026-12-04T00:00:00Z"));
    expect(res.level).toBe("danger");
    expect(res.events[0].safeLeverage).toBeNull();
    expect(res.events[0].level).toBe("danger");
  });

  it("is not safe at max leverage for a zero-event crypto market with an upcoming macro catalyst", () => {
    const cryptoMarket: MarketRisk = {
      ...baseMarket,
      symbol: "BTC",
      assetClass: "crypto",
      maxLeverage: 40,
      maintenance: 0.0125,
      catalysts: [
        {
          symbol: "BTC",
          kind: "macro",
          startsAt: "2026-12-09T19:00:00Z",
          endsAt: "2026-12-09T21:00:00Z",
          label: "FOMC decision",
          source: "macro_static",
        },
      ],
      events: [],
    };
    const res = evaluatePreTradeRisk(cryptoMarket, 1, 40, new Date("2026-12-04T00:00:00Z"));
    expect(res.level).toBe("danger");
  });

  it("propagates null safeLeverage when even 1x did not survive", () => {
    const extreme: EventRisk = {
      kind: "earnings",
      samples: 1,
      moves: [{ startsAt: "2026-09-01T21:00:00Z", move: 1.0, up: 1.0, down: 0, source: "phoenix_mark_1h" }],
      p50: 1.0,
      p90: 1.0,
      max: 1.0,
      safeLong: 10,
      safeShort: null,
    };
    const res = evaluatePreTradeRisk({ ...baseMarket, events: [extreme] }, -1, 1, new Date("2026-12-04T00:00:00Z"));
    expect(res.events[0].safeLeverage).toBeNull();
    expect(res.level).toBe("danger");
  });
});
