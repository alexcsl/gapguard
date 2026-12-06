import { describe, expect, it } from "vitest";
import { aggregate, loadOrder, walletClass, type ScannedWallet } from "./exchange";
import type { PositionScan } from "./scan";
import type { Catalyst, RiskLevel } from "./types";

const NOW = new Date("2026-12-04T00:00:00Z");

const catalyst = (symbol: string, kind: Catalyst["kind"], startsAt: string, label = `${symbol} ${kind}`): Catalyst => ({
  symbol,
  kind,
  startsAt,
  endsAt: new Date(Date.parse(startsAt) + 3_600_000).toISOString(),
  label,
  source: "phoenix_metadata",
});

function scan(symbol: string, size: number, mark: number, items: [Catalyst, RiskLevel][]): PositionScan {
  const position = {
    wallet: "w",
    subaccountIndex: 0,
    symbol,
    assetClass: "equities" as const,
    size,
    entryPrice: mark,
    markPrice: mark,
    collateral: 0,
    leverage: 5,
    maxLeverage: 10,
    maintenanceMargin: 0,
    liquidationPrice: null,
  };
  const assessments = items.map(([c, level]) => ({
    position,
    catalyst: c,
    stats: { symbol, kind: c.kind, samples: 0, moves: [], p50: 0, p90: 0, max: 0 },
    distanceToLiq: 0.1,
    historicalHitRate: null,
    level,
    reasons: [],
  }));
  const rank = { safe: 0, watch: 1, danger: 2 };
  const worst = assessments.reduce<(typeof assessments)[number] | null>((w, a) => (!w || rank[a.level] > rank[w.level] ? a : w), null);
  return { position, assessments, worst, fixes: [] };
}

describe("exchange aggregate", () => {
  it("classifies wallets with many positions as market makers", () => {
    expect(walletClass(10)).toBe("trader");
    expect(walletClass(117)).toBe("maker");
  });

  it("totals by level and groups trader exposure by catalyst", () => {
    const earnings = catalyst("AVGO", "earnings", "2026-12-09T21:00:00Z", "AVGO earnings, after close");
    const weekendA = catalyst("AVGO", "weekend", "2026-12-05T01:00:00Z");
    const weekendB = catalyst("GOLD", "weekend", "2026-12-05T01:00:00Z");
    const past = catalyst("CRM", "earnings", "2026-12-01T21:00:00Z");
    const wallets: ScannedWallet[] = [
      { cls: "trader", scans: [scan("AVGO", 2, 300, [[earnings, "danger"], [weekendA, "safe"]]), scan("GOLD", -1, 4000, [[weekendB, "watch"], [past, "danger"]])] },
      { cls: "maker", scans: [scan("AVGO", 10, 300, [[earnings, "watch"]])] },
    ];
    const snap = aggregate(wallets, { horizonDays: 7, walletsKnown: 5, positionsSkipped: 1, now: NOW });
    expect(snap.classes.trader.positions).toBe(2);
    expect(snap.classes.trader.notional).toBe(4600);
    expect(snap.classes.trader.levels.danger).toEqual({ positions: 2, notional: 4600 });
    expect(snap.classes.maker.levels.watch.positions).toBe(1);
    expect(snap.catalysts.map((c) => c.label)).toEqual(["Weekend market close", "AVGO earnings, after close"]);
    const weekend = snap.catalysts[0];
    expect(weekend.symbols).toEqual(["AVGO", "GOLD"]);
    expect(weekend.watch).toEqual({ positions: 1, notional: 4000 });
    expect(snap.catalysts[1].danger.notional).toBe(600);
  });
});

describe("loadOrder", () => {
  it("reads wallets with trader positions first, then unseen, then empty and makers, least recently read first", () => {
    const seen = {
      empty: { positions: 0, at: "2026-12-06T00:00:00Z" },
      emptyOld: { positions: 0, at: "2026-12-01T00:00:00Z" },
      trader: { positions: 3, at: "2026-12-06T00:00:00Z" },
      maker: { positions: 120, at: "2026-12-01T00:00:00Z" },
    };
    expect(loadOrder(["maker", "empty", "fresh", "emptyOld", "trader"], seen)).toEqual(["trader", "fresh", "emptyOld", "empty", "maker"]);
  });
});
