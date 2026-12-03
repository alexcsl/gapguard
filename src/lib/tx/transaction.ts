import { ComputeBudgetProgram, PublicKey, TransactionInstruction, TransactionMessage, VersionedTransaction } from "@solana/web3.js";

export interface KitAccountMeta {
  address: string;
  role: number;
}

export interface KitInstruction {
  programAddress: string;
  accounts?: readonly KitAccountMeta[];
  data?: Uint8Array | ArrayLike<number>;
}

const WRITABLE_BIT = 0b01;
const SIGNER_BIT = 0b10;

export function toWeb3Instruction(ix: KitInstruction): TransactionInstruction {
  return new TransactionInstruction({
    programId: new PublicKey(ix.programAddress),
    keys: (ix.accounts ?? []).map((a) => ({
      pubkey: new PublicKey(a.address),
      isSigner: (a.role & SIGNER_BIT) !== 0,
      isWritable: (a.role & WRITABLE_BIT) !== 0,
    })),
    data: Buffer.from(ix.data ?? []),
  });
}

export interface CompileOptions {
  feePayer: string;
  recentBlockhash: string;
  computeUnitLimit?: number;
}

export function compileUnsignedTx(ixs: readonly KitInstruction[], opts: CompileOptions): string {
  const instructions = ixs.map(toWeb3Instruction);
  if (opts.computeUnitLimit) {
    instructions.unshift(ComputeBudgetProgram.setComputeUnitLimit({ units: opts.computeUnitLimit }));
  }
  const message = new TransactionMessage({
    payerKey: new PublicKey(opts.feePayer),
    recentBlockhash: opts.recentBlockhash,
    instructions,
  }).compileToV0Message();
  return Buffer.from(new VersionedTransaction(message).serialize()).toString("base64");
}
