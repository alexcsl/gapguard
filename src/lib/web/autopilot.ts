import { randomUUID } from "node:crypto";
import type { RedisStore } from "@/lib/store/redis";
import { getLatestBlockhash, getSignatureStatus } from "@/lib/tx/rpc";
import {
  cancelNonceTx,
  createNonceTx,
  durableTx,
  nonceAddress,
  nonceRent,
  readNonce,
  sendSigned,
  simulateDurable,
  verifySigned,
} from "@/lib/tx/nonce";
import { toWeb3Instruction } from "@/lib/tx/transaction";
import type { FixPlan, Position } from "@/lib/types";
import { AUTOPILOT_LEAD_MINUTES, type AutopilotOrder, type AutopilotRequest, type PrepareResponse } from "./autopilot-types";
import { explainSimulation } from "./explain";
import { appUrl, log, telegramApi } from "./bot";
import { HttpError, SOLANA_RPC_URL, loadWalletPositions, scanOne, txBuilder } from "./server";

const SET = "autopilot";
const LEAD_MS = AUTOPILOT_LEAD_MINUTES * 60_000;
const MIN_ARM_AHEAD_MS = LEAD_MS + 10 * 60_000;
const PENDING_TTL_SECONDS = 900;
const COMPUTE_UNIT_LIMIT = 1_400_000;
const CUTS = new Set([25, 50, 75, 100]);

interface ArmedRecord extends AutopilotOrder {
  wallet: string;
  nonceAddress: string;
  nonce: string;
  signedTx: string | null;
  attempts?: number;
  /** Signed position size when the cut was signed; the cut is in fixed lots, so it only fits that size. */
  sizeAtArm?: number;
}

interface Pending {
  wallet: string;
  unsigned: string;
  nonceAddress: string;
  nonce: string;
  order: AutopilotOrder;
  sizeAtArm: number;
}

const recordKey = (wallet: string, symbol: string, sub: number) => `${wallet}|${symbol}|${sub}`;
const doc = (key: string) => `autopilot:${key}`;

function publicOrder(r: ArmedRecord): AutopilotOrder {
  return {
    symbol: r.symbol,
    sub: r.sub,
    side: r.side,
    cutPct: r.cutPct,
    catalyst: r.catalyst,
    fireFrom: r.fireFrom,
    armedAt: r.armedAt,
    status: r.status,
    note: r.note,
    signature: r.signature,
    updatedAt: r.updatedAt,
  };
}

export function parseRequest(body: unknown, parseWallet: (w: string) => string): AutopilotRequest {
  const b = body as Partial<AutopilotRequest> | null;
  if (!b || typeof b.symbol !== "string" || !Number.isInteger(b.sub) || !CUTS.has(Number(b.cutPct))) {
    throw new HttpError(400, "Send { wallet, symbol, sub, cutPct } with cutPct 25, 50, 75 or 100.", "invalid_body");
  }
  return { wallet: parseWallet(String(b.wallet ?? "")), symbol: b.symbol.toUpperCase(), sub: b.sub!, cutPct: Number(b.cutPct) };
}

async function findPosition(req: Pick<AutopilotRequest, "wallet" | "symbol" | "sub">): Promise<Position | null> {
  return (await loadWalletPositions(req.wallet)).find((p) => p.symbol === req.symbol && p.subaccountIndex === req.sub) ?? null;
}

function cutPlan(p: Position, cutPct: number): FixPlan {
  return {
    kind: "reduce",
    description: cutPct >= 100 ? "Close position" : `Cut size ${cutPct}%`,
    sizeDelta: -p.size * (cutPct / 100),
    collateralDelta: 0,
    newDistanceToLiq: null,
    newHitRate: null,
  };
}

/** Builds either the one-time nonce account setup or the durable cut for the wallet to sign. */
export async function prepare(store: RedisStore, req: AutopilotRequest, now = new Date()): Promise<PrepareResponse> {
  const position = await findPosition(req);
  if (!position) throw new HttpError(404, `This wallet has no open ${req.symbol} position in that subaccount.`, "no_position");
  const scan = await scanOne(position, 14);
  if (scan.error) throw new HttpError(502, scan.error, "scan_failed");
  const target = scan.assessments
    .filter((a) => a.level !== "safe" && Date.parse(a.catalyst.startsAt) - now.getTime() >= MIN_ARM_AHEAD_MS)
    .sort((a, b) => Date.parse(a.catalyst.startsAt) - Date.parse(b.catalyst.startsAt))[0];
  if (!target) {
    throw new HttpError(409, "No catalyst in the next 14 days puts this position at risk, or the next one is less than 70 minutes away.", "nothing_to_guard");
  }

  const address = await nonceAddress(req.wallet, req.symbol, req.sub);
  const state = await readNonce(SOLANA_RPC_URL, address);
  if (!state) {
    const [lamports, blockhash] = await Promise.all([nonceRent(SOLANA_RPC_URL), getLatestBlockhash(SOLANA_RPC_URL)]);
    return { step: "create", tx: await createNonceTx(req.wallet, req.symbol, req.sub, lamports, blockhash), rentSol: lamports / 1e9 };
  }
  if (state.authority !== req.wallet) throw new HttpError(409, "The Autopilot nonce account has a different authority.", "nonce_authority");

  const ixs = (await txBuilder().buildFixInstructions(position, cutPlan(position, req.cutPct))).map(toWeb3Instruction);
  const unsigned = durableTx(req.wallet, { address, value: state.nonce }, ixs, COMPUTE_UNIT_LIMIT);
  const sim = await simulateDurable(SOLANA_RPC_URL, unsigned);
  if (!sim.ok) {
    const ex = explainSimulation({ ...sim, unitsConsumed: sim.unitsConsumed });
    throw new HttpError(422, `The cut does not simulate: ${ex.headline}. ${ex.detail}`, "simulation_failed");
  }
  const at = now.toISOString();
  const order: AutopilotOrder = {
    symbol: req.symbol,
    sub: req.sub,
    side: position.size > 0 ? "long" : "short",
    cutPct: req.cutPct,
    catalyst: { label: target.catalyst.label, kind: target.catalyst.kind, startsAt: target.catalyst.startsAt },
    fireFrom: new Date(Date.parse(target.catalyst.startsAt) - LEAD_MS).toISOString(),
    armedAt: at,
    status: "armed",
    note: null,
    signature: null,
    updatedAt: at,
  };
  const armId = randomUUID();
  const pending: Pending = { wallet: req.wallet, unsigned, nonceAddress: address.toBase58(), nonce: state.nonce, order, sizeAtArm: position.size };
  await store.cmd("SET", `gg:json:${doc(`pending:${armId}`)}`, JSON.stringify(pending), "EX", PENDING_TTL_SECONDS);
  return { step: "sign", armId, tx: unsigned, order, unitsConsumed: sim.unitsConsumed };
}

/** Stores a signed cut after checking it is exactly the transaction that was built and shown. */
export async function arm(store: RedisStore, armId: string, signedTx: string): Promise<AutopilotOrder> {
  if (!/^[0-9a-f-]{36}$/.test(armId)) throw new HttpError(400, "Invalid armId.", "invalid_body");
  const pending = await store.getJson<Pending>(doc(`pending:${armId}`));
  if (!pending) throw new HttpError(410, "This Autopilot request expired. Start again.", "expired");
  if (!verifySigned(pending.unsigned, signedTx, pending.wallet)) {
    throw new HttpError(400, "The signed transaction does not match the one Gapguard built.", "signature_mismatch");
  }
  const key = recordKey(pending.wallet, pending.order.symbol, pending.order.sub);
  const record: ArmedRecord = { ...pending.order, wallet: pending.wallet, nonceAddress: pending.nonceAddress, nonce: pending.nonce, signedTx, sizeAtArm: pending.sizeAtArm };
  await store.pipeline([
    ["SET", `gg:json:${doc(key)}`, JSON.stringify(record)],
    ["DEL", `gg:json:${doc(`pending:${armId}`)}`],
  ]);
  await store.addToSet(SET, key);
  return publicOrder(record);
}

async function loadAll(store: RedisStore): Promise<ArmedRecord[]> {
  const keys = await store.setMembers(SET);
  if (keys.length === 0) return [];
  return (await store.getJsonMany<ArmedRecord>(keys.map(doc))).filter((r): r is ArmedRecord => r !== null);
}

async function save(store: RedisStore, r: ArmedRecord): Promise<void> {
  await store.setJson(doc(recordKey(r.wallet, r.symbol, r.sub)), r);
}

export async function ordersFor(store: RedisStore, wallet: string): Promise<AutopilotOrder[]> {
  const keys = (await store.setMembers(SET)).filter((k) => k.startsWith(`${wallet}|`));
  if (keys.length === 0) return [];
  return (await store.getJsonMany<ArmedRecord>(keys.map(doc))).filter((r): r is ArmedRecord => r !== null).map(publicOrder);
}

export async function buildCancel(wallet: string, symbol: string, sub: number): Promise<string> {
  return cancelNonceTx(wallet, symbol, sub, await getLatestBlockhash(SOLANA_RPC_URL));
}

/** Marks an order cancelled once its nonce has moved, which only the wallet can do. */
export async function confirmCancel(store: RedisStore, wallet: string, symbol: string, sub: number, now = new Date()): Promise<AutopilotOrder | null> {
  const r = await store.getJson<ArmedRecord>(doc(recordKey(wallet, symbol, sub)));
  if (!r || r.status === "sent" || r.status === "cancelled") return r ? publicOrder(r) : null;
  const state = await readNonce(SOLANA_RPC_URL, await nonceAddress(wallet, symbol, sub));
  if (state && state.nonce === r.nonce) throw new HttpError(409, "The nonce has not moved yet. Wait for the cancel transaction to confirm.", "not_cancelled");
  const note = r.status === "armed" ? "Cancelled from the wallet." : "The unsent signed cut was invalidated on-chain.";
  const next: ArmedRecord = { ...r, status: "cancelled", note, signedTx: null, updatedAt: now.toISOString() };
  await save(store, next);
  return publicOrder(next);
}

async function notify(store: RedisStore, wallet: string, text: string): Promise<void> {
  try {
    const chats = (await store.subscriptions()).filter((s) => s.wallet === wallet).map((s) => s.telegramChatId);
    const api = telegramApi();
    for (const chat of new Set(chats)) await api.sendMessage(chat, text, { link_preview_options: { is_disabled: true } });
  } catch (e) {
    log(`autopilot notify failed: ${(e as Error).message}`);
  }
}

const SIZE_TOLERANCE = 0.05;
const CONFIRM_TIMEOUT_MS = 40_000;
const CONFIRM_POLL_MS = 2_000;

type Landing = { state: "confirmed" } | { state: "failed"; err: string } | { state: "unconfirmed" };

async function waitForLanding(signature: string): Promise<Landing> {
  const deadline = Date.now() + CONFIRM_TIMEOUT_MS;
  while (Date.now() < deadline) {
    try {
      const s = await getSignatureStatus(SOLANA_RPC_URL, signature);
      if (s.err) return { state: "failed", err: s.err };
      if (s.confirmed) return { state: "confirmed" };
    } catch {}
    await new Promise((r) => setTimeout(r, CONFIRM_POLL_MS));
  }
  return { state: "unconfirmed" };
}

/** Why the live position no longer matches the one the cut was signed for, or null when it still does. */
export function sizeChange(atArm: number | undefined, now: number): string | null {
  if (atArm === undefined || atArm === 0) return null;
  if (Math.sign(now) !== Math.sign(atArm)) return "The position flipped side";
  if (Math.abs(Math.abs(now) - Math.abs(atArm)) > SIZE_TOLERANCE * Math.abs(atArm)) {
    return Math.abs(now) > Math.abs(atArm) ? "The position grew" : "The position shrank";
  }
  return null;
}

/** Sends armed cuts whose catalyst is within the lead window and still threatens the position. */
export async function autopilotTick(store: RedisStore, now = new Date()): Promise<{ checked: number; sent: number; stoodDown: number }> {
  let checked = 0;
  let sent = 0;
  let stoodDown = 0;
  const t = now.getTime();
  for (const r of await loadAll(store)) {
    if (r.status !== "armed" || t < Date.parse(r.fireFrom)) continue;
    checked++;
    const at = now.toISOString();
    const finish = async (status: ArmedRecord["status"], note: string, signature: string | null = null) => {
      await save(store, { ...r, status, note, signature, signedTx: null, updatedAt: at });
    };
    if (t >= Date.parse(r.catalyst.startsAt)) {
      await finish("expired", "The event started before Autopilot could check the position.");
      continue;
    }
    try {
      const state = await readNonce(SOLANA_RPC_URL, await nonceAddress(r.wallet, r.symbol, r.sub));
      if (!state || state.nonce !== r.nonce) {
        await finish("cancelled", "The nonce moved, so the signed cut is no longer valid.");
        continue;
      }
      const position = await findPosition(r);
      if (!position) {
        stoodDown++;
        await finish("stood_down", "The position was already closed.");
        continue;
      }
      const changed = sizeChange(r.sizeAtArm, position.size);
      if (changed) {
        stoodDown++;
        await finish("stood_down", `${changed} since you signed, so the pre-signed cut no longer fits. Re-arm Autopilot.`);
        continue;
      }
      const scan = await scanOne(position, 14);
      const a = scan.assessments.find((x) => x.catalyst.startsAt === r.catalyst.startsAt && x.catalyst.kind === r.catalyst.kind);
      if (!scan.error && (!a || a.level === "safe")) {
        stoodDown++;
        await finish("stood_down", `No longer at risk at ${position.leverage.toFixed(1)}x, so the cut was not sent.`);
        continue;
      }
      const signature = await sendSigned(SOLANA_RPC_URL, r.signedTx!);
      const landing = await waitForLanding(signature);
      const links = `https://solscan.io/tx/${signature}\n${appUrl()}/w/${r.wallet}`;
      if (landing.state === "failed") {
        await finish("failed", `The cut reached the chain but failed: ${landing.err.slice(0, 200)}`, signature);
        await notify(store, r.wallet, `Autopilot's cut of your ${r.symbol} ${r.side} failed on-chain before ${r.catalyst.label}. Check the position now.\n${links}`);
        continue;
      }
      sent++;
      if (landing.state === "confirmed") {
        await finish("sent", `Cut ${r.cutPct}% before ${r.catalyst.label}, confirmed on-chain.`, signature);
        await notify(store, r.wallet, `Autopilot cut your ${r.symbol} ${r.side} by ${r.cutPct}% before ${r.catalyst.label}. Confirmed on-chain.\n${links}`);
      } else {
        await finish("sent", `Cut ${r.cutPct}% sent before ${r.catalyst.label}, not confirmed within 40 seconds.`, signature);
        await notify(
          store,
          r.wallet,
          `Autopilot sent a ${r.cutPct}% cut of your ${r.symbol} ${r.side} before ${r.catalyst.label}, but it was not confirmed within 40 seconds. Check it on Solscan.\n${links}`,
        );
      }
    } catch (e) {
      const attempts = (r.attempts ?? 0) + 1;
      const message = (e as Error).message.slice(0, 300);
      if (attempts < 2 && t < Date.parse(r.catalyst.startsAt) - 15 * 60_000) {
        await save(store, { ...r, attempts, note: `Retrying after: ${message}`, updatedAt: at });
        continue;
      }
      await finish("failed", message);
      await notify(store, r.wallet, `Autopilot could not cut your ${r.symbol} ${r.side} before ${r.catalyst.label}. Check the position now: ${appUrl()}/w/${r.wallet}`);
    }
  }
  return { checked, sent, stoodDown };
}
