import type { BuiltTx } from "../types";

export type Simulation = BuiltTx["simulation"];

type FetchLike = typeof fetch;

interface RpcResponse<T> {
  result?: T;
  error?: { code: number; message: string };
}

export const RPC_TIMEOUT_MS = 10_000;

export async function rpcCall<T>(
  rpcUrl: string,
  method: string,
  params: unknown[],
  fetchImpl: FetchLike,
  timeoutMs = RPC_TIMEOUT_MS,
): Promise<T> {
  const res = await fetchImpl(rpcUrl, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) throw new Error(`${method} -> HTTP ${res.status}`);
  const body = (await res.json()) as RpcResponse<T>;
  if (body.error) throw new Error(`${method} -> ${body.error.code} ${body.error.message}`);
  return body.result as T;
}

export async function getLatestBlockhash(rpcUrl: string, fetchImpl: FetchLike = fetch): Promise<string> {
  const result = await rpcCall<{ value: { blockhash: string } }>(
    rpcUrl,
    "getLatestBlockhash",
    [{ commitment: "confirmed" }],
    fetchImpl,
  );
  return result.value.blockhash;
}

interface SimulateValue {
  err: unknown;
  logs: string[] | null;
  unitsConsumed?: number | null;
}

export async function simulateTransaction(rpcUrl: string, base64: string, fetchImpl: FetchLike = fetch): Promise<Simulation> {
  try {
    const result = await rpcCall<{ value: SimulateValue }>(
      rpcUrl,
      "simulateTransaction",
      [base64, { encoding: "base64", sigVerify: false, replaceRecentBlockhash: true, commitment: "confirmed" }],
      fetchImpl,
    );
    const { err, logs, unitsConsumed } = result.value;
    return {
      ok: err === null,
      logs: logs ?? [],
      error: err === null ? null : JSON.stringify(err),
      unitsConsumed: unitsConsumed ?? null,
    };
  } catch (e) {
    return { ok: false, logs: [], error: e instanceof Error ? e.message : String(e), unitsConsumed: null };
  }
}

export interface SignatureStatus {
  confirmed: boolean;
  err: string | null;
  confirmationStatus: string | null;
}

export async function getSignatureStatus(
  rpcUrl: string,
  signature: string,
  fetchImpl: FetchLike = fetch,
): Promise<SignatureStatus> {
  const result = await rpcCall<{ value: ({ err: unknown; confirmationStatus: string | null } | null)[] }>(
    rpcUrl,
    "getSignatureStatuses",
    [[signature], { searchTransactionHistory: true }],
    fetchImpl,
  );
  const status = result.value[0];
  if (!status) return { confirmed: false, err: null, confirmationStatus: null };
  const confirmed = status.confirmationStatus === "confirmed" || status.confirmationStatus === "finalized";
  return {
    confirmed,
    err: status.err === null ? null : JSON.stringify(status.err),
    confirmationStatus: status.confirmationStatus,
  };
}
