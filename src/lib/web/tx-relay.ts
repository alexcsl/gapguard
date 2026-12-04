import type { Connection } from "@solana/web3.js";
import { VersionedTransaction } from "@solana/web3.js";
import type { WalletContextState } from "@solana/wallet-adapter-react";
import type { SignatureStatus } from "@/lib/tx/rpc";

export function decodeTx(base64: string): VersionedTransaction {
  return VersionedTransaction.deserialize(Uint8Array.from(atob(base64), (c) => c.charCodeAt(0)));
}

export function encodeTx(tx: VersionedTransaction): string {
  return btoa(String.fromCharCode(...tx.serialize()));
}

/**
 * Signs in the connected wallet and relays broadcast through Gapguard's Helius-backed RPC route
 * so browsers do not fail on public Solana RPC 403/429 limits. Falls back to sendTransaction when
 * a wallet adapter does not implement signTransaction.
 */
export async function signAndRelay(
  unsignedBase64: string,
  wallet: Pick<WalletContextState, "signTransaction" | "sendTransaction">,
  connection: Connection,
): Promise<string> {
  const tx = decodeTx(unsignedBase64);
  if (wallet.signTransaction) {
    const signed = await wallet.signTransaction(tx);
    const res = await fetch("/api/tx/send", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ signedTx: encodeTx(signed) }),
    });
    const json = (await res.json().catch(() => ({}))) as { signature?: string; error?: string };
    if (!res.ok || !json.signature) throw new Error(json.error ?? `Transaction send failed (HTTP ${res.status}).`);
    return json.signature;
  }
  return wallet.sendTransaction(tx, connection);
}

/** Polls Gapguard's server-side RPC route until confirmed or timeout. */
export async function waitForConfirmation(signature: string, timeoutMs = 45_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const res = await fetch(`/api/tx/confirm?sig=${encodeURIComponent(signature)}`);
    if (res.ok) {
      const status = (await res.json()) as SignatureStatus;
      if (status.err) throw new Error(`Transaction failed on-chain: ${status.err}`);
      if (status.confirmed) return;
    }
    await new Promise((r) => setTimeout(r, 1500));
  }
  throw new Error("Transaction sent, but confirmation timed out. Check Solscan before retrying.");
}
