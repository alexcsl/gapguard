import { describe, expect, it, vi } from "vitest";
import { Keypair, SystemProgram, TransactionMessage, VersionedTransaction, PublicKey, TransactionInstruction } from "@solana/web3.js";

vi.mock("./server", () => ({
  HttpError: class HttpError extends Error {
    constructor(readonly status: number, message: string, readonly code: string) {
      super(message);
    }
  },
}));
vi.mock("../store/redis", () => ({ redisConfigFromEnv: () => null, RedisStore: class {} }));

const { assertRelayable, clientIp } = await import("./guard");

function tx(...ixs: TransactionInstruction[]): VersionedTransaction {
  const payer = Keypair.generate().publicKey;
  const msg = new TransactionMessage({ payerKey: payer, recentBlockhash: "11111111111111111111111111111111", instructions: ixs }).compileToV0Message();
  return new VersionedTransaction(msg);
}

describe("assertRelayable", () => {
  const owner = Keypair.generate().publicKey;

  it("allows system nonce instructions", () => {
    const ix = SystemProgram.nonceAdvance({ noncePubkey: Keypair.generate().publicKey, authorizedPubkey: owner });
    expect(() => assertRelayable(tx(ix))).not.toThrow();
  });

  it("allows Autopilot nonce account setup", () => {
    const ixs = SystemProgram.createNonceAccount({
      fromPubkey: owner,
      noncePubkey: Keypair.generate().publicKey,
      basePubkey: owner,
      seed: "gg",
      authorizedPubkey: owner,
      lamports: 1_500_000,
    }).instructions;
    expect(() => assertRelayable(tx(...ixs))).not.toThrow();
  });

  it("rejects a plain SOL transfer", () => {
    const ix = SystemProgram.transfer({ fromPubkey: owner, toPubkey: Keypair.generate().publicKey, lamports: 1 });
    expect(() => assertRelayable(tx(ix))).toThrow(/nonce/);
  });

  it("rejects token instructions without a Phoenix instruction", () => {
    const ix = new TransactionInstruction({ programId: new PublicKey("TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"), keys: [], data: Buffer.from([3]) });
    expect(() => assertRelayable(tx(ix))).toThrow(/only relays Phoenix orders/);
  });

  it("rejects programs Gapguard never builds for", () => {
    const foreign = new TransactionInstruction({ programId: new PublicKey("JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4"), keys: [], data: Buffer.alloc(0) });
    expect(() => assertRelayable(tx(foreign))).toThrow(/only relays Phoenix/);
  });
});

describe("clientIp", () => {
  it("prefers the platform header and never trusts the client-written left of x-forwarded-for", () => {
    expect(clientIp(new Request("https://x", { headers: { "x-real-ip": "5.6.7.8", "x-forwarded-for": "1.2.3.4" } }))).toBe("5.6.7.8");
    expect(clientIp(new Request("https://x", { headers: { "x-forwarded-for": "1.2.3.4, 9.9.9.9" } }))).toBe("9.9.9.9");
    expect(clientIp(new Request("https://x"))).toBe("unknown");
  });
});
