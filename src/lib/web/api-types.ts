import type { BuiltTx, Catalyst, FixPlan, Position, RiskAssessment } from "@/lib/types";

export interface WebPositionScan {
  position: Position;
  assessments: RiskAssessment[];
  worst: RiskAssessment | null;
  fixes: FixPlan[];
  error?: string;
}

export interface WebWalletScan {
  wallet: string;
  scannedAt: string;
  horizonDays: number;
  durationMs: number;
  positions: WebPositionScan[];
}

export type ScanEvent =
  | { type: "start"; wallet: string; total: number; horizonDays: number }
  | { type: "position"; done: number; total: number; scan: WebPositionScan }
  | { type: "done"; scan: WebWalletScan }
  | { type: "error"; error: string; code: string };

export interface ApiError {
  error: string;
  code: string;
}

export interface FixRequest {
  wallet: string;
  symbol: string;
  subaccountIndex?: number;
  plan: Pick<FixPlan, "kind" | "sizeDelta" | "collateralDelta">;
}

export interface SimulationExplanation {
  headline: string;
  detail: string;
  keyLog: string | null;
  program: string | null;
  errorName: string | null;
}

export interface FixResponse extends BuiltTx {
  plan: FixPlan;
  position: Position;
  rpc: string;
  explanation: SimulationExplanation;
}

export interface UpcomingCatalyst extends Catalyst {
  name: string | null;
  time: "amc" | "bmo" | null;
}

export interface CatalystsResponse {
  generatedAt: string;
  catalysts: UpcomingCatalyst[];
}

export interface ReplayBar {
  t: number;
  o: number;
  h: number;
  l: number;
  c: number;
}

export interface ReplayScenario {
  id: string;
  label: string;
  kind: "original" | FixPlan["kind"];
  size: number;
  collateral: number;
  liquidationPrice: number | null;
  distance: number | null;
  liquidatedAt: number | null;
  liquidatedIndex: number | null;
  closestDistance: number | null;
}

export interface ReplayResponse {
  event: {
    id: string;
    symbol: string;
    name: string;
    date: string;
    time: "amc" | "bmo";
    side: "long" | "short";
    windowStart: number;
    windowEnd: number;
  };
  entry: { t: number; price: number; index: number };
  leverage: number;
  notional: number;
  maintenanceRatio: number;
  worstMove: number;
  worstIndex: number;
  source: "phoenix_live" | "fixture";
  historySamples: number;
  bars: ReplayBar[];
  scenarios: ReplayScenario[];
}

export interface BoardMarket {
  symbol: string;
  name: string | null;
  assetClass: import("@/lib/types").AssetClass;
  maxLeverage: number;
  maintenance: number;
  mark: number | null;
  dayChange: number | null;
  openInterestUsd: number | null;
  dayVolumeUsd: number | null;
  nextEarnings: string | null;
  nextEarningsEnd: string | null;
}

export interface BoardResponse {
  generatedAt: string;
  markets: BoardMarket[];
}

export interface MacroOddsResponse {
  generatedAt: string;
  odds: import("@/lib/kalshi").MacroOdds[];
}
