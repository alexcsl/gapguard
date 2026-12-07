import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { PhoenixDataClient } from "../phoenix";
import { asyncStore, openStore, type Store } from "../store";
import { NOW, WALLET, fixtureAssessment, fixtureCatalyst, fixturePosition, fixtureScan } from "./fixtures";
import type { AlertMessage } from "./format";
import { muteAlert, runTick } from "./runner";
import { NEAR_LIQ_REPEAT_MS, catalystKey, inLeadWindow, nearLiqKey, planAlerts, type PlanOptions } from "./schedule";

const CHAT = "100";
const opts = (over: Partial<PlanOptions> = {}): PlanOptions => ({ chatId: CHAT, leadMinutes: 120, now: NOW, ...over });
const at = (minutes: number) => new Date(NOW.getTime() + minutes * 60_000).toISOString();

let store: Store;
beforeEach(() => {
  store = openStore(":memory:");
});
afterEach(() => store.close());

describe("inLeadWindow", () => {
  it("accepts catalysts that start within the lead time and have not started", () => {
    expect(inLeadWindow(at(115), 120, NOW)).toBe(true);
    expect(inLeadWindow(at(120), 120, NOW)).toBe(true);
    expect(inLeadWindow(at(121), 120, NOW)).toBe(false);
    expect(inLeadWindow(at(0), 120, NOW)).toBe(false);
    expect(inLeadWindow(at(-30), 120, NOW)).toBe(false);
  });
});

describe("planAlerts", () => {
  const scanAt = (minutes: number, level: "safe" | "watch" | "danger", distanceToLiq = 0.06) =>
    fixtureScan([fixtureAssessment({ level, distanceToLiq, catalyst: fixtureCatalyst({ startsAt: at(minutes) }) })]);

  it("alerts watch and danger inside the window only", () => {
    expect(planAlerts(scanAt(115, "danger"), opts(), store)).toHaveLength(1);
    expect(planAlerts(scanAt(115, "watch"), opts(), store)[0].level).toBe("watch");
    expect(planAlerts(scanAt(115, "safe"), opts(), store)).toHaveLength(0);
    expect(planAlerts(scanAt(300, "danger"), opts(), store)).toHaveLength(0);
    expect(planAlerts(scanAt(300, "danger"), opts({ leadMinutes: 360 }), store)).toHaveLength(1);
  });

  it("skips catalysts that already started", () => {
    expect(planAlerts(scanAt(-5, "danger"), opts(), store)).toHaveLength(0);
  });

  it("dedupes and re-alerts only on escalation", () => {
    const watch = scanAt(100, "watch");
    const [first] = planAlerts(watch, opts(), store);
    store.recordAlert(first.key, first.level, NOW);
    expect(planAlerts(watch, opts(), store)).toHaveLength(0);

    const [escalated] = planAlerts(scanAt(100, "danger"), opts(), store);
    expect(escalated.level).toBe("danger");
    store.recordAlert(escalated.key, escalated.level, NOW);
    expect(planAlerts(scanAt(100, "danger"), opts(), store)).toHaveLength(0);
    expect(planAlerts(scanAt(100, "watch"), opts(), store)).toHaveLength(0);
  });

  it("keeps dedupe separate per chat and per catalyst", () => {
    const scan = scanAt(100, "danger");
    const [a] = planAlerts(scan, opts(), store);
    store.recordAlert(a.key, a.level, NOW);
    expect(planAlerts(scan, opts({ chatId: "200" }), store)).toHaveLength(1);
    expect(planAlerts(scanAt(90, "danger"), opts(), store)).toHaveLength(1);
  });

  it("respects mutes", () => {
    const scan = scanAt(100, "danger");
    store.mute(catalystKey(CHAT, scan.positions[0].assessments[0]));
    expect(planAlerts(scan, opts(), store)).toHaveLength(0);
  });

  it("forces a level for dev runs", () => {
    expect(planAlerts(scanAt(100, "safe"), opts({ forceLevel: "watch" }), store)[0].level).toBe("watch");
  });

  it("sends a danger-now alert below 2% at most every 6 hours", () => {
    const scan = scanAt(600, "watch", 0.015);
    const [near] = planAlerts(scan, opts(), store);
    expect(near.reason).toBe("near_liq");
    expect(near.level).toBe("danger");
    store.recordAlert(near.key, near.level, NOW);
    expect(planAlerts(scan, opts(), store)).toHaveLength(0);
    const later = new Date(NOW.getTime() + NEAR_LIQ_REPEAT_MS + 60_000);
    expect(planAlerts(scan, opts({ now: later }), store)).toHaveLength(1);
    expect(planAlerts(scanAt(600, "watch", 0.025), opts(), store)).toHaveLength(0);
  });

  it("sends near_liq even when a position has no catalysts", () => {
    const pos = fixturePosition({ markPrice: 400, liquidationPrice: 396 });
    const scan = fixtureScan([], pos);
    const planned = planAlerts(scan, opts(), store);
    expect(planned).toHaveLength(1);
    expect(planned[0].reason).toBe("near_liq");
    expect(planned[0].level).toBe("danger");
    expect(planned[0].assessment.distanceToLiq).toBeCloseTo(0.01, 10);
    expect(planned[0].key).toEqual(nearLiqKey(CHAT, WALLET, "AVGO", 0));

    const safeNone = fixtureScan([], fixturePosition({ markPrice: 400, liquidationPrice: null, liquidationSource: "none" }));
    expect(planAlerts(safeNone, opts(), store)).toHaveLength(0);
  });

  it("includes subaccountIndex in catalyst and near_liq alert keys", () => {
    const a0 = fixtureAssessment({
      level: "danger",
      distanceToLiq: 0.015,
      position: fixturePosition({ subaccountIndex: 0 }),
      catalyst: fixtureCatalyst({ startsAt: at(100) }),
    });
    const a2 = fixtureAssessment({
      level: "danger",
      distanceToLiq: 0.015,
      position: fixturePosition({ subaccountIndex: 2 }),
      catalyst: fixtureCatalyst({ startsAt: at(100) }),
    });
    expect(catalystKey(CHAT, a0).symbol).toBe("AVGO:0");
    expect(catalystKey(CHAT, a2).symbol).toBe("AVGO:2");
    expect(nearLiqKey(CHAT, WALLET, "AVGO", 0).symbol).toBe("AVGO:0");
    expect(nearLiqKey(CHAT, WALLET, "AVGO", 2).symbol).toBe("AVGO:2");

    const scan = {
      wallet: WALLET,
      scannedAt: NOW.toISOString(),
      horizonDays: 14,
      positions: [
        { position: a0.position, assessments: [a0], worst: a0, fixes: [] },
        { position: a2.position, assessments: [a2], worst: a2, fixes: [] },
      ],
    };
    const first = planAlerts(scan, opts(), store);
    expect(first).toHaveLength(4);
    for (const p of first.filter((x) => x.key.symbol === "AVGO:0")) store.recordAlert(p.key, p.level, NOW);
    const second = planAlerts(scan, opts(), store);
    expect(second).toHaveLength(2);
    expect(second.every((x) => x.key.symbol === "AVGO:2")).toBe(true);
  });
});

describe("runTick", () => {
  const assessment = fixtureAssessment({ catalyst: fixtureCatalyst({ startsAt: at(100) }) });
  const data = (fail = false) =>
    ({
      loadPositions: async () => {
        if (fail) throw new Error("GET trader -> 429");
        return [fixturePosition()];
      },
      loadCatalysts: async () => [assessment.catalyst],
      loadGapStats: async () => assessment.stats,
      clearCache: () => {},
    }) as unknown as PhoenixDataClient;

  it("sends once, records, and lets the chat mute it", async () => {
    store.subscribe(CHAT, WALLET, NOW);
    const sent: AlertMessage[] = [];
    const sender = { send: async (_: string, m: AlertMessage) => void sent.push(m) };
    const deps = { data: data(), store: asyncStore(store), appUrl: "https://g.app", log: () => {}, sender, now: () => NOW, forceLevel: "danger" as const };
    expect((await runTick(deps)).sent).toBe(1);
    expect((await runTick(deps)).sent).toBe(0);
    const muteId = Number(sent[0].buttons[1].callbackData!.split(":")[1]);
    expect(await muteAlert(asyncStore(store), muteId, "999")).toBe(false);
    expect(await muteAlert(asyncStore(store), muteId, CHAT)).toBe(true);
    expect(store.isMuted(catalystKey(CHAT, { ...assessment, position: fixturePosition() }), NOW)).toBe(true);
  });

  it("forgets the alert when sending fails so the next tick retries", async () => {
    store.subscribe(CHAT, WALLET, NOW);
    const sender = { send: async () => { throw new Error("403"); } };
    const deps = { data: data(), store: asyncStore(store), appUrl: "https://g.app", log: () => {}, sender, now: () => NOW, forceLevel: "danger" as const };
    expect((await runTick(deps)).sent).toBe(0);
    expect(store.sentFor(catalystKey(CHAT, assessment))).toHaveLength(0);
  });

  it("logs and skips wallets whose scan fails", async () => {
    store.subscribe(CHAT, WALLET, NOW);
    const logs: string[] = [];
    const r = await runTick({ data: data(true), store: asyncStore(store), appUrl: "x", log: (m) => logs.push(m), sender: null, now: () => NOW });
    expect(r).toEqual({ wallets: 1, failed: 1, sent: 0, deferred: 0 });
    expect(logs[0]).toContain("429");
  });

  it("keeps the other positions when one symbol fails", async () => {
    const flaky = {
      ...data(),
      loadPositions: async () => [fixturePosition({ symbol: "BAD" }), fixturePosition()],
      loadCatalysts: async (symbol: string) => {
        if (symbol === "BAD") throw new Error("candles -> 429");
        return [assessment.catalyst];
      },
    } as unknown as PhoenixDataClient;
    const logs: string[] = [];
    const extra = [{ wallet: WALLET, telegramChatId: "cli", leadTimeMinutes: 120, minLevel: "watch" as const }];
    const r = await runTick({ data: flaky, store: asyncStore(store), appUrl: "x", log: (m) => logs.push(m), sender: null, now: () => NOW, forceLevel: "danger", extraSubscriptions: extra });
    expect(r).toEqual({ wallets: 1, failed: 1, sent: 1, deferred: 0 });
    expect(logs[0]).toContain("BAD failed");
  });

  it("leaves wallets for the next tick once the time budget is spent", async () => {
    const extra = ["w1", "w2", "w3"].map((wallet) => ({ wallet, telegramChatId: "cli", leadTimeMinutes: 120, minLevel: "watch" as const }));
    const r = await runTick({
      data: data(),
      store: asyncStore(store),
      appUrl: "x",
      log: () => undefined,
      sender: null,
      now: () => NOW,
      extraSubscriptions: extra,
      deadline: Date.now() - 1,
    });
    expect(r).toMatchObject({ wallets: 3, deferred: 3 });
  });

  it("prints in dry-run without recording", async () => {
    const logs: string[] = [];
    const r = await runTick({
      data: data(),
      store: asyncStore(store),
      appUrl: "https://g.app",
      log: (m) => logs.push(m),
      sender: null,
      now: () => NOW,
      forceLevel: "watch",
      extraSubscriptions: [{ wallet: WALLET, telegramChatId: "cli", leadTimeMinutes: 120, minLevel: "watch" }],
    });
    expect(r.sent).toBe(1);
    expect(logs[0]).toContain("[dry-run] to chat cli");
    expect(store.sentFor(catalystKey("cli", assessment))).toHaveLength(0);
  });
});
