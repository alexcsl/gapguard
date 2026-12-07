import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { assessRisk, currentLiquidationPrice } from "../risk";
import type { Catalyst, GapStats } from "../types";
import type { MarketConfig, TraderStateResponse } from "./client";
import { mapTraderState } from "./positions";

const fixture = <T>(name: string): T => JSON.parse(readFileSync(join(process.cwd(), "fixtures", name), "utf8"));
const state = fixture<TraderStateResponse>("trader-state.json");
const markets = fixture<MarketConfig[]>("markets.json");
const stats = fixture<{ markets: { symbol: string; mark_price: number }[] }>("markets-stats.json");
const marks = new Map(stats.markets.map((m) => [m.symbol, m.mark_price]));

const earnings: Catalyst = {
  symbol: "AAPL",
  kind: "earnings",
  startsAt: "2026-12-09T21:00:00Z",
  endsAt: "2026-12-10T15:30:00Z",
  label: "AAPL earnings",
  source: "phoenix_metadata",
};

const gapStats: GapStats = {
  symbol: "AAPL",
  kind: "earnings",
  samples: 4,
  moves: [-0.15, -0.12, -0.1, -0.08],
  p50: 0.11,
  p90: 0.15,
  max: 0.15,
};

describe("Phoenix liquidationPrice semantics", () => {
  it("treats liquidationPrice = -1 in trader-state.json as no liquidation and safe", () => {
    const positions = mapTraderState(state, markets, marks);
    const aapl = positions.find((p) => p.symbol === "AAPL" && p.subaccountIndex === 0)!;
    expect(aapl.liquidationPrice).toBeNull();
    expect(aapl.liquidationSource).toBe("none");
    expect(currentLiquidationPrice(aapl)).toBeNull();

    const assessment = assessRisk(aapl, earnings, gapStats);
    expect(assessment.distanceToLiq).toBeNull();
    expect(assessment.level).toBe("safe");
  });

  it("marks positive Phoenix liquidationPrice as exchange-sourced", () => {
    const positions = mapTraderState(state, markets, marks);
    const amat = positions.find((p) => p.symbol === "AMAT" && p.subaccountIndex === 0)!;
    expect(amat.liquidationPrice).toBeCloseTo(15803.16, 2);
    expect(amat.liquidationSource).toBe("exchange");
    expect(currentLiquidationPrice(amat)).toBeCloseTo(15803.16, 2);
  });

  it("uses local formula only when Phoenix omitted the margin entry", () => {
    const crmMarket = markets.find((m) => m.symbol === "CRM")!;
    const noMarginState: TraderStateResponse = {
      authority: "W1",
      snapshot: {
        subaccounts: [
          {
            subaccountIndex: 1,
            collateral: String(100 * 1e6),
            positions: [
              {
                symbol: "CRM",
                basePositionLots: String(10 * 10 ** crmMarket.baseLotsDecimals),
                entryPriceUsd: "100",
              },
            ],
            margin: null,
          },
        ],
      },
    };
    const [pos] = mapTraderState(noMarginState, [crmMarket], new Map([["CRM", 100]]));
    expect(pos.liquidationPrice).toBeNull();
    expect(pos.liquidationSource).toBe("unknown");
    expect(currentLiquidationPrice(pos)).toBeCloseTo(900 / 9.5, 6);
  });
});
