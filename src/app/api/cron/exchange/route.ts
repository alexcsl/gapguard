import { loadOrder, type WalletSeen } from "@/lib/exchange";
import { redisStore, safeEqual } from "@/lib/web/bot";
import { computeExchange } from "@/lib/web/exchange-scan";
import { updateRecord } from "@/lib/web/record";
import { errorJson } from "@/lib/web/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

const BUDGET_MS = 230_000;
const SEEN_KEY = "exchange:seen";

export async function GET(req: Request) {
  if (!process.env.CRON_SECRET || !safeEqual(req.headers.get("authorization") ?? "", `Bearer ${process.env.CRON_SECRET}`)) {
    return new Response("Unauthorized", { status: 401 });
  }
  try {
    const store = redisStore();
    const subscribed = (await store.subscriptions()).map((s) => s.wallet);
    const seen = (await store.getJson<Record<string, WalletSeen>>(SEEN_KEY)) ?? {};
    const wallets = loadOrder([...new Set([...(await store.traders()), ...subscribed])], seen);
    const started = Date.now();
    const scan = await computeExchange(wallets, BUDGET_MS);
    const at = new Date().toISOString();
    for (const r of scan.read) seen[r.wallet] = { positions: r.positions.length, at };
    await store.setJson(SEEN_KEY, seen);
    await store.setJson("exchange", scan.snapshot);
    const recorded = await updateRecord(store, scan);
    const { classes, walletsScanned, positionsSkipped } = scan.snapshot;
    return Response.json({ walletsScanned, positionsSkipped, classes, recorded, durationMs: Date.now() - started });
  } catch (e) {
    return errorJson(e);
  }
}
