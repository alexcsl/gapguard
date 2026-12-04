import { buildCancel, confirmCancel } from "@/lib/web/autopilot";
import { redisStore } from "@/lib/web/bot";
import { HttpError, errorJson, parseWallet } from "@/lib/web/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** step "build" returns the nonce-advance transaction to sign and send; step "confirm" records the cancel once it lands. */
export async function POST(req: Request) {
  try {
    const b = (await req.json().catch(() => null)) as { wallet?: string; symbol?: string; sub?: number; step?: string } | null;
    if (!b || typeof b.symbol !== "string" || !Number.isInteger(b.sub) || (b.step !== "build" && b.step !== "confirm")) {
      throw new HttpError(400, 'Send { wallet, symbol, sub, step: "build" | "confirm" }.', "invalid_body");
    }
    const wallet = parseWallet(b.wallet);
    const symbol = b.symbol.toUpperCase();
    if (b.step === "build") return Response.json({ tx: await buildCancel(wallet, symbol, b.sub!) });
    return Response.json({ order: await confirmCancel(redisStore(), wallet, symbol, b.sub!) });
  } catch (e) {
    return errorJson(e);
  }
}
