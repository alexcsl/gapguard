import { redisStore, safeEqual } from "@/lib/web/bot";
import { resolveRecord } from "@/lib/web/record";
import { errorJson } from "@/lib/web/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

export async function GET(req: Request) {
  if (!process.env.CRON_SECRET || !safeEqual(req.headers.get("authorization") ?? "", `Bearer ${process.env.CRON_SECRET}`)) {
    return new Response("Unauthorized", { status: 401 });
  }
  try {
    return Response.json(await resolveRecord(redisStore()));
  } catch (e) {
    return errorJson(e);
  }
}
