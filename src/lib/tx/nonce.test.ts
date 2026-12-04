import { sign, generateKeyPairSync } from "node:crypto";
import { ComputeBudgetProgram, PublicKey, SystemProgram, VersionedTransaction } from "@solana/web3.js";
import { describe, expect, it } from "vitest";
import { cancelNonceTx, durableTx, nonceAddress, nonceSeed, verifySigned } from "./nonce";

const BLOCKHASH = "11111111111111111111111111111111";

function keypair() {
  const { publicKey, privateKey } = generateKeyPairSync("ed25519");
  const raw = Buffer.from(publicKey.export({ format: "jwk" }).x!, "base64url");
  return { wallet: new PublicKey(raw).toBase58(), privateKey };
}

function signWith(unsigned: string, privateKey: ReturnType<typeof keypair>["privateKey"]): string {
  const tx = VersionedTransaction.deserialize(Buffer.from(unsigned, "base64"));
  tx.signatures[0] = new Uint8Array(sign(null, Buffer.from(tx.message.serialize()), privateKey));
  return Buffer.from(tx.serialize()).toString("base64");
}

describe("durable nonce helpers", () => {
  it("derives one nonce account per position within the 32 byte seed limit", async () => {
    expect(nonceSeed("AVGO", 0)).toBe("gg-ap-AVGO-0");
    expect(nonceSeed("A_VERY_LONG_SYMBOL_NAME_HERE", 12).length).toBeLessThanOrEqual(32);
    const { wallet } = keypair();
    const a = await nonceAddress(wallet, "AVGO", 0);
    expect((await nonceAddress(wallet, "AVGO", 0)).equals(a)).toBe(true);
    expect((await nonceAddress(wallet, "NVDA", 0)).equals(a)).toBe(false);
  });

  it("accepts only the exact message Gapguard built, signed by the wallet", async () => {
    const owner = keypair();
    const other = keypair();
    const unsigned = await cancelNonceTx(owner.wallet, "AVGO", 0, BLOCKHASH);
    expect(verifySigned(unsigned, signWith(unsigned, owner.privateKey), owner.wallet)).toBe(true);
    expect(verifySigned(unsigned, signWith(unsigned, other.privateKey), owner.wallet)).toBe(false);
    const different = await cancelNonceTx(owner.wallet, "NVDA", 0, BLOCKHASH);
    expect(verifySigned(unsigned, signWith(different, owner.privateKey), owner.wallet)).toBe(false);
    expect(verifySigned(unsigned, "not a transaction", owner.wallet)).toBe(false);
  });

  it("places nonceAdvance first and attaches compute unit limit and priority fee", async () => {
    const owner = keypair();
    const address = await nonceAddress(owner.wallet, "AVGO", 0);
    const encoded = durableTx(owner.wallet, { address, value: BLOCKHASH }, [], 1_400_000);
    const tx = VersionedTransaction.deserialize(Buffer.from(encoded, "base64"));
    const keys = tx.message.staticAccountKeys;
    const programs = tx.message.compiledInstructions.map((ix) => keys[ix.programIdIndex].toBase58());
    expect(programs).toEqual([
      SystemProgram.programId.toBase58(),
      ComputeBudgetProgram.programId.toBase58(),
      ComputeBudgetProgram.programId.toBase58(),
    ]);
  });
});
