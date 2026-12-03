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
    for (const other of REPLAY_EVENTS) replay(other).catch(() => undefined);
    return Response.json(data, { headers: { "cache-control": "public, max-age=300" } });
  } catch (e) {
    return errorJson(e);
  }
}
