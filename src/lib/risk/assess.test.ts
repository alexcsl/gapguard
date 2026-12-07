import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { Catalyst, GapStats, Position } from "../types";
import { assessRisk, fixPlans, hitRate } from "./index";

function position(overrides: Partial<Position> = {}): Position {
  const base: Position = {
    wallet: "w",
    subaccountIndex: 0,
    symbol: "CRM",
    assetClass: "equities",
    size: 10,
    entryPrice: 100,
    markPrice: 100,
    collateral: 100,
    leverage: 10,
    maxLeverage: 10,
    maintenanceMargin: 0,
    liquidationPrice: null,
    ...overrides,
  };
  if (overrides.maintenanceMargin === undefined) {
    base.maintenanceMargin = 0.05 * Math.abs(base.size) * base.markPrice;
  }
  return base;
}

function stats(moves: number[], overrides: Partial<GapStats> = {}): GapStats {
  const mags = moves.map((m) => Math.abs(m)).sort((a, b) => a - b);
  const at = (q: number) => (mags.length ? mags[Math.min(mags.length - 1, Math.floor(q * mags.length))] : 0);
  return { symbol: "CRM", kind: "earnings", samples: moves.length, moves, p50: at(0.5), p90: at(0.9), max: at(1), ...overrides };
}

const earnings: Catalyst = {
  symbol: "CRM",
  kind: "earnings",
  startsAt: "2026-12-02T21:00:00Z",
  endsAt: "2026-12-03T17:00:00Z",
  label: "CRM earnings, after close",
  source: "phoenix_metadata",
};

const weekend: Catalyst = { ...earnings, kind: "weekend", label: "Weekend closed market", startsAt: "2026-12-05T01:00:00Z" };

describe("hitRate", () => {
  it("is null with zero or too few samples", () => {
    expect(hitRate(stats([]), 10, 0.05)).toBeNull();
    expect(hitRate(stats([-0.2, -0.2]), 10, 0.05)).toBeNull();
  });

  it("counts only moves against the position", () => {
    const s = stats([-0.1, 0.12, -0.03]);
    expect(hitRate(s, 10, 0.05)).toBeCloseTo(1 / 3, 12);
    expect(hitRate(s, -10, 0.05)).toBeCloseTo(1 / 3, 12);
    expect(hitRate(s, -10, 0.15)).toBe(0);
  });

  it("counts a move exactly at the threshold as a hit", () => {
    expect(hitRate(stats([-0.1, 0.02, 0.03]), 10, 0.1)).toBeCloseTo(1 / 3, 12);
  });

  it("scores a long on each event's fall even when the rise was larger", () => {
    const s = stats([0.08, 0.02, 0.03], { ups: [0.08, 0.02, 0.03], downs: [-0.06, -0.01, 0] });
    expect(hitRate(s, 10, 0.05)).toBeCloseTo(1 / 3, 12);
    expect(hitRate(s, -10, 0.05)).toBeCloseTo(1 / 3, 12);
    expect(hitRate(s, -10, 0.09)).toBe(0);
  });
});

describe("assessRisk", () => {
  it("flags danger from history and explains it", () => {
    const a = assessRisk(position(), earnings, stats([-0.08, -0.06, 0.04, -0.02]));
    expect(a.distanceToLiq).toBeCloseTo(1 - 0.9 / 0.95, 10);
    expect(a.historicalHitRate).toBe(0.5);
    expect(a.level).toBe("danger");
    expect(a.reasons).toEqual([
      "CRM earnings, after close on Dec 2",
      "Liquidation is 5.3% away",
      "2 of 4 past earnings reports would reach it",
    ]);
  });

  it("does not flag low-leverage crypto as danger on a macro release", () => {
    const fomc: Catalyst = { ...earnings, symbol: "ETH", kind: "macro", label: "FOMC decision", source: "macro_static" };
    const p = position({ symbol: "ETH", assetClass: "crypto", maxLeverage: 5, liquidationPrice: 83 });
    expect(assessRisk(p, fomc, stats([], { kind: "macro" })).level).toBe("safe");
    expect(assessRisk(position({ assetClass: "crypto", liquidationPrice: 95 }), fomc, stats([], { kind: "macro" })).level).toBe("danger");
  });

  it("is safe when the history never comes close", () => {
    const p = position({ collateral: 400 });
    const a = assessRisk(p, earnings, stats([-0.03, 0.02, -0.04, 0.05]));
    expect(a.level).toBe("safe");
    expect(fixPlans(a)).toEqual([]);
  });

  it("uses the weekend price cap when history is short", () => {
    const p = position({ maxLeverage: 20, liquidationPrice: 96 });
    const a = assessRisk(p, weekend, stats([-0.01], { kind: "weekend" }));
    expect(a.historicalHitRate).toBeNull();
    expect(a.level).toBe("danger");
    expect(a.reasons).toContain("Only 1 past weekend on Phoenix, using the 5.0% weekend price cap as a guide, the reopen can jump further");
  });

  it("is watch inside twice the bound without history", () => {
    const p = position({ maxLeverage: 20, liquidationPrice: 92 });
    const a = assessRisk(p, weekend, stats([], { kind: "weekend" }));
    expect(a.level).toBe("watch");
    expect(a.reasons[2]).toMatch(/^No past weekends on Phoenix/);
  });

  it("treats a short squeeze as the adverse side", () => {
    const p = position({ size: -10 });
    const a = assessRisk(p, earnings, stats([0.13, -0.2, -0.15, -0.1]));
    expect(a.distanceToLiq).toBeCloseTo(1.1 / 1.05 - 1, 10);
    expect(a.historicalHitRate).toBe(0.25);
    expect(a.level).toBe("danger");
  });

  it("has no liquidation and stays safe for an unlevered long", () => {
    const a = assessRisk(position({ collateral: 1000 }), earnings, stats([-0.5, -0.5, -0.5]));
    expect(a.distanceToLiq).toBeNull();
    expect(a.level).toBe("safe");
    expect(fixPlans(a)).toEqual([]);
  });

  it("has no liquidation and stays safe when Phoenix reports no liquidation", () => {
    const a = assessRisk(position({ collateral: 100, liquidationPrice: null, liquidationSource: "none" }), earnings, stats([-0.5, -0.5, -0.5]));
    expect(a.distanceToLiq).toBeNull();
    expect(a.level).toBe("safe");
    expect(fixPlans(a)).toEqual([]);
  });

  it("explains two-sided magnitude when past moves were only in the opposite direction", () => {
    const a = assessRisk(position({ liquidationPrice: 97 }), weekend, stats([0.04, 0.05, 0.06], { kind: "weekend" }));
    expect(a.level).toBe("danger");
    expect(a.historicalHitRate).toBe(0);
    expect(a.reasons[2]).toContain("3 of 3 past weekends moved at least 3.0% in the other direction");
  });
});

describe("fixPlans", () => {
  it("orders reduce plans before collateral and reports hit rates", () => {
    const a = assessRisk(position(), earnings, stats([-0.08, -0.06, 0.04, -0.02]));
    const plans = fixPlans(a);
    expect(plans.map((p) => p.kind)).toEqual(["reduce", "reduce", "reduce", "add_collateral"]);
    expect(plans.map((p) => p.sizeDelta)).toEqual([-2.5, -5, -7.5, 0]);
    expect(plans[1].description).toBe("Cut size 50%: liquidation moves from 5.3% to 15.8% away, 0 of 4 past moves reach it");
    expect(plans[1].newHitRate).toBe(0);
    const add = plans[3];
    expect(Number.isInteger(add.collateralDelta)).toBe(true);
    expect(add.newDistanceToLiq!).toBeGreaterThan(0.1 * 1.2 - 1e-9);
  });

  it("reduces a short toward zero", () => {
    const a = assessRisk(position({ size: -10 }), earnings, stats([0.13, -0.2, -0.15, -0.1]));
    const reduce = fixPlans(a).filter((p) => p.kind === "reduce");
    expect(reduce.length).toBeGreaterThan(0);
    for (const plan of reduce) expect(plan.sizeDelta).toBeGreaterThan(0);
  });

  it("sizes add_collateral to clear 2x bound and reach safe when history is thin", () => {
    const p = position({ collateral: 200 });
    const s = stats([], { kind: "earnings" });
    const a = assessRisk(p, earnings, s);
    expect(a.level).toBe("watch");
    const add = fixPlans(a).find((x) => x.kind === "add_collateral");
    expect(add).toBeDefined();
    expect(add!.newDistanceToLiq!).toBeGreaterThan(0.2);
    const fixed = { ...p, collateral: p.collateral + add!.collateralDelta };
    expect(assessRisk(fixed, earnings, s).level).toBe("safe");
  });

  it("clamps add_collateral at full collateral when 2x bound exceeds 100% for a long", () => {
    const p = position({ maxLeverage: 2, collateral: 300, maintenanceMargin: 250 });
    const s = stats([], { kind: "weekend" });
    const a = assessRisk(p, weekend, s);
    expect(a.level).toBe("danger");
    const add = fixPlans(a).find((x) => x.kind === "add_collateral");
    expect(add).toBeDefined();
    expect(add!.collateralDelta).toBe(700);
    expect(add!.newDistanceToLiq).toBeNull();
  });
});

describe("CRM Dec 2 earnings replay", () => {
  const candles = JSON.parse(readFileSync(join(process.cwd(), "fixtures/candles/CRM-1h.json"), "utf8")) as {
    bars: { time: number; markClose: number; markLow: number }[];
  };
  const releaseAt = Date.parse("2026-12-02T21:00:00Z");
  const before = candles.bars.filter((b) => b.time < releaseAt).at(-1)!;
  const after = candles.bars.filter((b) => b.time >= releaseAt).slice(0, 20);
  const crmMove = Math.min(...after.map((b) => b.markLow)) / before.markClose - 1;

  const entry = 192.66;
  const size = 10;
  const p = position({
    size,
    entryPrice: entry,
    markPrice: entry,
    collateral: (size * entry) / 10,
    maintenanceMargin: 0.05 * size * entry,
  });
  const s = stats([crmMove]);

  it("finds the -13% move in the fixture", () => {
    expect(crmMove).toBeLessThan(-0.125);
    expect(crmMove).toBeGreaterThan(-0.135);
  });

  it("is danger for a 10x long and the 75% cut or added collateral clears it", () => {
    const a = assessRisk(p, earnings, s);
    expect(a.level).toBe("danger");
    expect(a.historicalHitRate).toBeNull();
    expect(a.distanceToLiq!).toBeLessThan(Math.abs(crmMove));

    const plans = fixPlans(a);
    const cut75 = plans.find((x) => x.kind === "reduce" && x.sizeDelta === -7.5);
    const add = plans.find((x) => x.kind === "add_collateral");
    expect(cut75).toBeDefined();
    expect(add).toBeDefined();
    for (const plan of [cut75!, add!]) {
      expect(plan.newDistanceToLiq!).toBeGreaterThan(Math.abs(crmMove));
      const fixed = { ...p, size: p.size + plan.sizeDelta, collateral: p.collateral + plan.collateralDelta };
      fixed.maintenanceMargin = 0.05 * Math.abs(fixed.size) * entry;
      expect(assessRisk(fixed, earnings, s).level).not.toBe("danger");
    }
    expect(plans.some((x) => x.sizeDelta === -2.5)).toBe(false);
  });
});
