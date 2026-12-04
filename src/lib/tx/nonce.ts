import { createPublicKey, verify } from "node:crypto";
import {
  ComputeBudgetProgram,
  NONCE_ACCOUNT_LENGTH,
  PublicKey,
  SystemProgram,
  TransactionMessage,
  VersionedTransaction,
  type TransactionInstruction,
} from "@solana/web3.js";
import { rpcCall } from "./rpc";

type FetchLike = typeof fetch;

/** One nonce account per position, derived from the wallet so it never needs to be stored or signed for. */
export function nonceSeed(symbol: string, subaccountIndex: number): string {
  return `gg-ap-${symbol}-${subaccountIndex}`.slice(0, 32);
}

export function nonceAddress(wallet: string, symbol: string, subaccountIndex: number): Promise<PublicKey> {
  return PublicKey.createWithSeed(new PublicKey(wallet), nonceSeed(symbol, subaccountIndex), SystemProgram.programId);
}

export interface NonceState {
  authority: string;
  nonce: string;
}

/** Reads an initialized nonce account; null when it does not exist yet. */
export async function readNonce(rpcUrl: string, address: PublicKey, fetchImpl: FetchLike = fetch): Promise<NonceState | null> {
  const r = await rpcCall<{ value: { data: [string, string] } | null }>(
    rpcUrl,
    "getAccountInfo",
    [address.toBase58(), { encoding: "base64", commitment: "confirmed" }],
    fetchImpl,
  );
  if (!r.value) return null;
  const data = Buffer.from(r.value.data[0], "base64");
  if (data.length !== NONCE_ACCOUNT_LENGTH || data.readUInt32LE(4) !== 1) return null;
  return { authority: new PublicKey(data.subarray(8, 40)).toBase58(), nonce: new PublicKey(data.subarray(40, 72)).toBase58() };
}

export async function nonceRent(rpcUrl: string, fetchImpl: FetchLike = fetch): Promise<number> {
  return rpcCall<number>(rpcUrl, "getMinimumBalanceForRentExemption", [NONCE_ACCOUNT_LENGTH], fetchImpl);
}

const toBase64 = (tx: VersionedTransaction) => Buffer.from(tx.serialize()).toString("base64");

/** Creates the position's nonce account with the wallet as payer, base and authority. Sent by the wallet right away. */
export async function createNonceTx(wallet: string, symbol: string, sub: number, lamports: number, recentBlockhash: string): Promise<string> {
  const owner = new PublicKey(wallet);
  const noncePubkey = await nonceAddress(wallet, symbol, sub);
  const ixs = SystemProgram.createNonceAccount({
    fromPubkey: owner,
    noncePubkey,
    basePubkey: owner,
    seed: nonceSeed(symbol, sub),
    authorizedPubkey: owner,
    lamports,
  }).instructions;
  const message = new TransactionMessage({ payerKey: owner, recentBlockhash, instructions: ixs }).compileToV0Message();
  return toBase64(new VersionedTransaction(message));
}

/** Advances the nonce, which invalidates any transaction signed against its current value. */
export async function cancelNonceTx(wallet: string, symbol: string, sub: number, recentBlockhash: string): Promise<string> {
  const owner = new PublicKey(wallet);
  const ix = SystemProgram.nonceAdvance({ noncePubkey: await nonceAddress(wallet, symbol, sub), authorizedPubkey: owner });
  const message = new TransactionMessage({ payerKey: owner, recentBlockhash, instructions: [ix] }).compileToV0Message();
  return toBase64(new VersionedTransaction(message));
}

export const DEFAULT_PRIORITY_FEE_MICRO_LAMPORTS = 25_000;

/** A transaction that stays valid until the nonce moves: advance first, compute budget, then the order. */
export function durableTx(
  wallet: string,
  nonce: { address: PublicKey; value: string },
  ixs: TransactionInstruction[],
  computeUnitLimit: number,
  priorityFeeMicroLamports = DEFAULT_PRIORITY_FEE_MICRO_LAMPORTS,
): string {
  const owner = new PublicKey(wallet);
  const instructions: TransactionInstruction[] = [
    SystemProgram.nonceAdvance({ noncePubkey: nonce.address, authorizedPubkey: owner }),
    ComputeBudgetProgram.setComputeUnitLimit({ units: computeUnitLimit }),
    ...(priorityFeeMicroLamports > 0 ? [ComputeBudgetProgram.setComputeUnitPrice({ microLamports: priorityFeeMicroLamports })] : []),
    ...ixs,
  ];
  const message = new TransactionMessage({
    payerKey: owner,
    recentBlockhash: nonce.value,
    instructions,
  }).compileToV0Message();
  return toBase64(new VersionedTransaction(message));
}

/**
 * Accepts a wallet-signed transaction only if its message is byte-identical to the one Gapguard built and
 * the fee payer's signature verifies, so a stored order can never be something other than what was shown.
 */
export function verifySigned(unsignedBase64: string, signedBase64: string, wallet: string): boolean {
  let signed: VersionedTransaction;
  try {
    signed = VersionedTransaction.deserialize(Buffer.from(signedBase64, "base64"));
  } catch {
    return false;
  }
  const expected = VersionedTransaction.deserialize(Buffer.from(unsignedBase64, "base64")).message.serialize();
  const actual = signed.message.serialize();
  if (!Buffer.from(expected).equals(Buffer.from(actual))) return false;
  if (signed.message.staticAccountKeys[0]?.toBase58() !== wallet || signed.signatures.length !== 1) return false;
  const key = createPublicKey({
    key: { kty: "OKP", crv: "Ed25519", x: Buffer.from(new PublicKey(wallet).toBytes()).toString("base64url") },
    format: "jwk",
  });
  return verify(null, actual, key, signed.signatures[0]);
}

/** Sends with preflight on, so an order that would fail is rejected without costing a fee. */
export async function sendSigned(rpcUrl: string, signedBase64: string, fetchImpl: FetchLike = fetch): Promise<string> {
  return rpcCall<string>(rpcUrl, "sendTransaction", [signedBase64, { encoding: "base64", preflightCommitment: "confirmed", maxRetries: 5 }], fetchImpl);
}

/** Simulates against the stored nonce instead of a fresh blockhash. */
export async function simulateDurable(rpcUrl: string, base64: string, fetchImpl: FetchLike = fetch) {
  const r = await rpcCall<{ value: { err: unknown; logs: string[] | null; unitsConsumed?: number | null } }>(
    rpcUrl,
    "simulateTransaction",
    [base64, { encoding: "base64", sigVerify: false, replaceRecentBlockhash: false, commitment: "confirmed" }],
    fetchImpl,
  );
  const { err, logs, unitsConsumed } = r.value;
  return { ok: err === null, logs: logs ?? [], error: err === null ? null : JSON.stringify(err), unitsConsumed: unitsConsumed ?? null };
}
