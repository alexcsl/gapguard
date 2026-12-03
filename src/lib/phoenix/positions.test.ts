import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { MarketConfig, TraderStateResponse } from "./client";
import { fixtureFetch } from "./fixtureFetch";
import { createPhoenixData } from "./index";
import { assetClassOf } from "./positions";

const WALLET = "BdHBxJjFrR8Ra6wQfp3P5VyinXm7u2EcJ1CRwtN38BBA";
const fixture = <T>(name: string): T => JSON.parse(readFileSync(join(process.cwd(), "fixtures", name), "utf8"));
const state = fixture<TraderStateResponse>("trader-state.json");
const markets = fixture<MarketConfig[]>("markets.json");
const stats = fixture<{ markets: { symbol: string; mark_price: number }[] }>("markets-stats.json");

describe("loadPositions", async () => {
  const calls: string[] = [];
  const data = createPhoenixData({ fetch: fixtureFetch(calls) });
  const positions = await data.loadPositions(WALLET);

  it("maps every open position in every subaccount", () => {
    const expected = state.snapshot.subaccounts.flatMap((s) => (s.positions ?? []).filter((p) => p.basePositionLots !== "0"));
    expect(positions).toHaveLength(expected.length);
    expect(new Set(positions.map((p) => p.subaccountIndex)).size).toBeGreaterThan(1);
    expect(calls.some((u) => u.endsWith(`/v1/trader/state/${WALLET}`))).toBe(true);
  });

  it("parses size, entry, mark, maintenance and a missing liquidation price", () => {
    const aapl = positions.find((p) => p.symbol === "AAPL" && p.subaccountIndex === 0)!;
    expect(aapl.wallet).toBe(WALLET);
    expect(aapl.assetClass).toBe("equities");
    expect(aapl.size).toBeCloseTo(0.007, 9);
    expect(aapl.entryPrice).toBe(351.61);
    expect(aapl.markPrice).toBe(stats.markets.find((s) => s.symbol === "AAPL")!.mark_price);
    expect(aapl.maintenanceMargin).toBeCloseTo(0.061505, 6);
    expect(aapl.maxLeverage).toBe(20);
    expect(aapl.liquidationPrice).toBeNull();
  });

  it("reads Phoenix liquidation prices with their own decimals", () => {
    const amat = positions.find((p) => p.symbol === "AMAT" && p.subaccountIndex === 0)!;
    expect(amat.liquidationPrice).toBeCloseTo(15803.16, 2);
    expect(amat.size).toBeLessThan(0);
  });

  it("splits cross collateral pro rata by notional so leverage equals account leverage", () => {
    const cross = positions.filter((p) => p.subaccountIndex === 0);
    const total = cross.reduce((s, p) => s + p.collateral, 0);
    expect(total).toBeCloseTo(75.288182, 6);
    const notional = cross.reduce((s, p) => s + Math.abs(p.size) * p.markPrice, 0);
    for (const p of cross) expect(p.leverage).toBeCloseTo(notional / total, 9);
  });

  it("gives an isolated subaccount's whole collateral to its single position", () => {
    const sub = state.snapshot.subaccounts.find((s) => s.subaccountIndex === 2)!;
    const [p] = positions.filter((x) => x.subaccountIndex === 2);
    expect(p.collateral).toBeCloseTo(Number(sub.collateral) / 1e6, 9);
    expect(p.leverage).toBeCloseTo((Math.abs(p.size) * p.markPrice) / p.collateral, 9);
  });
});

describe("assetClassOf", () => {
  const bySymbol = (s: string) => markets.find((m) => m.symbol === s);
  it("maps metadata asset classes, fx and pre-IPO classifications", () => {
    expect(assetClassOf(bySymbol("CRM"))).toBe("equities");
    expect(assetClassOf(bySymbol("GOLD"))).toBe("commodities");
    expect(assetClassOf(bySymbol("BTC"))).toBe("crypto");
    expect(assetClassOf(bySymbol("GBPUSD"))).toBe("fx");
    const ant = bySymbol("ANT")!;
    expect(assetClassOf({ ...ant, metadata: { ...ant.metadata, classifications: ["pre-ipo"] } })).toBe("preipo");
  });
});
