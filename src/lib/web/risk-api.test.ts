import { describe, expect, it } from "vitest";
import type { MarketRisk } from "./market";
import { evaluatePreTradeRisk } from "./risk-api";

const market: MarketRisk = {
  symbol: "AVGO",
  name: "Broadcom",
  assetClass: "equities",
  maxLeverage: 10,
  maintenance: 0.05,
  mark: 180,
  dayChange: 0.01,
  openInterestUsd: 250_000,
  dayVolumeUsd: 1_000_000,
  generatedAt: "2026-12-04T00:00:00.000Z",
  catalysts: [
    {
      symbol: "AVGO",
      kind: "earnings",
      startsAt: "2026-12-09T21:00:00.000Z",
      endsAt: "2026-12-10T15:30:00.000Z",
      label: "AVGO earnings, after close",
      source: "phoenix_metadata",
    },
  ],
  events: [
    {
      kind: "earnings",
      samples: 4,
      moves: [
        { startsAt: "2025-12-10T21:00:00Z", move: -0.11, source: "nasdaq_daily_close_to_open" },
        { startsAt: "2026-03-05T21:00:00Z", move: -0.09, source: "nasdaq_daily_close_to_open" },
        { startsAt: "2026-06-05T21:00:00Z", move: -0.07, source: "phoenix_mark_1h" },
        { startsAt: "2026-09-05T21:00:00Z", move: 0.04, source: "phoenix_mark_1h" },
      ],
      p50: 0.08,
      p90: 0.104,
      max: 0.11,
      safeLong: 4.5,
      safeShort: 10,
    },
  ],
};

describe("evaluatePreTradeRisk", () => {
  it("flags 10x long as danger and returns safe leverage and next catalyst", () => {
    const result = evaluatePreTradeRisk(market, 1, 10, new Date("2026-12-04T10:00:00Z"));
    expect(result.level).toBe("danger");
    expect(result.events[0]).toMatchObject({ kind: "earnings", samples: 4, hits: 3, hitRate: 0.75, safeLeverage: 4.5, level: "danger" });
    expect(result.nextCatalyst?.label).toBe("AVGO earnings, after close");
  });

  it("classifies 4x long as safe", () => {
    const result = evaluatePreTradeRisk(market, 1, 4, new Date("2026-12-04T10:00:00Z"));
    expect(result.level).toBe("safe");
    expect(result.events[0].hits).toBe(0);
  });
});
