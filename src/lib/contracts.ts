import type { BuiltTx, Catalyst, CatalystKind, FixPlan, GapStats, Position, RiskAssessment } from "./types";

export interface PhoenixData {
  loadPositions(wallet: string): Promise<Position[]>;
  loadCatalysts(symbol: string, horizonDays: number, now?: Date): Promise<Catalyst[]>;
  loadGapStats(symbol: string, kind: CatalystKind): Promise<GapStats>;
}

export interface RiskEngine {
  assessRisk(p: Position, c: Catalyst, s: GapStats): RiskAssessment;
  fixPlans(a: RiskAssessment): FixPlan[];
}

export interface TxBuilder {
  buildFix(p: Position, plan: FixPlan): Promise<BuiltTx>;
}

export interface Alerter {
  sendAlert(chatId: string, a: RiskAssessment, link: string): Promise<void>;
}
