import {
  EMBER_PROGRAM_ADDRESS,
  FLAME_PROGRAM_ADDRESS,
  FLICKER_PROGRAM_ADDRESS,
  HAWKEYE_PROGRAM_ADDRESS,
  PHOENIX_PROGRAM_ADDRESS,
  SPL_ATA_PROGRAM_ADDRESS,
  SPL_TOKEN_PROGRAM_ADDRESS,
  SYSTEM_PROGRAM_ADDRESS,
  flight,
} from "@ellipsis-labs/rise";
import type { VersionedTransaction } from "@solana/web3.js";
import { redisConfigFromEnv, RedisStore } from "../store/redis";
import { HttpError } from "./server";

const COMPUTE_BUDGET = "ComputeBudget111111111111111111111111111111";
const MEMO = "MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr";

const ALLOWED_PROGRAMS = new Set<string>([
  PHOENIX_PROGRAM_ADDRESS,
  flight.FLIGHT_PROGRAM_ADDRESS,
  EMBER_PROGRAM_ADDRESS,
  FLAME_PROGRAM_ADDRESS,
  FLICKER_PROGRAM_ADDRESS,
  HAWKEYE_PROGRAM_ADDRESS,
  SPL_TOKEN_PROGRAM_ADDRESS,
  SPL_ATA_PROGRAM_ADDRESS,
  SYSTEM_PROGRAM_ADDRESS,
  COMPUTE_BUDGET,
  MEMO,
]);

const MAX_INSTRUCTIONS = 16;

const PHOENIX_FAMILY = new Set<string>([
  PHOENIX_PROGRAM_ADDRESS,
  flight.FLIGHT_PROGRAM_ADDRESS,
  EMBER_PROGRAM_ADDRESS,
  FLAME_PROGRAM_ADDRESS,
  FLICKER_PROGRAM_ADDRESS,
  HAWKEYE_PROGRAM_ADDRESS,
]);

/** System instructions Gapguard builds: CreateAccountWithSeed (3), AdvanceNonceAccount (4), InitializeNonceAccount (6). */
const NONCE_SYSTEM_IXS = new Set([3, 4, 6]);

function systemDiscriminator(data: Uint8Array): number {
  return data.length >= 4 ? new DataView(data.buffer, data.byteOffset, 4).getUint32(0, true) : -1;
}

/** Program ids invoked by a transaction. Invoked programs are always static keys, never lookup-table keys. */
export function invokedPrograms(tx: VersionedTransaction): string[] {
  const keys = tx.message.staticAccountKeys;
  return tx.message.compiledInstructions.map((ix) => keys[ix.programIdIndex]?.toBase58() ?? "");
}

/** Only relays transactions that touch Phoenix and its supporting programs, so the RPC key is not a free relay. */
export function assertRelayable(tx: VersionedTransaction): void {
  const programs = invokedPrograms(tx);
  if (programs.length === 0 || programs.length > MAX_INSTRUCTIONS) {
    throw new HttpError(400, "Transaction shape is not one Gapguard builds.", "tx_not_allowed");
  }
  const unknown = programs.find((p) => !ALLOWED_PROGRAMS.has(p));
  if (unknown) {
    throw new HttpError(400, `Gapguard only relays Phoenix transactions (saw program ${unknown}).`, "tx_not_allowed");
  }
  const badSystem = tx.message.compiledInstructions.some(
    (ix, i) => programs[i] === SYSTEM_PROGRAM_ADDRESS && !NONCE_SYSTEM_IXS.has(systemDiscriminator(ix.data)),
  );
  if (badSystem) {
    throw new HttpError(400, "Gapguard only relays System instructions that manage the Autopilot nonce.", "tx_not_allowed");
  }
  const touchesPhoenix = programs.some((p) => PHOENIX_FAMILY.has(p));
  const nonceOnly = programs.every((p) => p === SYSTEM_PROGRAM_ADDRESS || p === COMPUTE_BUDGET);
  if (!touchesPhoenix && !nonceOnly) {
    throw new HttpError(400, "Gapguard only relays Phoenix orders, margin moves and Autopilot nonce setup.", "tx_not_allowed");
  }
}

let limiter: RedisStore | null | undefined;

function limiterStore(): RedisStore | null {
  if (limiter === undefined) {
    const cfg = redisConfigFromEnv();
    limiter = cfg ? new RedisStore(cfg) : null;
  }
  return limiter;
}

/**
 * Client address as set by the hosting proxy. Vercel's own headers come first; for a plain
 * x-forwarded-for the right-most entry is the one the nearest trusted proxy appended, since
 * the left-most entries are whatever the client sent.
 */
export function clientIp(req: Request): string {
  const platform = req.headers.get("x-vercel-forwarded-for") ?? req.headers.get("x-real-ip");
  if (platform?.trim()) return platform.split(",")[0].trim();
  const hops = (req.headers.get("x-forwarded-for") ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  return hops.at(-1) ?? "unknown";
}

/**
 * Fixed-window per-IP limit backed by Redis. Fails open when Redis is missing or errors,
 * so an outage never blocks real users.
 */
export async function rateLimit(req: Request, bucket: string, limit: number, windowSec = 60): Promise<void> {
  const store = limiterStore();
  if (!store) return;
  const window = Math.floor(Date.now() / (windowSec * 1000));
  const key = `gg:rl:${bucket}:${clientIp(req)}:${window}`;
  let count: number;
  try {
    const [n] = (await store.pipeline([
      ["INCR", key],
      ["EXPIRE", key, windowSec],
    ])) as [number, number];
    count = Number(n);
  } catch {
    return;
  }
  if (count > limit) {
    throw new HttpError(429, "Too many requests from this address. Wait a minute and try again.", "too_many_requests");
  }
}
