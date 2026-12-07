import type { Position } from "../types";

export function maintenanceRatio(p: Position): number {
  const notional = Math.abs(p.size) * p.markPrice;
  if (notional <= 0) return 0;
  return p.maintenanceMargin / notional;
}

// Solves C + q(P - E) = m*|q|*P for P.
export function liquidationPrice(size: number, entryPrice: number, collateral: number, m: number): number | null {
  if (size === 0) return null;
  const denom = size - m * Math.abs(size);
  if (size > 0 && denom <= 0) return null;
  const price = (size * entryPrice - collateral) / denom;
  if (!Number.isFinite(price) || price <= 0) return null;
  return price;
}

export function collateralForLiquidationPrice(size: number, entryPrice: number, liqPrice: number, m: number): number {
  return size * entryPrice - liqPrice * (size - m * Math.abs(size));
}

// Collateral consistent with Phoenix's own liquidation price when present, else the reported collateral.
export function effectiveCollateral(p: Position): number {
  if (p.liquidationPrice !== null && p.size !== 0) {
    return collateralForLiquidationPrice(p.size, p.entryPrice, p.liquidationPrice, maintenanceRatio(p));
  }
  return p.collateral;
}

export function equityAtMark(p: Position): number {
  return effectiveCollateral(p) + p.size * (p.markPrice - p.entryPrice);
}

export function distanceToLiquidation(size: number, markPrice: number, liqPrice: number | null): number | null {
  if (liqPrice === null || size === 0 || markPrice <= 0) return null;
  return size > 0 ? (markPrice - liqPrice) / markPrice : (liqPrice - markPrice) / markPrice;
}

export function currentLiquidationPrice(p: Position): number | null {
  if (p.liquidationPrice !== null) return p.liquidationPrice;
  if (p.liquidationSource === "none") return null;
  return liquidationPrice(p.size, p.entryPrice, p.collateral, maintenanceRatio(p));
}

// Re-marks the position at the current mark so realized PnL from a partial close stays in collateral.
export function projectLiquidationPrice(p: Position, newSize: number, collateralDelta = 0): number | null {
  return liquidationPrice(newSize, p.markPrice, equityAtMark(p) + collateralDelta, maintenanceRatio(p));
}

export function projectDistance(p: Position, newSize: number, collateralDelta = 0): number | null {
  return distanceToLiquidation(newSize, p.markPrice, projectLiquidationPrice(p, newSize, collateralDelta));
}

export function collateralForDistance(p: Position, distance: number): number {
  const target = p.size > 0 ? Math.max(0, p.markPrice * (1 - distance)) : p.markPrice * (1 + distance);
  const needed = collateralForLiquidationPrice(p.size, p.markPrice, target, maintenanceRatio(p));
  return needed - equityAtMark(p);
}
