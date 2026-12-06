import { runTick, telegramSender } from "@/lib/alerts";
import { appUrl, log, redisStore, safeEqual, telegramApi } from "@/lib/web/bot";
import { errorJson, phoenixData } from "@/lib/web/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;
const TICK_BUDGET_MS = 200_000;

export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET ?? "";
  if (!secret || !safeEqual(req.headers.get("authorization") ?? "", `Bearer ${secret}`)) {
    return new Response("Unauthorized", { status: 401 });
  }
  try {
    const started = Date.now();
    const result = await runTick({
      data: phoenixData(),
      store: redisStore(),
      appUrl: appUrl(),
      log,
      sender: telegramSender(telegramApi()),
      deadline: started + TICK_BUDGET_MS,
      concurrency: 3,
    });
    log(
      `cron tick: ${result.wallets} wallets, ${result.failed} failed, ${result.deferred} deferred, ${result.sent} alerts in ${Date.now() - started}ms`,
    );
    return Response.json({ ...result, durationMs: Date.now() - started });
  } catch (e) {
    return errorJson(e);
  }
}
