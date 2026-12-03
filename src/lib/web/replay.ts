import crdoFixture from "../../../fixtures/candles/CRDO-1h.json";
import crmFixture from "../../../fixtures/candles/CRM-1h.json";
import mrvlFixture from "../../../fixtures/candles/MRVL-1h.json";
import snowFixture from "../../../fixtures/candles/SNOW-1h.json";
import { createPhoenixData, earningsWindow, type PhoenixDataClient } from "@/lib/phoenix";
import type { CandleBar, MarketConfig } from "@/lib/phoenix/client";
import { HOUR } from "@/lib/phoenix/time";
import { riskEngine } from "@/lib/risk";
import { liquidationPrice, projectDistance, projectLiquidationPrice } from "@/lib/risk/liquidation";
import type { Catalyst, FixPlan, GapStats, Position } from "@/lib/types";
import type { ReplayBar, ReplayResponse, ReplayScenario } from "./api-types";
import type { ReplayEvent } from "./replay-events";
import { HttpError, PHOENIX_API_URL, phoenixHttp } from "./server";

const LEVERAGE = 10;
const NOTIONAL = 10_000;
const LEAD_MS = 18 * HOUR;
const TAIL_MS = 8 * HOUR;
const STATS_TIMEOUT_MS = 30_000;

const FIXTURES: Record<string, { bars: CandleBar[] }> = {
  CRDO: crdoFixture,
  CRM: crmFixture,
  MRVL: mrvlFixture,
  SNOW: snowFixture,
};

const cache = new Map<string, Promise<ReplayResponse>>();
const historyClients = new Map<string, PhoenixDataClient>();

async function marketFor(symbol: string): Promise<MarketConfig | null> {
  try {
    return await phoenixHttp().market(symbol);
  } catch {
    return null;
  }
}

async function livePath(symbol: string, from: number, to: number): Promise<CandleBar[]> {
  const url = `${PHOENIX_API_URL}/v1/candles_v2/${encodeURIComponent(symbol)}?timeframe=1h&from=${from}&to=${to}&limit=1000`;
  const page = await phoenixHttp().json<{ bars?: CandleBar[] }>(url);
  return page.bars ?? [];
}

async function pricePath(symbol: string, from: number, to: number): Promise<{ bars: CandleBar[]; source: ReplayResponse["source"] }> {
  const fixture = (FIXTURES[symbol]?.bars ?? []).filter((b) => b.time >= from && b.time < to);
  try {
    const live = await livePath(symbol, from, to);
    if (live.length >= fixture.length && live.length > 0) {
      const byTime = new Map([...fixture, ...live].map((b) => [b.time, b]));
      return { bars: [...byTime.values()].sort((a, b) => a.time - b.time), source: "phoenix_live" };
    }
  } catch {
    // fall through to the fixture
  }
  if (fixture.length === 0) throw new HttpError(502, `No price history available for ${symbol} around this event.`, "no_candles");
  return { bars: fixture, source: "fixture" };
}

async function historyAsOf(symbol: string, at: number): Promise<GapStats | null> {
  const key = `${symbol}:${at}`;
  let client = historyClients.get(key);
  if (!client) {
    client = createPhoenixData({ apiUrl: PHOENIX_API_URL, now: () => at });
    historyClients.set(key, client);
  }
  const timeout = new Promise<null>((resolve) => setTimeout(() => resolve(null), STATS_TIMEOUT_MS));
  try {
    return await Promise.race([client.loadGapStats(symbol, "earnings"), timeout]);
  } catch {
    return null;
  }
}

const emptyStats = (symbol: string): GapStats => ({ symbol, kind: "earnings", samples: 0, moves: [], p50: 0, p90: 0, max: 0 });

function scenarioLabel(plan: FixPlan): string {
  if (plan.kind === "reduce") return plan.description.split(":")[0];
  if (plan.kind === "add_collateral") return `Add ${Math.round(plan.collateralDelta).toLocaleString("en-US")} USDC`;
  return plan.description.split(":")[0];
}

function firstCross(bars: ReplayBar[], from: number, side: 1 | -1, liq: number | null): number | null {
  if (liq === null) return null;
  for (let i = from; i < bars.length; i++) {
    if (side > 0 ? bars[i].l <= liq : bars[i].h >= liq) return i;
  }
  return null;
}

function closest(bars: ReplayBar[], from: number, side: 1 | -1, liq: number | null): number | null {
  if (liq === null) return null;
  let best = Infinity;
  for (let i = from; i < bars.length; i++) {
    const extreme = side > 0 ? bars[i].l : bars[i].h;
    best = Math.min(best, side > 0 ? (extreme - liq) / extreme : (liq - extreme) / extreme);
  }
  return Number.isFinite(best) ? best : null;
}

async function compute(event: ReplayEvent): Promise<ReplayResponse> {
  const market = await marketFor(event.symbol);
  const cal = market ? await phoenixHttp().marketCalendar(market).catch(() => null) : null;
  const window = earningsWindow(cal, event.date, event.time);
  const { bars: raw, source } = await pricePath(event.symbol, window.start - LEAD_MS, Math.min(window.end + TAIL_MS, Date.now()));
  const bars: ReplayBar[] = raw.map((b) => ({ t: b.time, o: b.markOpen, h: b.markHigh, l: b.markLow, c: b.markClose }));

  const entryIndex = bars.findLastIndex((b) => b.t + HOUR <= window.start);
  if (entryIndex < 0) throw new HttpError(502, `No price before the ${event.symbol} event window.`, "no_entry");
  const entry = bars[entryIndex];
  const side: 1 | -1 = event.side === "long" ? 1 : -1;
  const maxLeverage = market?.leverageTiers[0]?.maxLeverage ?? LEVERAGE;
  const maintenanceBps = market?.riskFactors?.maintenanceBps ?? 5000;
  const m = maintenanceBps / 10_000 / maxLeverage;
  const size = (side * NOTIONAL) / entry.c;
  const collateral = NOTIONAL / LEVERAGE;

  const position: Position = {
    wallet: "replay",
    subaccountIndex: 1,
    symbol: event.symbol,
    assetClass: "equities",
    size,
    entryPrice: entry.c,
    markPrice: entry.c,
    collateral,
    leverage: LEVERAGE,
    maxLeverage,
    maintenanceMargin: m * NOTIONAL,
    liquidationPrice: liquidationPrice(size, entry.c, collateral, m),
  };
  const catalyst: Catalyst = {
    symbol: event.symbol,
    kind: "earnings",
    startsAt: new Date(window.start).toISOString(),
    endsAt: new Date(window.end).toISOString(),
    label: `${event.symbol} earnings, ${event.time === "amc" ? "after close" : "before open"}`,
    source: "phoenix_metadata",
  };
  const stats = (await historyAsOf(event.symbol, window.start)) ?? emptyStats(event.symbol);
  const assessment = riskEngine.assessRisk(position, catalyst, stats);
  const plans = riskEngine.fixPlans(assessment);
  if (!plans.some((p) => p.kind === "reduce" && Math.abs(p.sizeDelta / size + 0.5) < 1e-9)) {
    const newSize = size * 0.5;
    plans.unshift({
      kind: "reduce",
      description: "Cut size 50%",
      sizeDelta: -size * 0.5,
      collateralDelta: 0,
      newDistanceToLiq: projectDistance(position, newSize),
      newHitRate: null,
    });
  }
  plans.sort((a, b) => (a.kind === b.kind ? Math.abs(a.sizeDelta) - Math.abs(b.sizeDelta) : a.kind === "reduce" ? -1 : 1));

  const scenario = (id: string, label: string, kind: ReplayScenario["kind"], s: number, c: number, liq: number | null): ReplayScenario => {
    const idx = firstCross(bars, entryIndex + 1, side, liq);
    return {
      id,
      label,
      kind,
      size: s,
      collateral: c,
      liquidationPrice: liq,
      distance: liq === null ? null : side > 0 ? (entry.c - liq) / entry.c : (liq - entry.c) / entry.c,
      liquidatedAt: idx === null ? null : bars[idx].t,
      liquidatedIndex: idx,
      closestDistance: closest(bars, entryIndex + 1, side, liq),
    };
  };

  const scenarios: ReplayScenario[] = [
    scenario("original", `Original ${LEVERAGE}x ${event.side}`, "original", size, collateral, position.liquidationPrice),
    ...plans.map((plan, i) =>
      scenario(
        `${plan.kind}-${i}`,
        scenarioLabel(plan),
        plan.kind,
        size + plan.sizeDelta,
        collateral + plan.collateralDelta,
        projectLiquidationPrice(position, size + plan.sizeDelta, plan.collateralDelta),
      ),
    ),
  ];

  let worstMove = 0;
  let worstIndex = entryIndex;
  for (let i = entryIndex + 1; i < bars.length; i++) {
    const extreme = side > 0 ? bars[i].l : bars[i].h;
    const move = extreme / entry.c - 1;
    if (move * side < worstMove * side) {
      worstMove = move;
      worstIndex = i;
    }
  }

  return {
    event: {
      id: event.id,
      symbol: event.symbol,
      name: event.name,
      date: event.date,
      time: event.time,
      side: event.side,
      windowStart: window.start,
      windowEnd: window.end,
    },
    entry: { t: entry.t, price: entry.c, index: entryIndex },
    leverage: LEVERAGE,
    notional: NOTIONAL,
    maintenanceRatio: m,
    worstMove,
    worstIndex,
    source,
    historySamples: stats.samples,
    bars,
    scenarios,
  };
}

export function replay(event: ReplayEvent): Promise<ReplayResponse> {
  let hit = cache.get(event.id);
  if (!hit) {
    hit = compute(event);
    cache.set(event.id, hit);
    hit.catch(() => cache.delete(event.id));
  }
  return hit;
}
