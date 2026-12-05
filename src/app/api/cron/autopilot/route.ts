import { autopilotTick } from "@/lib/web/autopilot";
import { log, redisStore, safeEqual } from "@/lib/web/bot";
import { errorJson } from "@/lib/web/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

export async function GET(req: Request) {
  if (!process.env.CRON_SECRET || !safeEqual(req.headers.get("authorization") ?? "", `Bearer ${process.env.CRON_SECRET}`)) {
    return new Response("Unauthorized", { status: 401 });
  }
  try {
    const result = await autopilotTick(redisStore());
    if (result.checked > 0) log(`autopilot tick: ${JSON.stringify(result)}`);
    return Response.json(result);
  } catch (e) {
    return errorJson(e);
  }
}
