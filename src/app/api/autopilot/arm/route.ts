import { arm } from "@/lib/web/autopilot";
import { redisStore } from "@/lib/web/bot";
import { HttpError, errorJson } from "@/lib/web/server";
import { countUsage } from "@/lib/web/usage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const body = (await req.json().catch(() => null)) as { armId?: unknown; signedTx?: unknown } | null;
    if (typeof body?.armId !== "string" || typeof body.signedTx !== "string") {
      throw new HttpError(400, "Send { armId, signedTx }.", "invalid_body");
    }
    const order = await arm(redisStore(), body.armId, body.signedTx);
    countUsage("autopilot_armed");
    return Response.json({ order });
  } catch (e) {
    return errorJson(e);
  }
}
