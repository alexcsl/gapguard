import { describe, expect, it } from "vitest";
import { rpcCall, simulateTransaction } from "./rpc";

describe("tx rpc timeouts", () => {
  it("aborts rpcCall when RPC hangs past timeoutMs", async () => {
    const hangingFetch: typeof fetch = (_url, init) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => reject(init.signal!.reason));
      });
    await expect(rpcCall("https://rpc.test", "getLatestBlockhash", [], hangingFetch, 25)).rejects.toMatchObject({
      name: "TimeoutError",
    });
  });

  it("passes an AbortSignal on simulateTransaction", async () => {
    let sawSignal = false;
    const fetchFn: typeof fetch = async (_url, init) => {
      sawSignal = init?.signal instanceof AbortSignal;
      return Response.json({ result: { value: { err: null, logs: ["ok"], unitsConsumed: 1234 } } });
    };
    const sim = await simulateTransaction("https://rpc.test", "AAAA", fetchFn);
    expect(sawSignal).toBe(true);
    expect(sim).toEqual({ ok: true, logs: ["ok"], error: null, unitsConsumed: 1234 });
  });
});
