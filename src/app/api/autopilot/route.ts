import { ordersFor, parseRequest, prepare } from "@/lib/web/autopilot";
import { redisStore } from "@/lib/web/bot";
import { rateLimit } from "@/lib/web/guard";
import { errorJson, parseWallet } from "@/lib/web/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(req: Request) {
  try {
    const wallet = parseWallet(new URL(req.url).searchParams.get("wallet"));
    return Response.json({ orders: await ordersFor(redisStore(), wallet) }, { headers: { "cache-control": "no-store" } });
  } catch (e) {
    return errorJson(e);
  }
}

export async function POST(req: Request) {
  try {
    await rateLimit(req, "autopilot", 10);
    const body = parseRequest(await req.json().catch(() => null), parseWallet);
    return Response.json(await prepare(redisStore(), body));
  } catch (e) {
    return errorJson(e);
  }
}
