import { redisStore } from "@/lib/web/bot";
import { publicRecord } from "@/lib/web/record";
import { errorJson } from "@/lib/web/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const events = await publicRecord(redisStore());
    return Response.json({ events }, { headers: { "cache-control": "public, max-age=60, s-maxage=60, stale-while-revalidate=600" } });
  } catch (e) {
    return errorJson(e);
  }
}
