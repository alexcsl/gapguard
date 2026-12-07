import { describe, expect, it } from "vitest";
import type { Position } from "../types";
import {
  collateralForDistance,
  collateralForLiquidationPrice,
  currentLiquidationPrice,
  distanceToLiquidation,
  effectiveCollateral,
  liquidationPrice,
  maintenanceRatio,
  projectDistance,
  projectLiquidationPrice,
} from "./liquidation";

function position(overrides: Partial<Position> = {}): Position {
  const base: Position = {
    wallet: "w",
    subaccountIndex: 0,
    symbol: "TEST",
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

describe("liquidationPrice", () => {
  it("long: (10*100 - 100) / (10 - 0.05*10) = 94.7368", () => {
    expect(liquidationPrice(10, 100, 100, 0.05)).toBeCloseTo(900 / 9.5, 10);
  });

  it("short: (-10*100 - 100) / (-10 - 0.05*10) = 104.7619", () => {
    expect(liquidationPrice(-10, 100, 100, 0.05)).toBeCloseTo(1100 / 10.5, 10);
  });

  it("returns null for a fully collateralised long", () => {
    expect(liquidationPrice(10, 100, 1000, 0.05)).toBeNull();
    expect(liquidationPrice(10, 100, 1200, 0.05)).toBeNull();
  });

  it("returns null for zero size", () => {
    expect(liquidationPrice(0, 100, 100, 0.05)).toBeNull();
  });
});

describe("calibration", () => {
  it("reproduces Phoenix's liquidation price at the current size", () => {
    const p = position({ markPrice: 98, liquidationPrice: 95 });
    const m = maintenanceRatio(p);
    const c = effectiveCollateral(p);
    expect(c).toBeCloseTo(collateralForLiquidationPrice(10, 100, 95, m), 10);
    expect(liquidationPrice(p.size, p.entryPrice, c, m)).toBeCloseTo(95, 10);
    expect(projectLiquidationPrice(p, p.size)).toBeCloseTo(95, 10);
  });

  it("round-trips for a short", () => {
    const p = position({ size: -4, entryPrice: 50, markPrice: 51, liquidationPrice: 53.2, maintenanceMargin: 0.04 * 4 * 51 });
    expect(projectLiquidationPrice(p, p.size)).toBeCloseTo(53.2, 10);
  });

  it("falls back to reported collateral without a Phoenix liquidation price", () => {
    const p = position();
    expect(effectiveCollateral(p)).toBe(100);
    expect(projectLiquidationPrice(p, p.size)).toBeCloseTo(900 / 9.5, 10);
  });
  it("returns null when Phoenix explicitly reports no liquidation price", () => {
    const p = position({ liquidationPrice: null, liquidationSource: "none" });
    expect(currentLiquidationPrice(p)).toBeNull();
  });

  it("uses local formula when liquidationSource is unknown", () => {
    const p = position({ liquidationPrice: null, liquidationSource: "unknown" });
    expect(currentLiquidationPrice(p)).toBeCloseTo(900 / 9.5, 10);
  });
});

describe("distance and projections", () => {
  it("measures adverse distance for long and short", () => {
    expect(distanceToLiquidation(10, 100, 95)).toBeCloseTo(0.05, 12);
    expect(distanceToLiquidation(-10, 100, 105)).toBeCloseTo(0.05, 12);
    expect(distanceToLiquidation(10, 100, null)).toBeNull();
  });

  it("keeps realised PnL as collateral when cutting size", () => {
    const p = position({ markPrice: 110, maintenanceMargin: 0.05 * 10 * 110 });
    const equity = 100 + 10 * 10;
    expect(projectLiquidationPrice(p, 5)).toBeCloseTo((5 * 110 - equity) / (5 * 0.95), 10);
  });

  it("sizes collateral to hit a target distance", () => {
    for (const size of [10, -10]) {
      const p = position({ size });
      const delta = collateralForDistance(p, 0.2);
      expect(projectDistance(p, p.size, delta)).toBeCloseTo(0.2, 10);
    }
  });

  it("clamps long target price at zero when distance exceeds 100%", () => {
    const p = position({ size: 10, entryPrice: 100, markPrice: 100, collateral: 100 });
    expect(collateralForDistance(p, 1.2)).toBe(900);
    expect(projectLiquidationPrice(p, p.size, 900)).toBeNull();
  });
});
