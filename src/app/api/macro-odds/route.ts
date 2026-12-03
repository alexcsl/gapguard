import { loadMacroOdds } from "@/lib/kalshi";
import { errorJson } from "@/lib/web/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const odds = await loadMacroOdds();
    return Response.json(
      { generatedAt: new Date().toISOString(), odds },
      { headers: { "cache-control": "public, max-age=120, s-maxage=300, stale-while-revalidate=900" } },
    );
  } catch (e) {
    return errorJson(e);
  }
}
