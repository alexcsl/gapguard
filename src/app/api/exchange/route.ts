import type { ExchangeSnapshot } from "@/lib/exchange";
import { redisStore } from "@/lib/web/bot";
import { errorJson } from "@/lib/web/server";
import { usageCounts } from "@/lib/web/usage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const store = redisStore();
    const [snapshot, usage, subs] = await Promise.all([
      store.getJson<ExchangeSnapshot>("exchange"),
      usageCounts(),
      store.subscriptions(),
    ]);
    const watching = { wallets: new Set(subs.map((s) => s.wallet)).size, chats: new Set(subs.map((s) => s.telegramChatId)).size };
    return Response.json(
      { snapshot, usage, watching },
      { headers: { "cache-control": "public, max-age=60, s-maxage=60, stale-while-revalidate=600" } },
    );
  } catch (e) {
    return errorJson(e);
  }
}
