import { marketRisk } from "@/lib/web/market";
import { errorJson } from "@/lib/web/server";
import { countUsage } from "@/lib/web/usage";

export const runtime = "nodejs";
export const maxDuration = 120;

export async function GET(_req: Request, { params }: { params: Promise<{ symbol: string }> }) {
  try {
    const { symbol } = await params;
    const data = await marketRisk(decodeURIComponent(symbol));
    countUsage("market_views");
    return Response.json(data, {
      headers: { "cache-control": "public, max-age=300, s-maxage=21600, stale-while-revalidate=86400" },
    });
  } catch (e) {
    return errorJson(e);
  }
}
