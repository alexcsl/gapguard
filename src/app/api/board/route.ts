import { earningsCatalysts } from "@/lib/phoenix/catalysts";
import type { MarketConfig } from "@/lib/phoenix/client";
import { GAP_ASSET_CLASSES, marketInfos } from "@/lib/web/market";
import type { BoardResponse } from "@/lib/web/api-types";
import { errorJson, phoenixHttp } from "@/lib/web/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function nextEarnings(market: MarketConfig | undefined, now: number): { startsAt: string; endsAt: string } | null {
  if (!market) return null;
  const next = earningsCatalysts(market.symbol, market.metadata?.earningsDatesV2 ?? [], null)
    .filter((c) => Date.parse(c.endsAt) > now)
    .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt))[0];
  return next ? { startsAt: next.startsAt, endsAt: next.endsAt } : null;
}

export async function GET() {
  try {
    const now = Date.now();
    const [infos, markets] = await Promise.all([marketInfos(), phoenixHttp().markets()]);
    const bySymbol = new Map(markets.map((m) => [m.symbol, m]));
    const rows = infos
      .filter((m) => GAP_ASSET_CLASSES.includes(m.assetClass))
      .map((m) => {
        const next = nextEarnings(bySymbol.get(m.symbol), now);
        return { ...m, nextEarnings: next?.startsAt ?? null, nextEarningsEnd: next?.endsAt ?? null };
      });
    return Response.json({ generatedAt: new Date(now).toISOString(), markets: rows } satisfies BoardResponse, {
      headers: { "cache-control": "public, max-age=120, s-maxage=600, stale-while-revalidate=3600" },
    });
  } catch (e) {
    return errorJson(e);
  }
}
