import { existsSync, readFileSync } from "node:fs";
import { ComputeBudgetProgram, PublicKey, SystemProgram, TransactionMessage, VersionedTransaction } from "@solana/web3.js";
import { createPhoenixData } from "../src/lib/phoenix";
import { createTxBuilder } from "../src/lib/tx";
import { toWeb3Instruction } from "../src/lib/tx/transaction";
import type { FixPlan } from "../src/lib/types";

/**
 * Checks that a Phoenix reduce-only order still simulates when wrapped in a durable-nonce transaction,
 * which is what Autopilot needs: a cut signed now and sent hours later. Uses an existing mainnet nonce
 * account and a discovered trader's real position; nothing is signed or sent.
 */
if (existsSync(".env.local")) process.loadEnvFile(".env.local");
const RPC = process.env.SOLANA_RPC_URL ?? "";

async function rpc<T>(method: string, params: unknown[]): Promise<T> {
  const res = await fetch(RPC, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  });
  const body = (await res.json()) as { result?: T; error?: { message: string } };
  if (body.error) throw new Error(`${method}: ${body.error.message}`);
  return body.result as T;
}

async function findNonceAccount(): Promise<{ address: string; authority: string; nonce: string }> {
  const r = await rpc<{ accounts: { pubkey: string; account: { data: [string, string] } }[] }>("getProgramAccountsV2", [
    SystemProgram.programId.toBase58(),
    { encoding: "base64", filters: [{ dataSize: 80 }], limit: 5 },
  ]);
  for (const a of r.accounts) {
    const data = Buffer.from(a.account.data[0], "base64");
    if (data.readUInt32LE(4) !== 1) continue;
    return {
      address: a.pubkey,
      authority: new PublicKey(data.subarray(8, 40)).toBase58(),
      nonce: new PublicKey(data.subarray(40, 72)).toBase58(),
    };
  }
  throw new Error("no initialized nonce account found");
}

async function main() {
  if (!RPC.startsWith("https://")) throw new Error("Set SOLANA_RPC_URL.");
  const nonce = await findNonceAccount();
  console.log(`nonce account ${nonce.address.slice(0, 6)}..., authority ${nonce.authority.slice(0, 6)}...`);

  const data = createPhoenixData();
  const { traders } = JSON.parse(readFileSync("data/traders.json", "utf8")) as { traders: { wallet: string; positions: number }[] };
  let position;
  for (const t of traders.filter((t) => t.positions > 0 && t.positions <= 20)) {
    const ps = await data.loadPositions(t.wallet);
    position = ps.find((p) => p.assetClass === "equities" && p.liquidationPrice !== null);
    if (position) break;
  }
  if (!position) throw new Error("no trader position to test with");
  console.log(`position ${position.symbol} ${position.size > 0 ? "long" : "short"} ${position.leverage.toFixed(1)}x`);

  const builderAuthority = process.env.FLIGHT_BUILDER_AUTHORITY?.trim();
  const builder = createTxBuilder({
    rpcUrl: RPC,
    flight: builderAuthority ? { builderAuthority, builderPdaIndex: 0, builderSubaccountIndex: 0 } : undefined,
  });
  const plan: FixPlan = { kind: "reduce", description: "Cut 50%", sizeDelta: -position.size / 2, collateralDelta: 0, newDistanceToLiq: null, newHitRate: null };

  const control = await builder.buildFix(position, plan);
  console.log(`normal transaction: ${control.simulation.ok ? "ok" : control.simulation.error}`);

  const ixs = (await builder.buildFixInstructions(position, plan)).map(toWeb3Instruction);
  const message = new TransactionMessage({
    payerKey: new PublicKey(position.wallet),
    recentBlockhash: nonce.nonce,
    instructions: [
      SystemProgram.nonceAdvance({ noncePubkey: new PublicKey(nonce.address), authorizedPubkey: new PublicKey(nonce.authority) }),
      ComputeBudgetProgram.setComputeUnitLimit({ units: 1_400_000 }),
      ...ixs,
    ],
  }).compileToV0Message();
  const base64 = Buffer.from(new VersionedTransaction(message).serialize()).toString("base64");
  const sim = await rpc<{ value: { err: unknown; logs: string[] | null; unitsConsumed?: number } }>("simulateTransaction", [
    base64,
    { encoding: "base64", sigVerify: false, replaceRecentBlockhash: false, commitment: "confirmed" },
  ]);
  const ok = sim.value.err === null;
  console.log(`durable-nonce transaction: ${ok ? "ok" : JSON.stringify(sim.value.err)}, ${sim.value.unitsConsumed ?? "?"} CU, ${base64.length} base64 chars`);
  if (!ok) console.log((sim.value.logs ?? []).slice(-8).join("\n"));
  builder.dispose();
}

main().catch((e) => {
  console.error((e as Error).message);
  process.exit(1);
});
