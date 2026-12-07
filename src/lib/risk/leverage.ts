import { countHits } from "./assess";
import { distanceToLiquidation, liquidationPrice } from "./liquidation";

export type Side = 1 | -1;

const DEFAULT_MAINTENANCE_BPS = 5000;
const LEVERAGE_STEP = 0.5;

/** Maintenance margin as a fraction of notional: maintenanceBps of the initial margin at max leverage. */
export function maintenanceFraction(maxLeverage: number, maintenanceBps = DEFAULT_MAINTENANCE_BPS): number {
  return maxLeverage > 0 ? maintenanceBps / 10_000 / maxLeverage : 0;
}

/** Adverse move that liquidates a fresh position opened at `leverage`, or null if it cannot be liquidated. */
export function distanceAtLeverage(leverage: number, side: Side, m: number): number | null {
  if (leverage <= 0) return null;
  return distanceToLiquidation(side, 1, liquidationPrice(side, 1, 1 / leverage, m));
}

export function hitsAtLeverage(moves: number[], leverage: number, side: Side, m: number): number {
  return countHits(moves, side, distanceAtLeverage(leverage, side, m));
}

/** Highest leverage, in 0.5x steps down to 1x, at which at most `allowedHits` past moves reach liquidation, or null if none survives. */
export function maxSurvivingLeverage(moves: number[], side: Side, m: number, maxLeverage: number, allowedHits = 0): number | null {
  for (let lev = Math.floor(maxLeverage / LEVERAGE_STEP) * LEVERAGE_STEP; lev >= 1; lev -= LEVERAGE_STEP) {
    if (hitsAtLeverage(moves, lev, side, m) <= allowedHits) return lev;
  }
  return null;
}
