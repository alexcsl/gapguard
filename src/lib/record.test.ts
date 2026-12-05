import { describe, expect, it } from "vitest";
import type { CandleBar } from "./phoenix/client";
import { capture, isResolvable, resolveCall, toPublic, type ScannedTrader } from "./record";
import type { PositionScan } from "./scan";
import type { Catalyst, RiskLevel } from "./types";

const H = 3_600_000;
const NOW = new Date("2026-12-04T03:00:00Z");
const weekend: Catalyst = {
  symbol: "AVGO",
  kind: "weekend",
  startsAt: "2026-12-05T01:00:00Z",
  endsAt: "2026-12-06T23:00:00Z",
  label: "AVGO weekend",
  source: "phoenix_calendar",
};
const fomc: Catalyst = { ...weekend, kind: "macro", startsAt: "2026-12-09T19:00:00Z", endsAt: "2026-12-09T20:00:00Z", label: "FOMC" };

function scan(symbol: string, size: number, level: RiskLevel, catalysts: Catalyst[], liq = 90): PositionScan {
  const position = {
    wallet: "w",
    subaccountIndex: 0,
    symbol,
    assetClass: "equities" as const,
    size,
    entryPrice: 100,
    markPrice: 100,
    collateral: 0,
    leverage: 10,
    maxLeverage: 10,
    maintenanceMargin: 0,
    liquidationPrice: liq,
  };
  const assessments = catalysts.map((catalyst) => ({
    position,
    catalyst,
    stats: { symbol, kind: catalyst.kind, samples: 4, moves: [], p50: 0, p90: 0, max: 0 },
    distanceToLiq: 0.1,
    historicalHitRate: 0.75,
    level,
    reasons: [],
  }));
  return { position, assessments, worst: assessments[0] ?? null, fixes: [] };
}

const bar = (iso: string, open: number, high: number, low: number, close: number): CandleBar => ({
  time: Date.parse(iso),
  markOpen: open,
  markHigh: high,
  markLow: low,
  markClose: close,
});

describe("prediction record", () => {
  it("records calls for catalysts within 48 hours only, without wallet data in public output", () => {
    const traders: ScannedTrader[] = [{ wallet: "W1", scans: [scan("AVGO", 5, "danger", [weekend, fomc])] }];
    const records = capture([], traders, [{ wallet: "W1", positions: [{ subaccountIndex: 0, symbol: "AVGO" }] }], NOW);
    expect(records.map((r) => r.label)).toEqual(["Weekend market close"]);
    const pub = toPublic(records[0], NOW);
    expect(pub.status).toBe("upcoming");
    expect(pub.tally.danger.calls).toBe(1);
    expect(JSON.stringify(pub)).not.toContain("W1");
  });

  it("marks positions cut or closed before the event", () => {
    const first = capture([], [{ wallet: "W1", scans: [scan("AVGO", 10, "danger", [weekend]), scan("NVDA", 4, "watch", [weekend])] }], [
      { wallet: "W1", positions: [{ subaccountIndex: 0, symbol: "AVGO" }, { subaccountIndex: 0, symbol: "NVDA" }] },
    ], NOW);
    const later = new Date(NOW.getTime() + H);
    const second = capture(first, [{ wallet: "W1", scans: [scan("AVGO", 4, "watch", [weekend])] }], [
      { wallet: "W1", positions: [{ subaccountIndex: 0, symbol: "AVGO" }] },
    ], later);
    const calls = second[0].calls;
    const avgo = calls.find((c) => c.symbol === "AVGO")!;
    expect(avgo.exit).toMatchObject({ kind: "reduced", kept: 0.4 });
    expect(avgo.level).toBe("danger");
    expect(avgo.liqPrice).toBe(90);
    expect(avgo.peakSize).toBe(10);
    expect(avgo.firstCalledAt).toBe(NOW.toISOString());
    expect(calls.find((c) => c.symbol === "NVDA")!.exit?.kind).toBe("closed");
  });

  it("does not mark a call closed when its wallet was not read", () => {
    const first = capture([], [{ wallet: "W1", scans: [scan("AVGO", 10, "danger", [weekend])] }], [
      { wallet: "W1", positions: [{ subaccountIndex: 0, symbol: "AVGO" }] },
    ], NOW);
    const second = capture(first, [], [], new Date(NOW.getTime() + H));
    expect(second[0].calls[0].exit).toBeUndefined();
  });

  it("resolves a long against the lowest mark through the event", () => {
    const [record] = capture([], [{ wallet: "W1", scans: [scan("AVGO", 5, "danger", [weekend])] }], [
      { wallet: "W1", positions: [{ subaccountIndex: 0, symbol: "AVGO" }] },
    ], NOW);
    const call = record.calls[0];
    const after = new Date(Date.parse(weekend.endsAt) + 4 * H);
    expect(isResolvable(call, NOW)).toBe(false);
    expect(isResolvable(call, after)).toBe(true);
    const bars = [
      bar("2026-12-04T23:00:00Z", 100, 101, 99, 100),
      bar("2026-12-05T01:00:00Z", 100, 100, 97, 98),
      bar("2026-12-06T23:00:00Z", 98, 99, 88, 89),
      bar("2026-12-07T05:00:00Z", 89, 120, 50, 100),
    ];
    const outcome = resolveCall(call, bars, after)!;
    expect(outcome.baseline).toBe(100);
    expect(outcome.worstPrice).toBe(88);
    expect(outcome.adverseMove).toBeCloseTo(-0.12, 10);
    expect(outcome.reached).toBe(true);
  });

  it("resolves a short against the highest mark and reports a miss", () => {
    const [record] = capture([], [{ wallet: "W1", scans: [scan("AVGO", -5, "danger", [weekend], 110)] }], [
      { wallet: "W1", positions: [{ subaccountIndex: 0, symbol: "AVGO" }] },
    ], NOW);
    const bars = [bar("2026-12-04T23:00:00Z", 100, 101, 99, 100), bar("2026-12-06T00:00:00Z", 100, 105, 95, 104)];
    const outcome = resolveCall(record.calls[0], bars, new Date("2026-12-08T00:00:00Z"))!;
    expect(outcome.worstPrice).toBe(105);
    expect(outcome.reached).toBe(false);
  });

  it("counts only positions held into the event as liquidated", () => {
    const [record] = capture([], [{ wallet: "W1", scans: [scan("AVGO", 5, "danger", [weekend]), scan("NVDA", 5, "danger", [weekend])] }], [
      { wallet: "W1", positions: [{ subaccountIndex: 0, symbol: "AVGO" }, { subaccountIndex: 0, symbol: "NVDA" }] },
    ], NOW);
    const outcome = { resolvedAt: NOW.toISOString(), baseline: 100, worstPrice: 80, adverseMove: -0.2, reached: true };
    const calls = record.calls.map((c) =>
      c.symbol === "NVDA" ? { ...c, exit: { kind: "closed" as const, at: NOW.toISOString(), kept: 0 }, outcome } : { ...c, outcome },
    );
    const tally = toPublic({ ...record, calls }, new Date("2026-12-08T00:00:00Z")).tally.danger;
    expect(tally).toMatchObject({ resolved: 2, reached: 2, liquidated: 1, exited: 1 });
  });

  it("returns null without a baseline before the event", () => {
    const [record] = capture([], [{ wallet: "W1", scans: [scan("AVGO", 5, "danger", [weekend])] }], [], NOW);
    expect(resolveCall(record.calls[0], [bar("2026-12-06T00:00:00Z", 100, 101, 99, 100)], new Date("2026-12-08T00:00:00Z"))).toBeNull();
  });
});
