import type { Catalyst, CatalystKind, GapStats, Position, RiskAssessment, RiskLevel } from "../types";
import { MIN_SAMPLES_FOR_HIT_RATE } from "../types";
import { currentLiquidationPrice, distanceToLiquidation } from "./liquidation";

export const DANGER_HIT_RATE = 0.25;
export const EARNINGS_FALLBACK_MOVE = 0.1;
export const MACRO_FALLBACK_MOVE: Record<Position["assetClass"], number> = {
  crypto: 0.06,
  equities: 0.03,
  preipo: 0.03,
  commodities: 0.03,
  fx: 0.01,
};
const EPSILON = 1e-12;

export interface GeneralBound {
  value: number;
  reason: string;
}

const EVENT_NOUN: Record<CatalystKind, [string, string]> = {
  earnings: ["earnings report", "earnings reports"],
  weekend: ["weekend", "weekends"],
  session_open: ["market open", "market opens"],
  macro: ["macro release", "macro releases"],
};

export function pct(x: number): string {
  return `${(x * 100).toFixed(1)}%`;
}

function eventNoun(kind: CatalystKind, n: number): string {
  return EVENT_NOUN[kind][n === 1 ? 0 : 1];
}

function isAdverse(move: number, size: number): boolean {
  return move * Math.sign(size) < 0;
}

export function countHits(moves: number[], size: number, distance: number | null): number {
  if (distance === null || size === 0) return 0;
  return moves.filter((m) => isAdverse(m, size) && Math.abs(m) >= distance - EPSILON).length;
}

/**
 * The move each past event made against this side: the deepest fall for a long, the highest rise for a short.
 * Falls back to the dominant move for stats recorded before both sides were kept.
 */
export function adverseMoves(stats: Pick<GapStats, "moves" | "ups" | "downs">, size: number): number[] {
  const side = size > 0 ? stats.downs : stats.ups;
  return side && side.length === stats.moves.length ? side : stats.moves;
}

export function sideHits(stats: GapStats, size: number, distance: number | null): number {
  return countHits(adverseMoves(stats, size), size, distance);
}

export function hitRate(stats: GapStats, size: number, distance: number | null): number | null {
  if (stats.samples < MIN_SAMPLES_FOR_HIT_RATE || stats.moves.length === 0) return null;
  if (distance === null) return 0;
  return sideHits(stats, size, distance) / stats.moves.length;
}

export function generalBound(p: Pick<Position, "assetClass" | "maxLeverage">, c: Pick<Catalyst, "kind">): GeneralBound {
  const cap = p.maxLeverage > 0 ? 1 / p.maxLeverage : EARNINGS_FALLBACK_MOVE;
  if (c.kind === "earnings") {
    return { value: EARNINGS_FALLBACK_MOVE, reason: `assuming a ${pct(EARNINGS_FALLBACK_MOVE)} earnings move as a guide` };
  }
  if (c.kind === "weekend" && (p.assetClass === "equities" || p.assetClass === "commodities")) {
    return { value: cap, reason: `using the ${pct(cap)} weekend price cap as a guide, the reopen can jump further` };
  }
  if (c.kind === "macro") {
    const move = MACRO_FALLBACK_MOVE[p.assetClass];
    return { value: move, reason: `assuming a ${pct(move)} move on the release as a guide` };
  }
  return { value: cap, reason: `using a ${pct(cap)} move (one max leverage step) as a guide` };
}

export function largestMove(stats: Pick<GapStats, "moves" | "max">): number {
  return Math.max(Math.abs(stats.max), ...stats.moves.map((m) => Math.abs(m)));
}

export function classify(
  distance: number | null,
  rate: number | null,
  stats: Pick<GapStats, "samples" | "moves" | "p90" | "max">,
  bound: GeneralBound,
): RiskLevel {
  if (distance === null) return "safe";
  const hasHistory = stats.samples > 0 && stats.moves.length > 0;
  const enough = stats.samples >= MIN_SAMPLES_FOR_HIT_RATE;
  const p90 = Math.abs(stats.p90);
  const max = largestMove(stats);
  if (rate !== null && rate >= DANGER_HIT_RATE) return "danger";
  if (hasHistory && distance <= p90 + EPSILON) return "danger";
  if (!enough && distance < bound.value) return "danger";
  if (hasHistory && distance <= max + EPSILON) return "watch";
  if (!enough && distance <= 2 * bound.value) return "watch";
  return "safe";
}

function formatDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
}

function catalystReason(c: Catalyst): string {
  const date = formatDate(c.startsAt);
  return date ? `${c.label} on ${date}` : c.label;
}

export function historyReason(stats: GapStats, size: number, distance: number | null, bound: GeneralBound): string {
  const n = stats.moves.length;
  if (stats.samples >= MIN_SAMPLES_FOR_HIT_RATE && n > 0) {
    const hits = sideHits(stats, size, distance);
    if (hits === 0 && distance !== null) {
      const absHits = stats.moves.filter((m) => Math.abs(m) >= distance - EPSILON).length;
      if (absHits > 0) {
        return `${absHits} of ${n} past ${eventNoun(stats.kind, n)} moved at least ${pct(distance)} in the other direction (gaps treated as two-sided)`;
      }
    }
    return `${hits} of ${n} past ${eventNoun(stats.kind, n)} would reach it`;
  }
  const lead = stats.samples === 0
    ? `No past ${eventNoun(stats.kind, 2)} on Phoenix`
    : `Only ${stats.samples} past ${eventNoun(stats.kind, stats.samples)} on Phoenix`;
  return `${lead}, ${bound.reason}`;
}

export function assessRisk(p: Position, c: Catalyst, s: GapStats): RiskAssessment {
  const distanceToLiq = distanceToLiquidation(p.size, p.markPrice, currentLiquidationPrice(p));
  const historicalHitRate = hitRate(s, p.size, distanceToLiq);
  const bound = generalBound(p, c);
  const level = classify(distanceToLiq, historicalHitRate, s, bound);

  const reasons = [catalystReason(c)];
  if (distanceToLiq === null) {
    reasons.push("No liquidation price at this size");
  } else {
    reasons.push(`Liquidation is ${pct(distanceToLiq)} away`);
    reasons.push(historyReason(s, p.size, distanceToLiq, bound));
    if (s.samples > 0 && s.samples < MIN_SAMPLES_FOR_HIT_RATE && s.moves.length > 0) {
      reasons.push(`Largest past move was ${pct(largestMove(s))}`);
    }
  }

  return { position: p, catalyst: c, stats: s, distanceToLiq, historicalHitRate, level, reasons };
}
