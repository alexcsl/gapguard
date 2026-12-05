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

  it("rejects programs Gapguard never builds for", () => {
    const foreign = new TransactionInstruction({ programId: new PublicKey("JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4"), keys: [], data: Buffer.alloc(0) });
    expect(() => assertRelayable(tx(foreign))).toThrow(/only relays Phoenix/);
  });
});

describe("clientIp", () => {
  it("takes the first forwarded address", () => {
    expect(clientIp(new Request("https://x", { headers: { "x-forwarded-for": "1.2.3.4, 10.0.0.1" } }))).toBe("1.2.3.4");
    expect(clientIp(new Request("https://x"))).toBe("unknown");
  });
});
