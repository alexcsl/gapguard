import { afterEach, describe, expect, it, vi } from "vitest";
import { fixtureFetch } from "./fixtureFetch";
import { NASDAQ_API_URL, PhoenixHttp, TTL_MARKS, TTL_TRADER } from "./client";
import { createPhoenixData } from "./index";

afterEach(() => {
  vi.useRealTimers();
});

describe("PhoenixHttp caching and timeouts", () => {
  it("dedupes traderState only within TTL_TRADER and refetches marks after TTL_MARKS", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-07T00:00:00Z"));
    let traderCalls = 0;
    let statsCalls = 0;
    const fetchFn: typeof fetch = async (input) => {
      const url = String(input);
      if (url.includes("/v1/trader/state/")) {
        traderCalls++;
        return Response.json({ authority: "w", snapshot: { subaccounts: [] } });
      }
      if (url.includes("/v1/markets/stats/latest")) {
        statsCalls++;
        return Response.json({ markets: [{ symbol: "CRM", mark_price: 200 + statsCalls }] });
      }
      throw new Error(`unexpected ${url}`);
    };
    const http = new PhoenixHttp("https://phoenix.test", fetchFn);

    await Promise.all([http.traderState("walletA"), http.traderState("walletA")]);
    expect(traderCalls).toBe(1);

    vi.advanceTimersByTime(TTL_TRADER + 1);
    await http.traderState("walletA");
    expect(traderCalls).toBe(2);

    const marks1 = await http.markPrices();
    expect(marks1.get("CRM")).toBe(201);
    expect(statsCalls).toBe(1);

    vi.advanceTimersByTime(TTL_MARKS - 100);
    expect((await http.markPrices()).get("CRM")).toBe(201);
    expect(statsCalls).toBe(1);

    vi.advanceTimersByTime(200);
    expect((await http.markPrices()).get("CRM")).toBe(202);
    expect(statsCalls).toBe(2);
  });

  it("shares one PhoenixHttp cache between createPhoenixData and direct traderState callers", async () => {
    const base = fixtureFetch();
    let traderCalls = 0;
    const fetchFn: typeof fetch = async (input, init) => {
      if (String(input).includes("/v1/trader/state/")) traderCalls++;
      return base(input, init);
    };
    const http = new PhoenixHttp("https://perp-api.phoenix.trade", fetchFn);
    const data = createPhoenixData({ http });
    await Promise.all([
      data.loadPositions("BdHBxJjFrR8Ra6wQfp3P5VyinXm7u2EcJ1CRwtN38BBA"),
      http.traderState("BdHBxJjFrR8Ra6wQfp3P5VyinXm7u2EcJ1CRwtN38BBA"),
    ]);
    expect(traderCalls).toBe(1);
  });

  it("aborts hanging requests with AbortSignal.timeout and falls back on Nasdaq timeout", async () => {
    const hangingFetch: typeof fetch = (_url, init) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => reject(init.signal!.reason));
      });
    const http = new PhoenixHttp("https://phoenix.test", hangingFetch);
    await expect(http.json("https://phoenix.test/v1/markets/stats/latest", undefined, 25)).rejects.toMatchObject({
      name: "TimeoutError",
    });

    const base = fixtureFetch();
    const nasdaqTimeoutFetch: typeof fetch = async (input, init) => {
      const url = String(input);
      if (url.startsWith(NASDAQ_API_URL)) {
        expect(init?.signal).toBeInstanceOf(AbortSignal);
        const err = new DOMException("The operation was aborted due to timeout", "TimeoutError");
        throw err;
      }
      return base(input, init);
    };
    const data = createPhoenixData({ fetch: nasdaqTimeoutFetch, now: () => Date.parse("2026-12-04T00:00:00Z") });
    const stats = await data.loadGapStats("CRDO", "earnings");
    expect(stats.samples).toBe(1);
    expect(stats.sampleDetails[0].source).toBe("phoenix_mark_1h");
  });
});
