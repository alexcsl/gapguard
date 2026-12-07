import { findReplayEvent, REPLAY_EVENTS } from "@/lib/web/replay-events";
import { replay } from "@/lib/web/replay";
import { HttpError, errorJson } from "@/lib/web/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(req: Request) {
  const url = new URL(req.url);
  const symbol = url.searchParams.get("symbol");
  const date = url.searchParams.get("event");
  if (!symbol || !date) return Response.json({ events: REPLAY_EVENTS });
  try {
    const event = findReplayEvent(symbol, date);
    if (!event) {
      const known = REPLAY_EVENTS.map((e) => `${e.symbol} ${e.date}`).join(", ");
      throw new HttpError(404, `No replay for ${symbol} ${date}. Available: ${known}.`, "unknown_event");
    }
    const data = await replay(event);
    const headers = data.historySamples > 0 ? { "cache-control": "public, max-age=300" } : { "cache-control": "no-store" };
    return Response.json(data, { headers });
  } catch (e) {
    return errorJson(e);
  }
}
