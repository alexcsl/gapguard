import { describe, expect, it } from "vitest";
import { OrderFlags, Side } from "@ellipsis-labs/rise";
import markets from "../../../fixtures/markets.json";
import type { FixPlan, Position } from "../types";
import { collateralRoute, lotsToBaseUnits, reduceOrderPacket, reduceOrderParams, toBaseLots, usdcToNative } from "./params";

const market = (symbol: string) => {
  const m = (markets as { symbol: string; tickSize: number; baseLotsDecimals: number }[]).find((x) => x.symbol === symbol);
  if (!m) throw new Error(symbol);
  return { tickSize: m.tickSize, baseLotsDecimals: m.baseLotsDecimals };
};

const position = (over: Partial<Position>): Position => ({
  wallet: "BdHBxJjFrR8Ra6wQfp3P5VyinXm7u2EcJ1CRwtN38BBA",
  subaccountIndex: 0,
  symbol: "ORCL",
  assetClass: "equities",
  size: 30,
  entryPrice: 108.45,
  markPrice: 108.45,
  collateral: 75,
  leverage: 5,
  maxLeverage: 10,
  maintenanceMargin: 1,
  liquidationPrice: null,
  ...over,
});

const plan = (over: Partial<FixPlan>): FixPlan => ({
  kind: "reduce",
  description: "",
  sizeDelta: 0,
  collateralDelta: 0,
  newDistanceToLiq: null,
  newHitRate: null,
  ...over,
});

describe("reduce order params", () => {
  it("sells a long with the reduce-only flag, sized in base lots", () => {
    const orcl = market("ORCL");
    const r = reduceOrderParams(position({ size: 30 }), plan({ sizeDelta: -1 }), orcl);
    expect(r.side).toBe(Side.Ask);
    expect(r.orderFlags).toBe(OrderFlags.ReduceOnly);
    expect(r.orderFlags).toBe(128);
    expect(r.numBaseLots).toBe(BigInt(10) ** BigInt(orcl.baseLotsDecimals));
    expect(r.closesPosition).toBe(false);
  });

  it("buys back a short and accepts either sign of sizeDelta", () => {
    const avgo = market("AVGO");
    const pos = position({ symbol: "AVGO", size: -4 });
    const a = reduceOrderParams(pos, plan({ sizeDelta: 2 }), avgo);
    const b = reduceOrderParams(pos, plan({ sizeDelta: -2 }), avgo);
    expect(a.side).toBe(Side.Bid);
    expect(a.numBaseLots).toBe(BigInt(2) * BigInt(10) ** BigInt(avgo.baseLotsDecimals));
    expect(b).toEqual(a);
  });

  it("converts fractional units using baseLotsDecimals from the market", () => {
    const orcl = market("ORCL");
    expect(orcl.baseLotsDecimals).toBe(3);
    expect(toBaseLots(0.03, orcl)).toBe(BigInt(30));
    expect(toBaseLots(0.0299999, orcl)).toBe(BigInt(30));
    expect(toBaseLots(1.2345, orcl)).toBe(BigInt(1234));
    expect(lotsToBaseUnits(BigInt(1234), orcl)).toBe("1.234");
    expect(lotsToBaseUnits(BigInt(5), orcl)).toBe("0.005");
  });

  it("clamps a reduce larger than the position to a full close", () => {
    const r = reduceOrderParams(position({ size: -0.002 }), plan({ sizeDelta: 1 }), market("ORCL"));
    expect(r.numBaseLots).toBe(BigInt(2));
    expect(r.side).toBe(Side.Bid);
    expect(r.closesPosition).toBe(true);
  });

  it("rejects sizes below one lot and empty positions", () => {
    expect(() => reduceOrderParams(position({}), plan({ sizeDelta: -0.0001 }), market("ORCL"))).toThrow(/below one base lot/);
    expect(() => reduceOrderParams(position({ size: 0 }), plan({ sizeDelta: -1 }), market("ORCL"))).toThrow(/no open position/);
  });

  it("builds an IOC market packet with no price limit", () => {
    const { packet } = reduceOrderPacket(position({ size: 30 }), plan({ sizeDelta: -1.5 }), market("ORCL"));
    expect(packet.side).toBe(Side.Ask);
    expect(packet.numBaseLots).toBe(BigInt(1500));
    expect(packet.minBaseLotsToFill).toBe(BigInt(1500));
    expect(packet.priceInTicks).toBeNull();
    expect(packet.orderFlags).toBe(OrderFlags.ReduceOnly);
  });

  it("limits the fill to the liquidation price when it is on the right side of the mark", () => {
    const m = market("ORCL");
    const long = reduceOrderPacket(position({ size: 30, liquidationPrice: 98.2 }), plan({ sizeDelta: -1.5 }), m).packet;
    expect(long.priceInTicks).not.toBeNull();
    const ticks = Number(long.priceInTicks);
    const short = reduceOrderPacket(position({ size: -30, liquidationPrice: 118.7 }), plan({ sizeDelta: 1.5 }), m).packet;
    expect(Number(short.priceInTicks)).toBeGreaterThan(ticks);
    const upsideDown = reduceOrderPacket(position({ size: 30, liquidationPrice: 120 }), plan({ sizeDelta: -1.5 }), m).packet;
    expect(upsideDown.priceInTicks).toBeNull();
  });
});

describe("add collateral", () => {
  it("converts USDC to native 6-decimal units", () => {
    expect(usdcToNative(1)).toBe(BigInt(1_000_000));
    expect(usdcToNative(12.345678)).toBe(BigInt(12_345_678));
    expect(usdcToNative(0.1 + 0.2)).toBe(BigInt(300_000));
    expect(usdcToNative(250)).toBe(BigInt(250_000_000));
    expect(() => usdcToNative(0)).toThrow();
    expect(() => usdcToNative(-5)).toThrow();
  });

  it("deposits from the wallet for cross positions and transfers from cross for isolated ones", () => {
    expect(collateralRoute(position({ subaccountIndex: 0 }))).toEqual({ kind: "deposit", subaccountIndex: 0 });
    expect(collateralRoute(position({ subaccountIndex: 4 }))).toEqual({ kind: "transfer", srcSubaccountIndex: 0, dstSubaccountIndex: 4 });
    expect(collateralRoute(position({ subaccountIndex: 4 }), "wallet")).toEqual({ kind: "deposit_then_transfer", dstSubaccountIndex: 4 });
  });
});
