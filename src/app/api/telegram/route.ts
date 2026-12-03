import { webhookCallback } from "grammy";
import { hostedBot, log, safeEqual } from "@/lib/web/bot";
import { errorJson } from "@/lib/web/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

const HANDLER_TIMEOUT_MS = 280_000;

export async function POST(req: Request) {
  const secret = process.env.TELEGRAM_WEBHOOK_SECRET ?? "";
  if (!safeEqual(req.headers.get("x-telegram-bot-api-secret-token") ?? "", secret)) {
    return new Response("Unauthorized", { status: 401 });
  }
  try {
    const handle = webhookCallback(hostedBot(), "std/http", { timeoutMilliseconds: HANDLER_TIMEOUT_MS, onTimeout: "return" });
    return await handle(req);
  } catch (e) {
    log(`telegram webhook failed: ${(e as Error).message}`);
    return errorJson(e);
  }
}
