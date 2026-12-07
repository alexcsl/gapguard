import { describe, expect, it } from "vitest";
import {
  fedStance,
  impliedProbability,
  loadMacroOdds,
  macroHedgeEstimate,
  oddsForCatalyst,
  pickMacroHedge,
  pivotalRungs,
  toMacroOdds,
} from "./kalshi";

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
  it("uses the mid of a tight quote and ignores empty or stale books", () => {
    expect(impliedProbability(market("x", "0.60", "0.70"))).toBeCloseTo(0.65);
    expect(impliedProbability(market("x", "0.00", "0.01"))).toBeCloseTo(0.005);
    expect(impliedProbability({ ...market("x", "", ""), last_price_dollars: "0.2" })).toBeNull();
    expect(impliedProbability(market("x", "0.00", "1.00"))).toBeNull();
  });

  it("reads Fed stance from outcome labels", () => {
    expect(fedStance("Fed maintains rate")).toBe(0);
    expect(fedStance("Hike 25bps")).toBe(1);
    expect(fedStance("Hike >25bps")).toBe(2);
    expect(fedStance("Cut 25bps")).toBe(-1);
    expect(fedStance("Cut >25bps")).toBe(-2);
    expect(fedStance("Something else")).toBeNull();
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

  it("hedges the surprise that hurts each side, priced at the ask", () => {
    const fomc = toMacroOdds("FOMC", "KXFEDDECISION", false, {
      event_ticker: "KXFEDDECISION-26DEC",
      title: "Fed decision",
      markets: [
        market("Cut 25bps", "0.06", "0.08"),
        market("Fed maintains rate", "0.10", "0.12"),
        market("Hike 25bps", "0.70", "0.72"),
        market("Hike >25bps", "0.08", "0.10"),
      ],
    })!;
    const longHedge = macroHedgeEstimate(fomc, 100, 1)!;
    expect(longHedge).toMatchObject({ side: "YES", contractLabel: "Hike >25bps", pays: "hawkish" });
    expect(longHedge.price).toBeCloseTo(0.1);
    expect(longHedge.contracts).toBe(112);
    const shortHedge = macroHedgeEstimate(fomc, 100, -1)!;
    expect(shortHedge).toMatchObject({ side: "YES", pays: "dovish" });
    expect(shortHedge.contractLabel).toBe("Fed maintains rate or Cut 25bps");
    expect(shortHedge.price).toBeCloseTo(0.2);

    const cpi = toMacroOdds("CPI", "KXCPI", true, {
      event_ticker: "KXCPI-26NOV",
      title: "CPI",
      markets: [
        market("Above -0.3%", "0.94", "0.95"),
        market("Above -0.2%", "0.68", "0.69"),
        market("Above -0.1%", "0.28", "0.29"),
        market("Above 0.6%", "0.00", "1.00"),
      ],
    })!;
    expect(cpi.outcomes.map((o) => o.label)).not.toContain("Above 0.6%");
    const hot = macroHedgeEstimate(cpi, 100, 1)!;
    expect(hot).toMatchObject({ side: "YES", contractLabel: "Above -0.1%", pays: "hot" });
    expect(hot.price).toBeCloseTo(0.29);
    expect(hot.contracts).toBe(141);
    const cool = macroHedgeEstimate(cpi, 100, -1)!;
    expect(cool).toMatchObject({ side: "NO", contractLabel: "Above -0.2%", pays: "cool" });
    expect(cool.price).toBeCloseTo(0.32);
  });

  it("skips contracts with zero bid or price below 0.05", () => {
    const illiquidFomc = toMacroOdds("FOMC", "KXFEDDECISION", false, {
      event_ticker: "KXFEDDECISION-26DEC",
      title: "Fed decision",
      markets: [
        market("Cut 25bps", "0.00", "0.08"),
        market("Fed maintains rate", "0.02", "0.04"),
        market("Hike 25bps", "0.95", "0.96"),
        market("Hike >25bps", "0.01", "0.02"),
      ],
    })!;
    expect(macroHedgeEstimate(illiquidFomc, 100, 1)).toBeNull();
    expect(macroHedgeEstimate(illiquidFomc, 100, -1)).toBeNull();

    const illiquidCpi = toMacroOdds("CPI", "KXCPI", true, {
      event_ticker: "KXCPI-26NOV",
      title: "CPI",
      markets: [
        market("Above 0.1%", "0.96", "0.97"),
        market("Above 0.2%", "0.00", "0.06"),
        market("Above 0.3%", "0.02", "0.04"),
      ],
    })!;
    expect(macroHedgeEstimate(illiquidCpi, 100, 1)).toBeNull();
    expect(macroHedgeEstimate(illiquidCpi, 100, -1)).toBeNull();
  });

  it("evaluates all risky macro catalysts and prefers contested markets with a liquid hedge", () => {
    const fomcIlliquid = toMacroOdds("FOMC", "KXFEDDECISION", false, {
      event_ticker: "KXFEDDECISION-26DEC",
      title: "Fed decision",
      markets: [market("Fed maintains rate", "0.96", "0.97"), market("Hike 25bps", "0.01", "0.02")],
    })!;
    const fomcUncontestedLiquid = toMacroOdds("FOMC", "KXFEDDECISION", false, {
      event_ticker: "KXFEDDECISION-26DEC",
      title: "Fed decision",
      markets: [market("Fed maintains rate", "0.84", "0.86"), market("Hike 25bps", "0.12", "0.14")],
    })!;
    const cpiContested = toMacroOdds("CPI", "KXCPI", true, {
      event_ticker: "KXCPI-26NOV",
      title: "CPI",
      markets: [
        market("Above 0.2%", "0.55", "0.57", "2026-12-10T13:29:00Z"),
        market("Above 0.3%", "0.30", "0.32", "2026-12-10T13:29:00Z"),
      ],
    })!;
    const assessments = [
      {
        catalyst: { kind: "macro", label: "FOMC decision", startsAt: "2026-12-09T19:00:00Z", endsAt: "2026-12-09T21:00:00Z" },
        level: "danger",
        distanceToLiq: 0.05,
      },
      {
        catalyst: { kind: "macro", label: "US CPI (Nov 2026)", startsAt: "2026-12-10T13:30:00Z", endsAt: "2026-12-10T15:30:00Z" },
        level: "watch",
        distanceToLiq: 0.05,
      },
    ];

    const fromIlliquidFirst = pickMacroHedge(assessments, [fomcIlliquid, cpiContested], 10_000, 1);
    expect(fromIlliquidFirst).toMatchObject({ topic: "CPI", contractLabel: "Above 0.3%", side: "YES", pays: "hot" });

    const preferContested = pickMacroHedge(assessments, [fomcUncontestedLiquid, cpiContested], 10_000, 1);
    expect(preferContested).toMatchObject({ topic: "CPI", contractLabel: "Above 0.3%", side: "YES", pays: "hot" });

    const fallbackUncontested = pickMacroHedge(assessments, [fomcUncontestedLiquid], 10_000, 1);
    expect(fallbackUncontested).toMatchObject({ topic: "FOMC", contractLabel: "Hike 25bps", side: "YES", pays: "hawkish" });
  });

  it("aborts loadMacroOdds when Kalshi hangs past timeout", async () => {
    const hangingFetch: typeof fetch = (_url, init) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => reject(init.signal!.reason));
      });
    await expect(loadMacroOdds(hangingFetch, Date.now(), 25)).rejects.toMatchObject({ name: "TimeoutError" });
  });

  it("skips a hedge that costs nearly as much as it pays", () => {
    const fomc = toMacroOdds("FOMC", "KXFEDDECISION", false, {
      event_ticker: "E",
      title: "Fed decision",
      markets: [market("Fed maintains rate", "0.50", "0.52"), market("Hike 25bps", "0.44", "0.46"), market("Hike >25bps", "0.44", "0.46")],
    })!;
    expect(macroHedgeEstimate(fomc, 100, 1)).toBeNull();
    expect(macroHedgeEstimate(fomc, 100, -1)).toBeNull();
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
