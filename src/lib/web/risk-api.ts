import { classify, generalBound } from "../risk/assess";
import { distanceAtLeverage, hitsAtLeverage, type Side } from "../risk/leverage";
import { levelRank } from "../scan";
import { MIN_SAMPLES_FOR_HIT_RATE, type Catalyst, type RiskLevel } from "../types";
import type { EventRisk, MarketRisk, PastMove } from "./market";

/** The move against this side: the deepest fall for a long, the highest rise for a short. */
export function adverseMove(m: PastMove, side: Side): number {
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
  safeLeverage: number | null;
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

export function evaluateEventRisk(
  market: Pick<MarketRisk, "assetClass" | "maxLeverage" | "maintenance">,
  ev: EventRisk,
  side: Side,
  leverage: number,
): PreTradeEventSummary {
  const distance = distanceAtLeverage(leverage, side, market.maintenance);
  const raw = ev.moves.map((m) => adverseMove(m, side));
  const hits = hitsAtLeverage(raw, leverage, side, market.maintenance);
  const n = raw.length;
  const hitRate = n >= MIN_SAMPLES_FOR_HIT_RATE ? hits / n : null;
  const stats = { samples: n, moves: ev.moves.map((m) => m.move), p90: ev.p90, max: ev.max };
  const bound = generalBound(market, { kind: ev.kind });
  return {
    kind: ev.kind,
    samples: n,
    hits,
    hitRate,
    p50: ev.p50,
    p90: ev.p90,
    max: ev.max,
    safeLeverage: n === 0 ? null : side > 0 ? ev.safeLong : ev.safeShort,
    level: classify(distance, hitRate, stats, bound),
  };
}

export function evaluatePreTradeRisk(
  market: MarketRisk,
  side: Side,
  leverage: number,
  now = new Date(),
): PreTradeRiskResult {
  const distanceToLiq = distanceAtLeverage(leverage, side, market.maintenance);
  const events: PreTradeEventSummary[] = market.events.map((ev) => evaluateEventRisk(market, ev, side, leverage));
  let level: RiskLevel = events.reduce<RiskLevel>(
    (worst, e) => (levelRank(e.level) > levelRank(worst) ? e.level : worst),
    "safe",
  );
  if (events.length === 0 && market.catalysts.length > 0) {
    const empty = { samples: 0, moves: [], p90: 0, max: 0 };
    for (const c of market.catalysts) {
      const l = classify(distanceToLiq, null, empty, generalBound(market, c));
      if (levelRank(l) > levelRank(level)) level = l;
    }
  }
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
