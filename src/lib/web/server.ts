import { PublicKey } from "@solana/web3.js";
import { createPhoenixData, type PhoenixDataClient } from "@/lib/phoenix";
import { DEFAULT_API_URL, PHOENIX_PACER, PhoenixHttp } from "@/lib/phoenix/client";
import { withSharedStats } from "@/lib/phoenix/shared-stats";
import { redisConfigFromEnv, RedisStore } from "@/lib/store/redis";
import { riskEngine } from "@/lib/risk";
import { currentLiquidationPrice } from "@/lib/risk/liquidation";
import { scanPositions, type PositionScan } from "@/lib/scan";
import { createTxBuilder, type GapguardTxBuilder } from "@/lib/tx";
import type { Position, RiskAssessment } from "@/lib/types";
import type { ScanEvent, WebPositionScan, WebWalletScan } from "./api-types";
import { sortScans } from "./sort";

export const PHOENIX_API_URL = process.env.PHOENIX_API_URL ?? DEFAULT_API_URL;
export const SOLANA_RPC_URL = process.env.SOLANA_RPC_URL ?? "https://api.mainnet-beta.solana.com";
const SCAN_CONCURRENCY = 2;
const RATE_LIMIT_ATTEMPTS = 3;
const RATE_LIMIT_BACKOFF_MS = 5_000;

interface Singletons {
  data: PhoenixDataClient;
  http: PhoenixHttp;
  builder?: GapguardTxBuilder;
}

const store = globalThis as unknown as { __gapguard?: Singletons };

export function sharedKv(): RedisStore | null {
  const cfg = redisConfigFromEnv();
  return cfg ? new RedisStore(cfg) : null;
}

function singletons(): Singletons {
  if (!store.__gapguard) {
    const http = new PhoenixHttp(PHOENIX_API_URL, (...args) => fetch(...args), PHOENIX_PACER);
    store.__gapguard = {
      data: withSharedStats(createPhoenixData({ apiUrl: PHOENIX_API_URL, http }), sharedKv()),
      http,
    };
  }
  return store.__gapguard;
}

export const phoenixData = () => singletons().data;
export const phoenixHttp = () => singletons().http;

export function txBuilder(): GapguardTxBuilder {
  const s = singletons();
  const builderAuthority = process.env.FLIGHT_BUILDER_AUTHORITY?.trim();
  s.builder ??= createTxBuilder({
    rpcUrl: SOLANA_RPC_URL,
    apiUrl: PHOENIX_API_URL,
    flight: builderAuthority ? { builderAuthority, builderPdaIndex: 0, builderSubaccountIndex: 0 } : undefined,
  });
  return s.builder;
}

export class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly code: string,
  ) {
    super(message);
  }
}

export function parseWallet(raw: string | null | undefined): string {
  const value = (raw ?? "").trim();
  try {
    if (value.length < 32 || value.length > 44) throw new Error("length");
    return new PublicKey(value).toBase58();
  } catch {
    throw new HttpError(400, "That is not a valid Solana wallet address.", "invalid_wallet");
  }
}

export function toHttpError(e: unknown): HttpError {
  if (e instanceof HttpError) return e;
  const message = e instanceof Error ? e.message : String(e);
  if (/-> 429\b/.test(message)) {
    return new HttpError(429, "Phoenix is rate limiting requests right now. Try again in a minute.", "rate_limited");
  }
  if (/-> 404\b/.test(message)) return new HttpError(404, "Phoenix has no record of this wallet.", "not_found");
  const name = typeof e === "object" && e !== null && "name" in e ? String((e as { name?: unknown }).name) : "";
  if (name === "TimeoutError" || name === "AbortError" || /fetch failed|ENOTFOUND|ECONNRESET|ETIMEDOUT|timed?\s*out/i.test(message)) {
    return new HttpError(502, "Could not reach Phoenix. Check the connection and try again.", "upstream_unreachable");
  }
  const safe = message.replace(/(api[-_]?key|token)=[^&\s"']+/gi, "$1=***");
  console.error("[gapguard] internal error:", safe);
  return new HttpError(500, safe, "internal");
}

export function errorJson(e: unknown): Response {
  const err = toHttpError(e);
  return Response.json({ error: err.message, code: err.code }, { status: err.status });
}

async function assertAccount(wallet: string): Promise<void> {
  const state = (await phoenixHttp().traderState(wallet)) as unknown as {
    snapshot?: { subaccounts?: unknown[]; capabilities?: { state?: string } };
  };
  const uninitialized = state.snapshot?.capabilities?.state === "uninitialized";
  if (uninitialized && (state.snapshot?.subaccounts?.length ?? 0) === 0) {
    throw new HttpError(404, "This wallet has no Phoenix account yet.", "no_account");
  }
}

function slimAssessment(a: RiskAssessment): RiskAssessment {
  const { symbol, kind, samples, moves, ups, downs, p50, p90, max } = a.stats;
  return { ...a, stats: { symbol, kind, samples, moves, ups, downs, p50, p90, max } };
}

function slim(scan: PositionScan): WebPositionScan {
  return {
    position: scan.position,
    assessments: scan.assessments.map(slimAssessment),
    worst: scan.worst ? slimAssessment(scan.worst) : null,
    fixes: scan.fixes,
  };
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function scanWithoutLiquidation(position: Position, horizonDays: number): Promise<WebPositionScan> {
  const catalysts = await phoenixData().loadCatalysts(position.symbol, horizonDays);
  const assessments = catalysts.map((c) =>
    riskEngine.assessRisk(position, c, { symbol: position.symbol, kind: c.kind, samples: 0, moves: [], p50: 0, p90: 0, max: 0 }),
  );
  return { position, assessments, worst: assessments[0] ?? null, fixes: [] };
}

export async function scanOne(position: Position, horizonDays: number): Promise<WebPositionScan> {
  for (let attempt = 1; ; attempt++) {
    try {
      if (currentLiquidationPrice(position) === null) return await scanWithoutLiquidation(position, horizonDays);
      const [scan] = await scanPositions(phoenixData(), [position], { horizonDays });
      return slim(scan);
    } catch (e) {
      const err = toHttpError(e);
      if (err.code === "rate_limited" && attempt < RATE_LIMIT_ATTEMPTS) {
        await sleep(RATE_LIMIT_BACKOFF_MS * attempt);
        continue;
      }
      const message = err.code === "rate_limited" ? "Phoenix rate limited this market's history. Rescan later." : err.message;
      return { position, assessments: [], worst: null, fixes: [], error: message };
    }
  }
}

export async function loadWalletPositions(wallet: string): Promise<Position[]> {
  const [positions] = await Promise.all([phoenixData().loadPositions(wallet), assertAccount(wallet)]);
  return positions;
}

export async function scanWalletConcurrent(
  wallet: string,
  horizonDays: number,
  emit?: (event: ScanEvent) => void,
  signal?: AbortSignal,
): Promise<WebWalletScan> {
  const started = Date.now();
  const positions = (await loadWalletPositions(wallet)).sort(
    (a, b) => Math.abs(b.size * b.markPrice) - Math.abs(a.size * a.markPrice),
  );
  if (signal?.aborted) {
    return { wallet, scannedAt: new Date().toISOString(), horizonDays, durationMs: Date.now() - started, positions: [] };
  }
  emit?.({ type: "start", wallet, total: positions.length, horizonDays });
  const results: WebPositionScan[] = [];
  let next = 0;
  const worker = async () => {
    while (next < positions.length && !signal?.aborted) {
      const position = positions[next++];
      const scan = await scanOne(position, horizonDays);
      if (signal?.aborted) return;
      results.push(scan);
      emit?.({ type: "position", done: results.length, total: positions.length, scan });
    }
  };
  await Promise.all(Array.from({ length: Math.min(SCAN_CONCURRENCY, positions.length) }, worker));
  return {
    wallet,
    scannedAt: new Date().toISOString(),
    horizonDays,
    durationMs: Date.now() - started,
    positions: sortScans(results),
  };
}
