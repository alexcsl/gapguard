import { beforeEach, describe, expect, it } from "vitest";
import { RedisStore, redisConfigFromEnv } from "./redis";
import { DEFAULT_LEAD_MINUTES, MAX_WALLETS_PER_CHAT, type AlertKey } from "./types";

type Cmd = (string | number)[];

/** Minimal in-memory stand-in for the Upstash REST API, covering the commands RedisStore uses. */
function fakeUpstash() {
  const strings = new Map<string, string>();
  const sets = new Map<string, Set<string>>();
  const zsets = new Map<string, Map<string, number>>();
  const hashes = new Map<string, Map<string, string>>();
  const run = (c: Cmd): unknown => {
    const [op, key, ...a] = c.map(String);
    switch (op) {
      case "GET":
        return strings.get(key) ?? null;
      case "SET":
        strings.set(key, a[0]);
        return "OK";
      case "DEL":
        return Number(strings.delete(key));
      case "INCR": {
        const n = Number(strings.get(key) ?? 0) + 1;
        strings.set(key, String(n));
        return n;
      }
      case "SADD":
        sets.set(key, (sets.get(key) ?? new Set()).add(a[0]));
        return 1;
      case "SMEMBERS":
        return [...(sets.get(key) ?? [])];
      case "ZADD":
        zsets.set(key, (zsets.get(key) ?? new Map()).set(a[1], Number(a[0])));
        return 1;
      case "ZRANGE":
        return [...(zsets.get(key) ?? new Map<string, number>()).entries()].sort((x, y) => x[1] - y[1]).map(([m]) => m);
      case "ZREM":
        return Number(zsets.get(key)?.delete(a[0]) ?? false);
      case "HSET":
        hashes.set(key, (hashes.get(key) ?? new Map()).set(a[0], a[1]));
        return 1;
      case "HGET":
        return hashes.get(key)?.get(a[0]) ?? null;
      case "HDEL":
        return Number(hashes.get(key)?.delete(a[0]) ?? false);
      case "HGETALL":
        return [...(hashes.get(key) ?? new Map<string, string>()).entries()].flat();
      case "EXPIRE":
        return 1;
      default:
        return { error: `unsupported ${op}` };
    }
  };
  const fetchFn = (async (url: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body));
    const out = String(url).endsWith("/pipeline") ? (body as Cmd[]).map((c) => ({ result: run(c) })) : { result: run(body) };
    return new Response(JSON.stringify(out), { status: 200 });
  }) as unknown as typeof fetch;
  return fetchFn;
}

const CHAT = "42";
const WALLET = "BdHBxJjFrR8Ra6wQfp3P5VyinXm7u2EcJ1CRwtN38BBA";
const key: AlertKey = { chatId: CHAT, wallet: WALLET, symbol: "AVGO", kind: "earnings", startsAt: "2026-12-09T21:00:00.000Z" };

let store: RedisStore;

beforeEach(() => {
  store = new RedisStore({ url: "https://redis.test", token: "t", fetch: fakeUpstash() });
});

describe("RedisStore", () => {
  it("reads Vercel and Upstash env names", () => {
    expect(redisConfigFromEnv({ KV_REST_API_URL: "https://a/", KV_REST_API_TOKEN: "x" })).toEqual({ url: "https://a", token: "x" });
    expect(redisConfigFromEnv({ UPSTASH_REDIS_REST_URL: "https://b", UPSTASH_REDIS_REST_TOKEN: "y" })).toEqual({ url: "https://b", token: "y" });
    expect(redisConfigFromEnv({})).toBeNull();
  });

  it("stores lead time with the default and clamp", async () => {
    expect(await store.leadTime(CHAT)).toBe(DEFAULT_LEAD_MINUTES);
    expect(await store.setLeadTime(CHAT, 99_999)).toBe(2880);
    expect(await store.leadTime(CHAT)).toBe(2880);
  });

  it("subscribes up to the wallet limit and lists subscriptions", async () => {
    for (let i = 0; i < MAX_WALLETS_PER_CHAT; i++) expect(await store.subscribe(CHAT, `w${i}`, new Date(1000 + i))).toBe(true);
    expect(await store.subscribe(CHAT, "extra")).toBe(false);
    expect(await store.subscribe(CHAT, "w0")).toBe(true);
    expect(await store.walletsFor(CHAT)).toEqual(["w0", "w1", "w2"]);
    await store.setLeadTime(CHAT, 60);
    const subs = await store.subscriptions();
    expect(subs).toHaveLength(3);
    expect(subs[0]).toEqual({ wallet: "w0", telegramChatId: CHAT, leadTimeMinutes: 60, minLevel: "watch" });
    expect(await store.unsubscribe(CHAT, "w1")).toBe(true);
    expect(await store.unsubscribe(CHAT, "w1")).toBe(false);
  });

  it("records, dedupes and deletes alerts", async () => {
    const id = await store.recordAlert(key, "watch", new Date("2026-12-09T18:00:00Z"));
    expect(await store.recordAlert(key, "watch", new Date("2026-12-09T19:00:00Z"))).toBe(id);
    const danger = await store.recordAlert(key, "danger", new Date("2026-12-09T19:30:00Z"));
    expect(danger).not.toBe(id);
    const ledger = await store.ledger(CHAT, WALLET);
    expect(ledger.sentFor(key).map((s) => s.level)).toEqual(["danger", "watch"]);
    expect((await store.alertById(id))?.symbol).toBe("AVGO");
    await store.deleteAlert(danger);
    expect((await store.ledger(CHAT, WALLET)).sentFor(key)).toHaveLength(1);
    expect(await store.alertById(danger)).toBeNull();
  });

  it("mutes until an expiry or for good", async () => {
    const now = new Date("2026-12-09T18:00:00Z");
    await store.mute(key, new Date("2026-12-09T20:00:00Z"));
    let ledger = await store.ledger(CHAT, WALLET);
    expect(ledger.isMuted(key, now)).toBe(true);
    expect(ledger.isMuted(key, new Date("2026-12-09T21:00:00Z"))).toBe(false);
    await store.mute(key, null);
    ledger = await store.ledger(CHAT, WALLET);
    expect(ledger.isMuted(key, new Date("2027-01-01T00:00:00Z"))).toBe(true);
    expect(ledger.isMuted({ ...key, symbol: "ORCL" }, now)).toBe(false);
  });

  it("aborts requests that exceed timeoutMs", async () => {
    const hangingFetch: typeof fetch = (_url, init) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => reject(init.signal!.reason));
      });
    const slowStore = new RedisStore({ url: "https://redis.test", token: "t", fetch: hangingFetch, timeoutMs: 25 });
    await expect(slowStore.cmd("PING")).rejects.toMatchObject({ name: "TimeoutError" });
  });
});
