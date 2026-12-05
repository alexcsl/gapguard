import { VersionedTransaction } from "@solana/web3.js";
import { sendSigned } from "@/lib/tx/nonce";
import { assertRelayable, rateLimit } from "@/lib/web/guard";
import { HttpError, SOLANA_RPC_URL, errorJson } from "@/lib/web/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_TX_BASE64_LENGTH = 2048;

export async function POST(req: Request) {
  try {
    await rateLimit(req, "tx_send", 10);
    const body =(await req.json().catch(() => null)) as { signedTx?: unknown } | null;
    const signedTx = typeof body?.signedTx === "string" ? body.signedTx.trim() : "";
    if (!signedTx || signedTx.length > MAX_TX_BASE64_LENGTH) {
      throw new HttpError(400, "Send { signedTx } as a base64 signed transaction.", "invalid_body");
    }
    let tx: VersionedTransaction;
    try {
      tx = VersionedTransaction.deserialize(Buffer.from(signedTx, "base64"));
    } catch {
      throw new HttpError(400, "Could not decode the signed transaction.", "invalid_tx");
    }
    const hasSignature = tx.signatures.some((sig) => sig.some((byte) => byte !== 0));
    if (!hasSignature) {
      throw new HttpError(400, "Transaction has no signature.", "unsigned_tx");
    }
    assertRelayable(tx);
    const signature = await sendSigned(SOLANA_RPC_URL, signedTx);
    return Response.json({ signature });
  } catch (e) {
    return errorJson(e);
  }
}
