import { distanceAtLeverage, hitsAtLeverage, type Side } from "../risk/leverage";
import { levelRank } from "../scan";
import type { Catalyst, RiskLevel } from "../types";
import type { EventRisk, MarketRisk, PastMove } from "./market";

/** The move against this side: the deepest fall for a long, the highest rise for a short. */
function adverseMove(m: PastMove, side: Side): number {
  return (side > 0 ? m.down : m.up) ?? m.move;
}

export interface PreTradeEventSummary {
  kind: EventRisk["kind"];
  samples: number;
  hits: number;
  hitRate: number | null;
  p50: number;
  p90: number;
  max: number;
  safeLeverage: number;
  level: RiskLevel;
}

export interface PreTradeRiskResult {
  symbol: string;
  name: string | null;
  side: "long" | "short";
  leverage: number;
  maxLeverage: number;
  mark: number | null;
  distanceToLiq: number | null;
  level: RiskLevel;
  nextCatalyst: Pick<Catalyst, "kind" | "label" | "startsAt" | "endsAt"> | null;
  events: PreTradeEventSummary[];
  checkedAt: string;
}

function classifyEvent(hits: number, n: number, distance: number | null, ev: EventRisk): RiskLevel {
  if (distance === null) return "safe";
  if (n >= 3 && hits / n >= 0.25) return "danger";
  if (n > 0 && distance <= ev.p90) return "danger";
  if (hits > 0 || (n > 0 && distance <= ev.max)) return "watch";
  return "safe";
}

export function evaluatePreTradeRisk(
  market: MarketRisk,
  side: Side,
  leverage: number,
  now = new Date(),
): PreTradeRiskResult {
  const distanceToLiq = distanceAtLeverage(leverage, side, market.maintenance);
  const events: PreTradeEventSummary[] = market.events.map((ev) => {
    const raw = ev.moves.map((m) => adverseMove(m, side));
    const hits = hitsAtLeverage(raw, leverage, side, market.maintenance);
    const n = raw.length;
    return {
      kind: ev.kind,
      samples: n,
      hits,
      hitRate: n >= 3 ? hits / n : null,
      p50: ev.p50,
      p90: ev.p90,
      max: ev.max,
      safeLeverage: side > 0 ? ev.safeLong : ev.safeShort,
      level: classifyEvent(hits, n, distanceToLiq, ev),
    };
  });
  const level: RiskLevel = events.reduce<RiskLevel>(
    (worst, e) => (levelRank(e.level) > levelRank(worst) ? e.level : worst),
    "safe",
  );
  const next = market.catalysts[0] ?? null;
  return {
    symbol: market.symbol,
    name: market.name,
    side: side > 0 ? "long" : "short",
    leverage,
    maxLeverage: market.maxLeverage,
    mark: market.mark,
    distanceToLiq,
    level,
    nextCatalyst: next ? { kind: next.kind, label: next.label, startsAt: next.startsAt, endsAt: next.endsAt } : null,
    events,
    checkedAt: now.toISOString(),
  };
}
