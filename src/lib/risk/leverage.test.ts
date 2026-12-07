import { describe, expect, it } from "vitest";
import { distanceAtLeverage, hitsAtLeverage, maintenanceFraction, maxSurvivingLeverage } from "./leverage";

const m = maintenanceFraction(10, 5000);

describe("leverage", () => {
  it("uses half the initial margin at max leverage as maintenance", () => {
    expect(m).toBeCloseTo(0.05);
  });

  it("liquidates a 10x long after about a 5% drop and a short after about a 4.8% rise", () => {
    expect(distanceAtLeverage(10, 1, m)).toBeCloseTo(0.05 / 0.95, 6);
    expect(distanceAtLeverage(10, -1, m)).toBeCloseTo(0.05 / 1.05, 6);
  });

  it("cannot liquidate a 1x long", () => {
    expect(distanceAtLeverage(1, 1, m)).toBeNull();
  });

  it("counts only adverse moves", () => {
    const moves = [-0.13, -0.02, 0.13, 0.06];
    expect(hitsAtLeverage(moves, 10, 1, m)).toBe(1);
    expect(hitsAtLeverage(moves, 10, -1, m)).toBe(2);
  });

  it("finds the highest leverage that survived every past move", () => {
    const moves = [-0.13, -0.02, 0.04];
    const lev = maxSurvivingLeverage(moves, 1, m, 10);
    expect(lev).toBe(5.5);
    expect(hitsAtLeverage(moves, lev!, 1, m)).toBe(0);
    expect(hitsAtLeverage(moves, lev! + 0.5, 1, m)).toBeGreaterThan(0);
    expect(maxSurvivingLeverage([0.2], 1, m, 10)).toBe(10);
  });

  it("returns null when even 1x is liquidated", () => {
    expect(maxSurvivingLeverage([1.0], -1, m, 10)).toBeNull();
    expect(maxSurvivingLeverage([0.8], -1, m, 10)).toBe(1);
    expect(maxSurvivingLeverage([], 1, m, 10)).toBe(10);
  });

  it("allows a number of hits when asked", () => {
    const moves = [-0.3, -0.06, -0.01];
    expect(maxSurvivingLeverage(moves, 1, m, 10, 1)).toBe(9);
    expect(maxSurvivingLeverage(moves, 1, m, 10)).toBe(2.5);
  });
});
