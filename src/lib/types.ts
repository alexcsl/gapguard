export type AssetClass = "equities" | "commodities" | "crypto" | "fx" | "preipo";

export type LiquidationSource = "exchange" | "none" | "unknown";

export interface Position {
  wallet: string;
  subaccountIndex: number;
  symbol: string;
  assetClass: AssetClass;
  size: number;
  entryPrice: number;
  markPrice: number;
  collateral: number;
  leverage: number;
  maxLeverage: number;
  maintenanceMargin: number;
  liquidationPrice: number | null;
  liquidationSource?: LiquidationSource;
}

export type CatalystKind = "earnings" | "weekend" | "session_open" | "macro";

export interface Catalyst {
  symbol: string;
  kind: CatalystKind;
  startsAt: string;
  endsAt: string;
  label: string;
  source: "phoenix_metadata" | "phoenix_calendar" | "macro_static";
}

export interface GapStats {
  symbol: string;
  kind: CatalystKind;
  samples: number;
  moves: number[];
  /** Per-sample largest rise and largest fall, aligned with `moves`. A long is hurt by `downs`, a short by `ups`. */
  ups?: number[];
  downs?: number[];
  p50: number;
  p90: number;
  max: number;
}

export type RiskLevel = "safe" | "watch" | "danger";

export interface RiskAssessment {
  position: Position;
  catalyst: Catalyst;
  stats: GapStats;
  distanceToLiq: number | null;
  historicalHitRate: number | null;
  level: RiskLevel;
  reasons: string[];
}

export type FixKind = "reduce" | "add_collateral" | "hedge";

export interface FixPlan {
  kind: FixKind;
  description: string;
  sizeDelta: number;
  collateralDelta: number;
  newDistanceToLiq: number | null;
  newHitRate: number | null;
}

export interface BuiltTx {
  base64: string;
  simulation: { ok: boolean; logs: string[]; error: string | null; unitsConsumed: number | null };
}

export interface Subscription {
  wallet: string;
  telegramChatId: string;
  leadTimeMinutes: number;
  minLevel: RiskLevel;
}

export const MIN_SAMPLES_FOR_HIT_RATE = 3;
