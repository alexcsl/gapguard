import type { WalletScan } from "../scan";
import type { Catalyst, Position, RiskAssessment } from "../types";

export const WALLET = "BdHBxJjFrR8Ra6wQfp3P5VyinXm7u2EcJ1CRwtN38BBA";
export const NOW = new Date("2026-12-03T19:05:00Z");

export function fixturePosition(overrides: Partial<Position> = {}): Position {
  return {
    wallet: WALLET,
    subaccountIndex: 0,
    symbol: "AVGO",
    assetClass: "equities",
    size: 10,
    entryPrice: 400,
    markPrice: 400,
    collateral: 400,
    leverage: 10,
    maxLeverage: 20,
    maintenanceMargin: 100,
    liquidationPrice: 376,
    ...overrides,
  };
}

export function fixtureCatalyst(overrides: Partial<Catalyst> = {}): Catalyst {
  return {
    symbol: "AVGO",
    kind: "earnings",
    startsAt: "2026-12-03T21:00:00Z",
    endsAt: "2026-12-04T14:30:00Z",
    label: "AVGO earnings, after close",
    source: "phoenix_metadata",
    ...overrides,
  };
}

export function fixtureAssessment(overrides: Partial<RiskAssessment> = {}): RiskAssessment {
  return {
    position: fixturePosition(),
    catalyst: fixtureCatalyst(),
    stats: { symbol: "AVGO", kind: "earnings", samples: 4, moves: [0.08, -0.07, 0.12, -0.03], p50: 0.075, p90: 0.12, max: 0.12 },
    distanceToLiq: 0.06,
    historicalHitRate: 0.5,
    level: "danger",
    reasons: ["Liquidation is 6.0% away", "2 of 4 past earnings reports moved further against a long"],
    ...overrides,
  };
}

export function fixtureScan(assessments: RiskAssessment[], position = assessments[0]?.position ?? fixturePosition()): WalletScan {
  const worst = assessments[0] ?? null;
  return {
    wallet: position.wallet,
    scannedAt: NOW.toISOString(),
    horizonDays: 14,
    positions: [{ position, assessments, worst, fixes: [] }],
  };
}
