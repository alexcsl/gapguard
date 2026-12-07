import type { Side } from "@/lib/risk/leverage";
import { marketRisk } from "@/lib/web/market";
import { evaluatePreTradeRisk } from "@/lib/web/risk-api";
import { HttpError, errorJson } from "@/lib/web/server";
import { rateLimit } from "@/lib/web/guard";
import { countUsage } from "@/lib/web/usage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET,OPTIONS",
};

const CACHE_HEADERS = {
  ...CORS_HEADERS,
  "Cache-Control": "public, max-age=120, s-maxage=300, stale-while-revalidate=600",
};

export function OPTIONS() {
  return new Response(null, { headers: CORS_HEADERS });
}

export async function GET(req: Request) {
  try {
    await rateLimit(req, "risk_api", 30);
    const params = new URL(req.url).searchParams;
    const symbol = (params.get("symbol") ?? "").trim().toUpperCase();
    if (!symbol || !/^[A-Z0-9_-]{1,16}$/.test(symbol)) {
      throw new HttpError(400, "Pass ?symbol=AVGO&leverage=10&side=long", "invalid_symbol");
    }
    const sideRaw = (params.get("side") ?? "long").trim().toLowerCase();
    if (sideRaw !== "long" && sideRaw !== "short") {
      throw new HttpError(400, "side must be 'long' or 'short'.", "invalid_side");
    }
    const side: Side = sideRaw === "long" ? 1 : -1;
    const levRaw = params.get("leverage");
    const leverage = levRaw === null ? 5 : Number(levRaw);
    if (!Number.isFinite(leverage) || leverage < 1 || leverage > 100) {
      throw new HttpError(400, "leverage must be a number between 1 and 100.", "invalid_leverage");
    }
    const market = await marketRisk(symbol);
    if (leverage > market.maxLeverage) {
      throw new HttpError(400, `${symbol} max leverage on Phoenix is ${market.maxLeverage}x.`, "leverage_exceeds_max");
    }
    countUsage("market_views");
    return Response.json(evaluatePreTradeRisk(market, side, leverage), { headers: CACHE_HEADERS });
  } catch (e) {
    const res = errorJson(e);
    return new Response(res.body, {
      status: res.status,
      headers: { "content-type": "application/json", ...CORS_HEADERS, "Cache-Control": "no-store" },
    });
  }
}
