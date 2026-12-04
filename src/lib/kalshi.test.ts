import { describe, expect, it } from "vitest";
import { impliedProbability, macroHedgeEstimate, oddsForCatalyst, pivotalRungs, toMacroOdds } from "./kalshi";

const market = (label: string, bid: string, ask: string, close = "2026-12-09T18:59:00Z") => ({
  ticker: label,
  yes_sub_title: label,
  close_time: close,
  status: "active",
  yes_bid_dollars: bid,
  yes_ask_dollars: ask,
  last_price_dollars: "0.5",
});

describe("kalshi", () => {
  it("uses the mid when quoted and the last trade otherwise", () => {
    expect(impliedProbability(market("x", "0.60", "0.70"))).toBeCloseTo(0.65);
    expect(impliedProbability({ ...market("x", "", ""), last_price_dollars: "0.2" })).toBeCloseTo(0.2);
  });

  it("orders exclusive outcomes by probability", () => {
    const odds = toMacroOdds("FOMC", "KXFEDDECISION", false, {
      event_ticker: "KXFEDDECISION-26DEC",
      title: "Fed decision",
      markets: [market("Hold", "0.01", "0.03"), market("Cut 25bps", "0.96", "0.98")],
    })!;
    expect(odds.outcomes[0].label).toBe("Cut 25bps");
    expect(odds.consensus).toBeCloseTo(0.97);
  });

  it("keeps ladders in strike order and finds the rungs nearest a coin flip", () => {
    const odds = toMacroOdds("CPI", "KXCPI", true, {
      event_ticker: "KXCPI-26NOV",
      title: "CPI",
      markets: [
        market("Above 0.3%", "0.30", "0.32"),
        market("Above 0.1%", "0.90", "0.92"),
        market("Above 0.2%", "0.55", "0.57"),
        market("Above 0.4%", "0.05", "0.07"),
      ],
    })!;
    expect(odds.outcomes.map((o) => o.label)).toEqual(["Above 0.1%", "Above 0.2%", "Above 0.3%", "Above 0.4%"]);
    expect(pivotalRungs(odds, 2).map((o) => o.label)).toEqual(["Above 0.2%", "Above 0.3%"]);
    expect(odds.consensus).toBeCloseTo(0.12);
  });

  it("sizes a Kalshi surprise hedge for exclusive and ladder macro markets", () => {
    const fomc = toMacroOdds("FOMC", "KXFEDDECISION", false, {
      event_ticker: "KXFEDDECISION-26DEC",
      title: "Fed decision",
      markets: [market("Hold", "0.04", "0.06"), market("Hike 25bps", "0.94", "0.95")],
    })!;
    const fomcHedge = macroHedgeEstimate(fomc, 100)!;
    expect(fomcHedge.side).toBe("NO");
    expect(fomcHedge.contractLabel).toBe("Hike 25bps");
    expect(fomcHedge.price).toBeCloseTo(0.055);
    expect(fomcHedge.contracts).toBe(106);
    expect(fomcHedge.estimatedCostUsd).toBeCloseTo(5.83, 2);

    const cpi = toMacroOdds("CPI", "KXCPI", true, {
      event_ticker: "KXCPI-26NOV",
      title: "CPI",
      markets: [
        market("Above -0.3%", "0.93", "0.94"),
        market("Above -0.2%", "0.66", "0.67"),
        market("Above -0.1%", "0.28", "0.29"),
      ],
    })!;
    const cpiHedge = macroHedgeEstimate(cpi, 100)!;
    expect(cpiHedge.side).toBe("NO");
    expect(cpiHedge.contractLabel).toBe("Above -0.2%");
    expect(cpiHedge.price).toBeCloseTo(0.335);
    expect(cpiHedge.contracts).toBe(151);
  });

  it("matches a catalyst by topic and date", () => {
    const odds = toMacroOdds("FOMC", "KXFEDDECISION", false, {
      event_ticker: "E",
      title: "Fed decision",
      markets: [market("Hold", "0.5", "0.5")],
    })!;
    expect(oddsForCatalyst([odds], "FOMC decision (with projections)", "2026-12-09T21:00:00Z")).toBe(odds);
    expect(oddsForCatalyst([odds], "FOMC decision", "2027-01-27T21:00:00Z")).toBeNull();
    expect(oddsForCatalyst([odds], "CPI release", "2026-12-09T21:00:00Z")).toBeNull();
  });
});
