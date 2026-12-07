import { assetClassOf, maxLeverageOf } from "@/lib/phoenix/positions";
import type { MarketConfig } from "@/lib/phoenix/client";
import { adverseMoves } from "@/lib/risk/assess";
import { maintenanceFraction, maxSurvivingLeverage } from "@/lib/risk/leverage";
import type { AssetClass, Catalyst } from "@/lib/types";
import { HttpError, phoenixData, phoenixHttp } from "./server";

export const GAP_ASSET_CLASSES: AssetClass[] = ["equities", "preipo", "commodities"];
const CATALYST_HORIZON_DAYS = 30;

export interface PastMove {
  startsAt: string;
  move: number;
  /** Largest rise and fall in the window; absent in older cached payloads. */
  up?: number;
  down?: number;
  source: string;
}

export interface EventRisk {
  kind: "earnings" | "weekend";
  samples: number;
  moves: PastMove[];
  p50: number;
  p90: number;
  max: number;
  /** Highest leverage at which no past event reached liquidation, or null if none survived or there are no samples. */
  safeLong: number | null;
  safeShort: number | null;
}

export interface MarketInfo {
  symbol: string;
  name: string | null;
  assetClass: AssetClass;
  maxLeverage: number;
  maintenance: number;
  mark: number | null;
  dayChange: number | null;
  openInterestUsd: number | null;
  dayVolumeUsd: number | null;
}

export interface MarketRisk extends MarketInfo {
  generatedAt: string;
  catalysts: Catalyst[];
  events: EventRisk[];
}

function nameOf(market: MarketConfig): string | null {
  return (market.metadata as { name?: string } | undefined)?.name ?? null;
}

export async function marketInfos(): Promise<MarketInfo[]> {
  const [markets, stats] = await Promise.all([phoenixHttp().markets(), phoenixHttp().statsLatest()]);
  const bySymbol = new Map(stats.map((s) => [s.symbol, s]));
  return markets.map((market) => {
    const s = bySymbol.get(market.symbol);
    const maxLeverage = maxLeverageOf(market);
    const mark = s?.mark_price ?? null;
    return {
      symbol: market.symbol,
      name: nameOf(market),
      assetClass: assetClassOf(market),
      maxLeverage,
      maintenance: maintenanceFraction(maxLeverage, market.riskFactors?.maintenanceBps),
      mark,
      dayChange: mark && s?.prev_day_mark_price ? mark / s.prev_day_mark_price - 1 : null,
      openInterestUsd: mark !== null && s?.open_interest !== undefined ? s.open_interest * mark : null,
      dayVolumeUsd: s?.day_volume_usd ?? null,
    };
  });
}

export async function marketInfo(symbol: string): Promise<MarketInfo> {
  const info = (await marketInfos()).find((m) => m.symbol === symbol.toUpperCase());
  if (!info) throw new HttpError(404, `Phoenix has no ${symbol} market.`, "unknown_market");
  return info;
}

export async function marketRisk(symbol: string): Promise<MarketRisk> {
  const info = await marketInfo(symbol);
  const kinds: EventRisk["kind"][] =
    info.assetClass === "commodities" ? ["weekend"] : GAP_ASSET_CLASSES.includes(info.assetClass) ? ["earnings", "weekend"] : [];
  const [catalysts, ...stats] = await Promise.all([
    phoenixData().loadCatalysts(info.symbol, CATALYST_HORIZON_DAYS),
    ...kinds.map((k) => phoenixData().loadGapStats(info.symbol, k)),
  ]);
  const events = stats.map((s, i): EventRisk => {
    return {
      kind: kinds[i],
      samples: s.samples,
      moves: s.sampleDetails
        .map((d) => ({ startsAt: d.startsAt, move: d.move, up: d.up, down: d.down, source: d.source }))
        .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt)),
      p50: s.p50,
      p90: s.p90,
      max: s.max,
      safeLong: s.samples > 0 ? maxSurvivingLeverage(adverseMoves(s, 1), 1, info.maintenance, info.maxLeverage) : null,
      safeShort: s.samples > 0 ? maxSurvivingLeverage(adverseMoves(s, -1), -1, info.maintenance, info.maxLeverage) : null,
    };
  });
  return { ...info, generatedAt: new Date().toISOString(), catalysts, events };
}
