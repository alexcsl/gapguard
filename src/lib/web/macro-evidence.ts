import type { MacroHedgeEstimate, MacroTopic } from "@/lib/kalshi";
import { loadSettledEvents, surpriseEvidence, type SettledEvent, type SurpriseEvidence } from "@/lib/kalshi-history";
import { MACRO_EVENTS } from "@/lib/phoenix/macro";
import { HttpError, phoenixData, sharedKv } from "./server";

const SETTLED_TTL_SECONDS = 24 * 3600;
const LOCAL_TTL_MS = 30 * 60_000;
const settledKey = (topic: MacroTopic) => `gg:kalshi-settled:v1:${topic}`;
const local = new Map<MacroTopic, { expires: number; value: Promise<SettledEvent[]> }>();

const earliestRelease = () => Math.min(...MACRO_EVENTS.map((e) => Date.parse(`${e.date}T00:00:00Z`))) - 86_400_000;

async function fetchSettled(topic: MacroTopic): Promise<SettledEvent[]> {
  const kv = sharedKv();
  if (kv) {
    try {
      const raw = await kv.cmd<string | null>("GET", settledKey(topic));
      if (raw) return JSON.parse(raw) as SettledEvent[];
    } catch {}
  }
  const events = await loadSettledEvents(topic, earliestRelease());
  kv?.cmd("SET", settledKey(topic), JSON.stringify(events), "EX", SETTLED_TTL_SECONDS).catch(() => undefined);
  return events;
}

export function settledEvents(topic: MacroTopic): Promise<SettledEvent[]> {
  const hit = local.get(topic);
  if (hit && hit.expires > Date.now()) return hit.value;
  const value = fetchSettled(topic);
  local.set(topic, { expires: Date.now() + LOCAL_TTL_MS, value });
  value.catch(() => local.delete(topic));
  return value;
}

const PAYS: Record<MacroTopic, Record<"1" | "-1", MacroHedgeEstimate["pays"]>> = {
  FOMC: { "1": "hawkish", "-1": "dovish" },
  CPI: { "1": "hot", "-1": "cool" },
};

export function parseEvidenceQuery(url: URL): { symbol: string; topic: MacroTopic; side: 1 | -1 } {
  const symbol = (url.searchParams.get("symbol") ?? "").trim().toUpperCase();
  const topic = url.searchParams.get("topic");
  const side = url.searchParams.get("side");
  if (!/^[A-Z0-9._-]{1,20}$/.test(symbol)) throw new HttpError(400, "Unknown market symbol.", "invalid_symbol");
  if (topic !== "FOMC" && topic !== "CPI") throw new HttpError(400, "topic must be FOMC or CPI.", "invalid_topic");
  if (side !== "1" && side !== "-1") throw new HttpError(400, "side must be 1 or -1.", "invalid_side");
  return { symbol, topic, side: side === "1" ? 1 : -1 };
}

/** How this asset moved on past releases that surprised the way the hedge pays, against releases that came in as priced. */
export async function macroEvidence(symbol: string, topic: MacroTopic, side: 1 | -1): Promise<SurpriseEvidence> {
  const [stats, events] = await Promise.all([phoenixData().loadGapStats(symbol, "macro"), settledEvents(topic)]);
  const moves = stats.sampleDetails.filter((s) => s.note?.includes(topic));
  return surpriseEvidence(topic, PAYS[topic][side > 0 ? "1" : "-1"], side, moves, events);
}
