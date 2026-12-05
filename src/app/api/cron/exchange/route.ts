import { redisStore, safeEqual } from "@/lib/web/bot";
import { computeExchange } from "@/lib/web/exchange-scan";
import { updateRecord } from "@/lib/web/record";
import { errorJson } from "@/lib/web/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

const BUDGET_MS = 230_000;

export async function GET(req: Request) {
  if (!process.env.CRON_SECRET || !safeEqual(req.headers.get("authorization") ?? "", `Bearer ${process.env.CRON_SECRET}`)) {
    return new Response("Unauthorized", { status: 401 });
  }
  try {
    const store = redisStore();
    const subscribed = (await store.subscriptions()).map((s) => s.wallet);
    const wallets = [...new Set([...(await store.traders()), ...subscribed])];
    const started = Date.now();
    const scan = await computeExchange(wallets, BUDGET_MS);
    await store.setJson("exchange", scan.snapshot);
    const recorded = await updateRecord(store, scan);
    const { classes, walletsScanned, positionsSkipped } = scan.snapshot;
    return Response.json({ walletsScanned, positionsSkipped, classes, recorded, durationMs: Date.now() - started });
  } catch (e) {
    return errorJson(e);
  }
}
