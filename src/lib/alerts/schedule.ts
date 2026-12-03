import { riskEngine } from "../risk";
import { levelRank, type WalletScan } from "../scan";
import type { AlertKey } from "../store";
import type { FixPlan, RiskAssessment, RiskLevel } from "../types";
import { bestFix, type AlertReason } from "./format";

export const NEAR_LIQ_DISTANCE = 0.02;
export const NEAR_LIQ_KIND = "near_liq";
export const NEAR_LIQ_REPEAT_MS = 6 * 3_600_000;
export const NEAR_LIQ_MUTE_MS = 24 * 3_600_000;

export interface Ledger {
  sentFor(key: AlertKey): { level: RiskLevel; sentAt: string }[];
  isMuted(key: AlertKey, now: Date): boolean;
}

export interface PlannedAlert {
  key: AlertKey;
  level: RiskLevel;
  reason: AlertReason;
  assessment: RiskAssessment;
  fix: FixPlan | null;
}

export interface PlanOptions {
  chatId: string;
  leadMinutes: number;
  now: Date;
  minLevel?: RiskLevel;
  /** Dev only: raise every assessment to at least this level. */
  forceLevel?: RiskLevel;
}

export function forceAssessment(a: RiskAssessment, level: RiskLevel | undefined): RiskAssessment {
  return level && levelRank(level) > levelRank(a.level) ? { ...a, level } : a;
}

export function catalystKey(chatId: string, a: RiskAssessment): AlertKey {
  return {
    chatId,
    wallet: a.position.wallet,
    symbol: a.position.symbol,
    kind: a.catalyst.kind,
    startsAt: a.catalyst.startsAt,
  };
}

export function nearLiqKey(chatId: string, wallet: string, symbol: string): AlertKey {
  return { chatId, wallet, symbol, kind: NEAR_LIQ_KIND, startsAt: "" };
}

export function inLeadWindow(startsAt: string, leadMinutes: number, now: Date): boolean {
  const until = Date.parse(startsAt) - now.getTime();
  return until > 0 && until <= leadMinutes * 60_000;
}

export function shouldAlertCatalyst(a: RiskAssessment, key: AlertKey, opts: PlanOptions, ledger: Ledger): boolean {
  const minRank = Math.max(levelRank("watch"), levelRank(opts.minLevel ?? "watch"));
  if (levelRank(a.level) < minRank) return false;
  if (!inLeadWindow(a.catalyst.startsAt, opts.leadMinutes, opts.now)) return false;
  if (ledger.isMuted(key, opts.now)) return false;
  const sentRank = Math.max(-1, ...ledger.sentFor(key).map((s) => levelRank(s.level)));
  return levelRank(a.level) > sentRank;
}

export function shouldAlertNearLiq(distance: number | null, key: AlertKey, now: Date, ledger: Ledger): boolean {
  if (distance === null || distance >= NEAR_LIQ_DISTANCE) return false;
  if (ledger.isMuted(key, now)) return false;
  return !ledger.sentFor(key).some((s) => now.getTime() - Date.parse(s.sentAt) < NEAR_LIQ_REPEAT_MS);
}

export function planAlerts(scan: WalletScan, opts: PlanOptions, ledger: Ledger): PlannedAlert[] {
  const out: PlannedAlert[] = [];
  for (const ps of scan.positions) {
    const assessments = ps.assessments.map((a) => forceAssessment(a, opts.forceLevel));
    for (const a of assessments) {
      const key = catalystKey(opts.chatId, a);
      if (!shouldAlertCatalyst(a, key, opts, ledger)) continue;
      out.push({ key, level: a.level, reason: "catalyst", assessment: a, fix: bestFix(riskEngine.fixPlans(a)) });
    }
    const worst = ps.worst ? forceAssessment(ps.worst, opts.forceLevel) : null;
    if (!worst) continue;
    const key = nearLiqKey(opts.chatId, ps.position.wallet, ps.position.symbol);
    if (shouldAlertNearLiq(worst.distanceToLiq, key, opts.now, ledger)) {
      out.push({ key, level: "danger", reason: "near_liq", assessment: worst, fix: bestFix(ps.fixes) });
    }
  }
  return out;
}
