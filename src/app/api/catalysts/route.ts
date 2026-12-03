import { earningsCatalysts, macroCatalysts } from "@/lib/phoenix/catalysts";
import { assetClassOf } from "@/lib/phoenix/positions";
import type { CatalystsResponse, UpcomingCatalyst } from "@/lib/web/api-types";
import { errorJson, phoenixHttp } from "@/lib/web/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const LIMIT = 16;

export async function GET() {
  try {
    const now = Date.now();
    const markets = await phoenixHttp().markets();
    const out: UpcomingCatalyst[] = [];
    for (const market of markets) {
      const assetClass = assetClassOf(market);
      if (assetClass !== "equities" && assetClass !== "preipo") continue;
      const dates = market.metadata?.earningsDatesV2 ?? [];
      const name = (market.metadata as { name?: string } | undefined)?.name ?? null;
      earningsCatalysts(market.symbol, dates, null).forEach((c, i) => {
        out.push({ ...c, name, time: dates[i].time });
      });
    }
    for (const c of macroCatalysts("MACRO", "equities")) out.push({ ...c, name: null, time: null });
    const catalysts = out
      .filter((c) => Date.parse(c.endsAt) > now)
      .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt))
      .slice(0, LIMIT);
    return Response.json({ generatedAt: new Date(now).toISOString(), catalysts } satisfies CatalystsResponse, {
      headers: { "cache-control": "public, max-age=600" },
    });
  } catch (e) {
    return errorJson(e);
  }
}
