import { getSignatureStatus } from "@/lib/tx/rpc";
import { HttpError, SOLANA_RPC_URL, errorJson } from "@/lib/web/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const BASE58_SIG = /^[1-9A-HJ-NP-Za-km-z]{64,96}$/;

export async function GET(req: Request) {
  try {
    const sig = new URL(req.url).searchParams.get("sig")?.trim() ?? "";
    if (!BASE58_SIG.test(sig)) {
      throw new HttpError(400, "Pass ?sig=<base58 signature>.", "invalid_signature");
    }
    const status = await getSignatureStatus(SOLANA_RPC_URL, sig);
    return Response.json(status);
  } catch (e) {
    return errorJson(e);
  }
}
