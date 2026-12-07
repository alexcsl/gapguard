import { currentLiquidationPrice, distanceToLiquidation, riskEngine } from "../risk";
import { levelRank, type WalletScan } from "../scan";
import type { AlertKey, Ledger } from "../store/types";
import type { Catalyst, FixPlan, Position, RiskAssessment, RiskLevel } from "../types";
import { bestFix, type AlertReason } from "./format";

export const NEAR_LIQ_DISTANCE = 0.02;
export const NEAR_LIQ_KIND = "near_liq";
export const NEAR_LIQ_REPEAT_MS = 6 * 3_600_000;
export const NEAR_LIQ_MUTE_MS = 24 * 3_600_000;

export type { Ledger };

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

function positionSymbolKey(symbol: string, subaccountIndex: number): string {
  return `${symbol}:${subaccountIndex}`;
}

export function catalystKey(chatId: string, a: RiskAssessment): AlertKey {
  return {
    chatId,
    wallet: a.position.wallet,
    symbol: positionSymbolKey(a.position.symbol, a.position.subaccountIndex),
    kind: a.catalyst.kind,
    startsAt: a.catalyst.startsAt,
  };
}

export function nearLiqKey(chatId: string, wallet: string, symbol: string, subaccountIndex = 0): AlertKey {
  return { chatId, wallet, symbol: positionSymbolKey(symbol, subaccountIndex), kind: NEAR_LIQ_KIND, startsAt: "" };
}

function nearLiqAssessment(position: Position, distanceToLiq: number): RiskAssessment {
  const catalyst: Catalyst = {
    symbol: position.symbol,
    kind: "session_open",
    startsAt: "",
    endsAt: "",
    label: "",
    source: "phoenix_calendar",
  };
  return {
    position,
    catalyst,
    stats: { symbol: position.symbol, kind: "session_open", samples: 0, moves: [], p50: 0, p90: 0, max: 0 },
    distanceToLiq,
    historicalHitRate: null,
    level: "danger",
    reasons: [],
  };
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
    const distance = worst
      ? worst.distanceToLiq
      : distanceToLiquidation(ps.position.size, ps.position.markPrice, currentLiquidationPrice(ps.position));
    const key = nearLiqKey(opts.chatId, ps.position.wallet, ps.position.symbol, ps.position.subaccountIndex);
    if (shouldAlertNearLiq(distance, key, opts.now, ledger)) {
      const assessment = worst ?? nearLiqAssessment(ps.position, distance!);
      const fix = worst ? bestFix(ps.fixes) : bestFix(ps.fixes.length ? ps.fixes : riskEngine.fixPlans(assessment));
      out.push({ key, level: "danger", reason: "near_liq", assessment, fix });
    }
  }
  return out;
}
