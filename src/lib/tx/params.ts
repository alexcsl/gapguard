import {
  OrderFlags,
  Side,
  baseUnitsToBaseLotsWithMarketParams,
  buildMarketOrderPacketFromMarketParams,
  type ImmediateOrCancelOrderPacket,
  type OrderPacketMarketParams,
} from "@ellipsis-labs/rise";
import type { FixPlan, Position } from "../types";

export const USDC_DECIMALS = 6;
export const CROSS_SUBACCOUNT_INDEX = 0;

export interface MarketLotParams {
  baseLotsDecimals: number;
}

export interface ReduceOrderParams {
  side: Side;
  numBaseLots: bigint;
  orderFlags: OrderFlags;
  closesPosition: boolean;
}

export type CollateralSource = "cross" | "wallet";

export type CollateralRoute =
  | { kind: "deposit"; subaccountIndex: number }
  | { kind: "transfer"; srcSubaccountIndex: number; dstSubaccountIndex: number }
  | { kind: "deposit_then_transfer"; dstSubaccountIndex: number };

export function toBaseLots(baseUnits: number, market: MarketLotParams): bigint {
  return BigInt(baseUnitsToBaseLotsWithMarketParams(baseUnits.toFixed(market.baseLotsDecimals), market));
}

export function reduceOrderParams(position: Position, plan: FixPlan, market: MarketLotParams): ReduceOrderParams {
  if (position.size === 0) throw new Error(`${position.symbol}: no open position to reduce`);
  const positionLots = toBaseLots(Math.abs(position.size), market);
  const requestedLots = toBaseLots(Math.abs(plan.sizeDelta), market);
  if (requestedLots <= BigInt(0)) {
    throw new Error(`${position.symbol}: reduce size ${plan.sizeDelta} is below one base lot (10^-${market.baseLotsDecimals})`);
  }
  const numBaseLots = requestedLots < positionLots ? requestedLots : positionLots;
  return {
    side: position.size > 0 ? Side.Ask : Side.Bid,
    numBaseLots,
    orderFlags: OrderFlags.ReduceOnly,
    closesPosition: numBaseLots === positionLots,
  };
}

export function lotsToBaseUnits(lots: bigint, market: MarketLotParams): string {
  const scale = BigInt(10) ** BigInt(market.baseLotsDecimals);
  const frac = (lots % scale).toString().padStart(market.baseLotsDecimals, "0");
  return market.baseLotsDecimals === 0 ? (lots / scale).toString() : `${lots / scale}.${frac}`;
}

/** Never fill past the liquidation price: a fill beyond it is worse than the liquidation the cut is meant to avoid. */
export function reducePriceLimit(position: Position): string | null {
  const liq = position.liquidationPrice;
  if (liq === null || !(liq >= 0.01)) return null;
  if (position.size > 0 ? liq >= position.markPrice : liq <= position.markPrice) return null;
  return liq.toFixed(4);
}

export function reduceOrderPacket(
  position: Position,
  plan: FixPlan,
  market: OrderPacketMarketParams,
): { packet: ImmediateOrCancelOrderPacket; closesPosition: boolean } {
  const order = reduceOrderParams(position, plan, market);
  const packet = buildMarketOrderPacketFromMarketParams(
    {
      side: order.side,
      baseUnits: lotsToBaseUnits(order.numBaseLots, market),
      priceLimitUsd: reducePriceLimit(position),
      orderFlags: order.orderFlags,
    },
    market,
  );
  return { packet, closesPosition: order.closesPosition };
}

export function usdcToNative(amount: number): bigint {
  if (!Number.isFinite(amount) || amount <= 0) throw new Error(`collateral amount must be positive, got ${amount}`);
  const [whole, frac = ""] = amount.toFixed(USDC_DECIMALS).split(".");
  return BigInt(whole) * BigInt(10) ** BigInt(USDC_DECIMALS) + BigInt(frac.padEnd(USDC_DECIMALS, "0"));
}

export function collateralRoute(position: Position, isolatedSource: CollateralSource = "cross"): CollateralRoute {
  if (position.subaccountIndex === CROSS_SUBACCOUNT_INDEX) {
    return { kind: "deposit", subaccountIndex: CROSS_SUBACCOUNT_INDEX };
  }
  if (isolatedSource === "wallet") {
    return { kind: "deposit_then_transfer", dstSubaccountIndex: position.subaccountIndex };
  }
  return { kind: "transfer", srcSubaccountIndex: CROSS_SUBACCOUNT_INDEX, dstSubaccountIndex: position.subaccountIndex };
}
