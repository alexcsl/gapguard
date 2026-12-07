import { MIN_SAMPLES_FOR_HIT_RATE, type FixPlan, type RiskAssessment } from "../types";
import { classify, generalBound, hitRate, largestMove, pct, sideHits } from "./assess";
import { collateralForDistance, projectDistance } from "./liquidation";

export const REDUCE_FRACTIONS = [0.25, 0.5, 0.75];
export const COLLATERAL_MARGIN = 1.2;

function outcome(a: RiskAssessment, newSize: number, newDistance: number | null): string {
  const from = a.distanceToLiq === null ? "none" : pct(a.distanceToLiq);
  const move = newDistance === null
    ? `liquidation goes from ${from} away to none`
    : `liquidation moves from ${from} to ${pct(newDistance)} away`;
  const n = a.stats.moves.length;
  if (a.historicalHitRate === null || n === 0) return move;
  return `${move}, ${sideHits(a.stats, newSize, newDistance)} of ${n} past moves reach it`;
}

export function fixPlans(a: RiskAssessment): FixPlan[] {
  const p = a.position;
  if (p.size === 0 || a.distanceToLiq === null) return [];
  const bound = generalBound(p, a.catalyst);
  const plans: FixPlan[] = [];

  const consider = (plan: Omit<FixPlan, "newHitRate">, newSize: number) => {
    const newHitRate = hitRate(a.stats, newSize, plan.newDistanceToLiq);
    if (classify(plan.newDistanceToLiq, newHitRate, a.stats, bound) === a.level) return;
    plans.push({ ...plan, newHitRate });
  };

  for (const fraction of REDUCE_FRACTIONS) {
    const sizeDelta = -p.size * fraction;
    const newSize = p.size + sizeDelta;
    const newDistanceToLiq = projectDistance(p, newSize);
    consider({
      kind: "reduce",
      description: `Cut size ${Math.round(fraction * 100)}%: ${outcome(a, newSize, newDistanceToLiq)}`,
      sizeDelta,
      collateralDelta: 0,
      newDistanceToLiq,
    }, newSize);
  }

  const floor = a.stats.samples < MIN_SAMPLES_FOR_HIT_RATE ? 2 * bound.value : bound.value;
  const target = Math.max(largestMove(a.stats), floor) * COLLATERAL_MARGIN;
  const collateralDelta = Math.ceil(collateralForDistance(p, target));
  if (collateralDelta > 0) {
    const newDistanceToLiq = projectDistance(p, p.size, collateralDelta);
    consider({
      kind: "add_collateral",
      description: `Add ${collateralDelta.toLocaleString("en-US")} USDC: ${outcome(a, p.size, newDistanceToLiq)}`,
      sizeDelta: 0,
      collateralDelta,
      newDistanceToLiq,
    }, p.size);
  }

  return plans;
}
