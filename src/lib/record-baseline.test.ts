import { describe, expect, it } from "vitest";
import type { CandleBar } from "./phoenix/client";
import { capture, resolveCall, toPublic, type ScannedTrader } from "./record";
import type { PositionScan } from "./scan";
import type { Catalyst, Position, RiskLevel } from "./types";

const NOW = new Date("2026-12-04T03:00:00Z");
const weekend: Catalyst = {
  symbol: "AVGO",
  kind: "weekend",
  startsAt: "2026-12-05T01:00:00Z",
  endsAt: "2026-12-06T23:00:00Z",
  label: "AVGO weekend",
  source: "phoenix_calendar",
};

function makeScan(posOverrides: Partial<Position>, level: RiskLevel, distanceToLiq: number | null): PositionScan {
  const position: Position = {
    wallet: "W1",
    subaccountIndex: 0,
    symbol: "AVGO",
    assetClass: "equities",
    size: 10,
    entryPrice: 100,
    markPrice: 100,
    collateral: 100,
    leverage: 10,
    maxLeverage: 10,
    maintenanceMargin: 50,
    liquidationPrice: 96.3,
    ...posOverrides,
  };
  const assessment = {
    position,
    catalyst: weekend,
    stats: { symbol: position.symbol, kind: weekend.kind, samples: 4, moves: [], p50: 0, p90: 0, max: 0 },
    distanceToLiq,
    historicalHitRate: 0.5,
    level,
    reasons: [],
  };
  return { position, assessments: [assessment], worst: assessment, fixes: [] };
}

const bar = (iso: string, close: number, high: number, low: number): CandleBar => ({
  time: Date.parse(iso),
  markOpen: close,
  markHigh: high,
  markLow: low,
  markClose: close,
});

describe("record effective liquidation price, shared baseline, and leverage formatting", () => {
  it("stores effective liquidation price when Phoenix omitted margin and null when liquidationSource is none", () => {
    const unknownScan = makeScan({ liquidationPrice: null, liquidationSource: "unknown" }, "danger", 1 - 900 / 950);
    const noneScan = makeScan({ symbol: "AAPL", liquidationPrice: null, liquidationSource: "none" }, "safe", null);
    const traders: ScannedTrader[] = [{ wallet: "W1", scans: [unknownScan, noneScan] }];
    const [rec] = capture(
      [],
      traders,
      [{ wallet: "W1", positions: [{ subaccountIndex: 0, symbol: "AVGO" }, { subaccountIndex: 0, symbol: "AAPL" }] }],
      NOW,
    );
    const avgo = rec.calls.find((c) => c.symbol === "AVGO")!;
    const aapl = rec.calls.find((c) => c.symbol === "AAPL")!;
    expect(avgo.liqPrice).toBeCloseTo(900 / 9.5, 10);
    expect(aapl.liqPrice).toBeNull();
  });

  it("rebases resolved distance to the pre-close baseline so distance and adverseMove cannot contradict", () => {
    const traders: ScannedTrader[] = [{ wallet: "W1", scans: [makeScan({ markPrice: 100, liquidationPrice: 96.3 }, "danger", 0.037)] }];
    const [rec] = capture([], traders, [{ wallet: "W1", positions: [{ subaccountIndex: 0, symbol: "AVGO" }] }], NOW);
    const bars = [
      bar("2026-12-04T23:00:00Z", 96.5, 97, 96.4),
      bar("2026-12-06T00:00:00Z", 96.2, 96.5, 96.1),
    ];
    const outcome = resolveCall(rec.calls[0], bars, new Date("2026-12-08T00:00:00Z"))!;
    expect(outcome.reached).toBe(true);
    expect(outcome.adverseMove).toBeCloseTo(96.1 / 96.5 - 1, 10);

    const pub = toPublic({ ...rec, calls: [{ ...rec.calls[0], outcome }] }, new Date("2026-12-08T00:00:00Z"));
    const call = pub.calls[0];
    expect(call.distance).toBeCloseTo((96.5 - 96.3) / 96.5, 10);
    expect(-call.outcome!.adverseMove).toBeGreaterThanOrEqual(call.distance!);
  });

  it("maps non-finite leverage to null in public calls", () => {
    const traders: ScannedTrader[] = [
      { wallet: "W1", scans: [makeScan({ leverage: Infinity }, "danger", 0.037)] },
    ];
    const [rec] = capture([], traders, [{ wallet: "W1", positions: [{ subaccountIndex: 0, symbol: "AVGO" }] }], NOW);
    const pub = toPublic(rec, NOW);
    expect(pub.calls[0].leverage).toBeNull();
  });
});
