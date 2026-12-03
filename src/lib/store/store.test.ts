import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { DEFAULT_LEAD_MINUTES, MAX_WALLETS_PER_CHAT, openStore, type AlertKey, type Store } from "./index";

const NOW = new Date("2026-12-03T12:00:00Z");
const key: AlertKey = { chatId: "1", wallet: "W1", symbol: "AVGO", kind: "earnings", startsAt: "2026-12-03T21:00:00Z" };

let store: Store;
beforeEach(() => {
  store = openStore(":memory:");
});
afterEach(() => store.close());

describe("subscriptions", () => {
  it("adds, lists and removes wallets per chat", () => {
    expect(store.subscribe("1", "W1", NOW)).toBe(true);
    expect(store.subscribe("1", "W1", NOW)).toBe(true);
    expect(store.subscribe("2", "W1", NOW)).toBe(true);
    expect(store.walletsFor("1")).toEqual(["W1"]);
    expect(store.subscriptions()).toEqual([
      { wallet: "W1", telegramChatId: "1", leadTimeMinutes: DEFAULT_LEAD_MINUTES, minLevel: "watch" },
      { wallet: "W1", telegramChatId: "2", leadTimeMinutes: DEFAULT_LEAD_MINUTES, minLevel: "watch" },
    ]);
    expect(store.unsubscribe("1", "W1")).toBe(true);
    expect(store.unsubscribe("1", "W1")).toBe(false);
    expect(store.walletsFor("1")).toEqual([]);
  });

  it("caps wallets per chat", () => {
    for (let i = 0; i < MAX_WALLETS_PER_CHAT; i++) expect(store.subscribe("1", `W${i}`, NOW)).toBe(true);
    expect(store.subscribe("1", "extra", NOW)).toBe(false);
    expect(store.walletsFor("1")).toHaveLength(MAX_WALLETS_PER_CHAT);
  });

  it("stores and clamps lead time per chat", () => {
    expect(store.leadTime("1")).toBe(DEFAULT_LEAD_MINUTES);
    expect(store.setLeadTime("1", 45, NOW)).toBe(45);
    expect(store.setLeadTime("2", 5000, NOW)).toBe(1440);
    expect(store.setLeadTime("3", 1, NOW)).toBe(15);
    store.subscribe("1", "W1", NOW);
    expect(store.subscriptions()[0].leadTimeMinutes).toBe(45);
  });
});

describe("alerts_sent", () => {
  it("records, finds and deletes alerts", () => {
    const id = store.recordAlert(key, "watch", NOW);
    expect(store.alertById(id)).toMatchObject({ ...key, id, level: "watch", sentAt: NOW.toISOString() });
    const danger = store.recordAlert(key, "danger", NOW);
    expect(danger).not.toBe(id);
    expect(store.sentFor(key).map((s) => s.level).sort()).toEqual(["danger", "watch"]);
    const later = new Date(NOW.getTime() + 1000);
    expect(store.recordAlert(key, "watch", later)).toBe(id);
    expect(store.alertById(id)?.sentAt).toBe(later.toISOString());
    store.deleteAlert(id);
    expect(store.alertById(id)).toBeNull();
    expect(store.sentFor({ ...key, chatId: "2" })).toEqual([]);
  });
});

describe("mutes", () => {
  it("mutes permanently or until expiry", () => {
    expect(store.isMuted(key, NOW)).toBe(false);
    store.mute(key, null, NOW);
    expect(store.isMuted(key, NOW)).toBe(true);
    const other = { ...key, kind: "near_liq", startsAt: "" };
    store.mute(other, new Date(NOW.getTime() + 60_000), NOW);
    expect(store.isMuted(other, NOW)).toBe(true);
    expect(store.isMuted(other, new Date(NOW.getTime() + 120_000))).toBe(false);
  });
});
