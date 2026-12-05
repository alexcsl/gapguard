import { rateLimit } from "@/lib/web/guard";
import { macroEvidence, parseEvidenceQuery } from "@/lib/web/macro-evidence";
import { errorJson } from "@/lib/web/server";

export const runtime = "nodejs";
export const maxDuration = 120;

export async function GET(req: Request) {
  try {
    await rateLimit(req, "macro-evidence", 30);
    const { symbol, topic, side } = parseEvidenceQuery(new URL(req.url));
    const evidence = await macroEvidence(symbol, topic, side);
    return Response.json(evidence, {
      headers: { "cache-control": "public, max-age=600, s-maxage=3600, stale-while-revalidate=86400" },
    });
  } catch (e) {
    return errorJson(e);
  }
}
