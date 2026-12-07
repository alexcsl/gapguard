import type { DetailedGapStats, PhoenixDataClient } from "./phoenix";
import { summarize } from "./phoenix/gaps";
import { riskEngine } from "./risk";
import type { Catalyst, FixPlan, Position, RiskAssessment, RiskLevel } from "./types";

export interface PositionScan {
  position: Position;
  assessments: RiskAssessment[];
  worst: RiskAssessment | null;
  fixes: FixPlan[];
}

export interface WalletScan {
  wallet: string;
  scannedAt: string;
  horizonDays: number;
  positions: PositionScan[];
}

const LEVEL_RANK: Record<RiskLevel, number> = { safe: 0, watch: 1, danger: 2 };

export function levelRank(level: RiskLevel): number {
  return LEVEL_RANK[level];
}

function worse(a: RiskAssessment, b: RiskAssessment): RiskAssessment {
  const byLevel = LEVEL_RANK[b.level] - LEVEL_RANK[a.level];
  if (byLevel !== 0) return byLevel > 0 ? b : a;
  return (b.historicalHitRate ?? 0) > (a.historicalHitRate ?? 0) ? b : a;
}

export function macroTopicOf(label: string): "FOMC" | "CPI" | null {
  if (/\bfomc\b/i.test(label)) return "FOMC";
  if (/\bcpi\b/i.test(label)) return "CPI";
  return null;
}

export function statsForCatalyst(catalyst: Catalyst, full: DetailedGapStats): DetailedGapStats {
  if (catalyst.kind !== "macro") return full;
  const topic = macroTopicOf(catalyst.label);
  if (!topic || !Array.isArray(full.sampleDetails)) return full;
  if (full.sampleDetails.length > 0 && full.sampleDetails.every((s) => !s.note)) return full;
  const matched = full.sampleDetails.filter((s) => s.note && macroTopicOf(s.note) === topic);
  return summarize(full.symbol, full.kind, matched);
}

export async function scanPositions(
  data: PhoenixDataClient,
  positions: Position[],
  opts: { horizonDays?: number; now?: Date } = {},
): Promise<PositionScan[]> {
  const horizonDays = opts.horizonDays ?? 14;
  const scans: PositionScan[] = [];
  for (const position of positions) {
    const catalysts = await data.loadCatalysts(position.symbol, horizonDays, opts.now);
    const kinds = [...new Set(catalysts.map((c) => c.kind))];
    const stats = new Map(
      await Promise.all(kinds.map(async (kind) => [kind, await data.loadGapStats(position.symbol, kind)] as const)),
    );
    const assessments: RiskAssessment[] = catalysts.map((c) =>
      riskEngine.assessRisk(position, c, statsForCatalyst(c, stats.get(c.kind)!)),
    );
    const worst = assessments.length ? assessments.reduce(worse) : null;
    scans.push({ position, assessments, worst, fixes: worst ? riskEngine.fixPlans(worst) : [] });
  }
  return scans.sort((a, b) => {
    const la = a.worst ? LEVEL_RANK[a.worst.level] : -1;
    const lb = b.worst ? LEVEL_RANK[b.worst.level] : -1;
    if (la !== lb) return lb - la;
    return (a.worst?.distanceToLiq ?? Infinity) - (b.worst?.distanceToLiq ?? Infinity);
  });
}

export async function scanWallet(
  data: PhoenixDataClient,
  wallet: string,
  opts: { horizonDays?: number; now?: Date; symbols?: string[] } = {},
): Promise<WalletScan> {
  const all = await data.loadPositions(wallet);
  const positions = opts.symbols ? all.filter((p) => opts.symbols!.includes(p.symbol)) : all;
  return {
    wallet,
    scannedAt: new Date().toISOString(),
    horizonDays: opts.horizonDays ?? 14,
    positions: await scanPositions(data, positions, opts),
  };
}
