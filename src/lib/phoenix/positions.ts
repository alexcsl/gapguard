import type { AssetClass, LiquidationSource, Position } from "../types";
import { quoteToUsd, tokenAmount, type MarketConfig, type RawSubaccount, type TraderStateResponse } from "./client";

export function assetClassOf(market: MarketConfig | undefined): AssetClass {
  const md = market?.metadata;
  const tags = (md?.classifications ?? []).map((c) => c.toLowerCase().replace(/[^a-z]/g, ""));
  if (tags.includes("preipo")) return "preipo";
  if (tags.includes("fx")) return "fx";
  switch (md?.assetClass) {
    case "equities":
    case "commodities":
    case "crypto":
    case "fx":
    case "preipo":
      return md.assetClass;
    default:
      return "fx";
  }
}

export const maxLeverageOf = (market: MarketConfig | undefined) => market?.leverageTiers[0]?.maxLeverage ?? 1;

function liquidationOf(raw: number | null): { liquidationPrice: number | null; liquidationSource: LiquidationSource } {
  if (raw === null || !Number.isFinite(raw)) return { liquidationPrice: null, liquidationSource: "unknown" };
  if (raw <= 0) return { liquidationPrice: null, liquidationSource: "none" };
  return { liquidationPrice: raw, liquidationSource: "exchange" };
}

/**
 * Collateral attribution: every subaccount's deposited quote collateral (USDC) is split across its open
 * positions pro rata by notional (|size| * mark). Isolated subaccounts (index > 0) normally hold a single
 * position, which then receives the whole subaccount collateral. The cross subaccount (index 0) shares
 * collateral, so each position's leverage equals the account leverage (total notional / collateral).
 * Unrealized PnL is not included; Phoenix's own liquidationPrice already accounts for it.
 */
function mapSubaccount(
  wallet: string,
  sub: RawSubaccount,
  markets: Map<string, MarketConfig>,
  marks: Map<string, number>,
): Position[] {
  const rows = (sub.positions ?? [])
    .map((p) => {
      const market = markets.get(p.symbol);
      const decimals = market?.baseLotsDecimals ?? 0;
      const size = Number(p.basePositionLots) / 10 ** decimals;
      const entryPrice = Number(p.entryPriceUsd);
      const margin = sub.margin?.positions?.[p.symbol];
      const positionValue = tokenAmount(margin?.positionValue);
      const markPrice =
        marks.get(p.symbol) ?? (positionValue !== null && size !== 0 ? positionValue / Math.abs(size) : entryPrice);
      return { p, market, size, entryPrice, margin, markPrice, notional: Math.abs(size) * markPrice };
    })
    .filter((r) => r.size !== 0);

  const collateral = quoteToUsd(sub.collateral);
  const totalNotional = rows.reduce((s, r) => s + r.notional, 0);

  return rows.map((r) => {
    const share = totalNotional > 0 ? r.notional / totalNotional : 1 / rows.length;
    const attributed = collateral * share;
    const maxLeverage = maxLeverageOf(r.market);
    const maintenanceBps = r.market?.riskFactors?.maintenanceBps ?? 5000;
    return {
      wallet,
      subaccountIndex: sub.subaccountIndex,
      symbol: r.p.symbol,
      assetClass: assetClassOf(r.market),
      size: r.size,
      entryPrice: r.entryPrice,
      markPrice: r.markPrice,
      collateral: attributed,
      leverage: attributed > 0 ? r.notional / attributed : Infinity,
      maxLeverage,
      maintenanceMargin:
        tokenAmount(r.margin?.maintenanceMargin) ?? (r.notional / maxLeverage) * (maintenanceBps / 10_000),
      ...liquidationOf(tokenAmount(r.margin?.liquidationPrice)),
    };
  });
}

export function mapTraderState(
  state: TraderStateResponse,
  markets: MarketConfig[],
  marks: Map<string, number>,
): Position[] {
  const bySymbol = new Map(markets.map((m) => [m.symbol, m]));
  return state.snapshot.subaccounts.flatMap((sub) => mapSubaccount(state.authority, sub, bySymbol, marks));
}
