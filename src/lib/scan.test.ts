import { describe, expect, it } from "vitest";
import type { DetailedGapStats, PhoenixDataClient } from "./phoenix";
import { summarize } from "./phoenix/gaps";
import { macroTopicOf, scanPositions, statsForCatalyst } from "./scan";
import type { Catalyst, Position } from "./types";

const POSITION: Position = {
  wallet: "w",
  subaccountIndex: 0,
  symbol: "BTC",
  assetClass: "crypto",
  size: 1,
  entryPrice: 100,
  markPrice: 100,
  collateral: 10,
  leverage: 10,
  maxLeverage: 20,
  maintenanceMargin: 2.5,
  liquidationPrice: 92,
};

const FOMC_CATALYST: Catalyst = {
  symbol: "BTC",
  kind: "macro",
  startsAt: "2026-12-09T19:00:00.000Z",
  endsAt: "2026-12-09T21:00:00.000Z",
  label: "FOMC decision (with projections)",
  source: "macro_static",
};

const CPI_CATALYST: Catalyst = {
  symbol: "BTC",
  kind: "macro",
  startsAt: "2026-12-10T13:30:00.000Z",
  endsAt: "2026-12-10T15:30:00.000Z",
  label: "US CPI (Nov 2026)",
  source: "macro_static",
};

describe("macro topic splitting in scan", () => {
  it("recognizes FOMC and CPI catalyst labels", () => {
    expect(macroTopicOf("FOMC decision (with projections)")).toBe("FOMC");
    expect(macroTopicOf("US CPI (Nov 2026)")).toBe("CPI");
    expect(macroTopicOf("BTC weekend market close")).toBeNull();
  });

  it("scores FOMC and CPI catalysts on their own past moves instead of pooled macro stats", async () => {
    const pooled: DetailedGapStats = summarize("BTC", "macro", [
      { startsAt: "2026-01-28T19:00:00.000Z", endsAt: "2026-01-28T21:00:00.000Z", move: -0.12, up: 0.01, down: -0.12, source: "phoenix_mark_1h", complete: true, note: "FOMC decision" },
      { startsAt: "2026-03-18T18:00:00.000Z", endsAt: "2026-03-18T20:00:00.000Z", move: -0.1, up: 0.01, down: -0.1, source: "phoenix_mark_1h", complete: true, note: "FOMC decision (with projections)" },
      { startsAt: "2026-04-29T18:00:00.000Z", endsAt: "2026-04-29T20:00:00.000Z", move: -0.09, up: 0.01, down: -0.09, source: "phoenix_mark_1h", complete: true, note: "FOMC decision" },
      { startsAt: "2026-01-13T13:30:00.000Z", endsAt: "2026-01-13T15:30:00.000Z", move: -0.01, up: 0.01, down: -0.01, source: "phoenix_mark_30m", complete: true, note: "US CPI (Dec 2025)" },
      { startsAt: "2026-02-13T13:30:00.000Z", endsAt: "2026-02-13T15:30:00.000Z", move: -0.02, up: 0.01, down: -0.02, source: "phoenix_mark_30m", complete: true, note: "US CPI (Jan 2026)" },
      { startsAt: "2026-03-11T12:30:00.000Z", endsAt: "2026-03-11T14:30:00.000Z", move: -0.015, up: 0.01, down: -0.015, source: "phoenix_mark_30m", complete: true, note: "US CPI (Feb 2026)" },
    ]);

    expect(statsForCatalyst(FOMC_CATALYST, pooled).samples).toBe(3);
    expect(statsForCatalyst(CPI_CATALYST, pooled).samples).toBe(3);

    const data: PhoenixDataClient = {
      loadPositions: async () => [POSITION],
      loadCatalysts: async () => [FOMC_CATALYST, CPI_CATALYST],
      loadGapStats: async () => pooled,
      market: async () => {
        throw new Error("unused");
      },
      clearCache: () => {},
    };

    const [scan] = await scanPositions(data, [POSITION], { now: new Date("2026-12-07T00:00:00Z") });
    const fomc = scan.assessments.find((a) => a.catalyst.label.includes("FOMC"))!;
    const cpi = scan.assessments.find((a) => a.catalyst.label.includes("CPI"))!;
    expect(fomc.stats.samples).toBe(3);
    expect(fomc.historicalHitRate).toBe(1);
    expect(fomc.level).toBe("danger");

    expect(cpi.stats.samples).toBe(3);
    expect(cpi.historicalHitRate).toBe(0);
    expect(cpi.level).toBe("safe");
  });
});
