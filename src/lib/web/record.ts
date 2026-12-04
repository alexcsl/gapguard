import type { CandleBar } from "@/lib/phoenix/client";
import { capture, isResolvable, resolveCall, toPublic, type CatalystRecord, type PublicRecord } from "@/lib/record";
import type { RedisStore } from "@/lib/store/redis";
import type { ExchangeScan } from "./exchange-scan";
import { PHOENIX_API_URL, phoenixHttp } from "./server";

const SET = "record";
const doc = (key: string) => `record:${key}`;
const HOUR = 3_600_000;

async function loadAll(store: RedisStore): Promise<CatalystRecord[]> {
  const keys = await store.setMembers(SET);
  if (keys.length === 0) return [];
  return (await store.getJsonMany<CatalystRecord>(keys.map(doc))).filter((r): r is CatalystRecord => r !== null);
}

async function save(store: RedisStore, records: CatalystRecord[]): Promise<void> {
  if (records.length === 0) return;
  await store.pipeline(records.map((r) => ["SET", `gg:json:${doc(r.key)}`, JSON.stringify(r)]));
  await store.addToSet(SET, ...records.map((r) => r.key));
}

/** Records the verdict for every trader position facing a catalyst in the next 48 hours. */
export async function updateRecord(store: RedisStore, scan: ExchangeScan, now = new Date()): Promise<number> {
  const upcoming = (await loadAll(store)).filter((r) => Date.parse(r.startsAt) > now.getTime());
  const next = capture(upcoming, scan.traders, scan.read, now);
  await save(store, next);
  return next.reduce((n, r) => n + r.calls.length, 0);
}

async function marks(symbol: string, fromMs: number, toMs: number): Promise<CandleBar[]> {
  const url = `${PHOENIX_API_URL}/v1/candles_v2/${encodeURIComponent(symbol)}?timeframe=1h&from=${fromMs}&to=${toMs}&limit=500`;
  const page = await phoenixHttp().json<{ bars?: CandleBar[] }>(url, { cache: "no-store" });
  return page.bars ?? [];
}

/** Checks each finished event's calls against the Phoenix marks through it. */
export async function resolveRecord(store: RedisStore, now = new Date()): Promise<{ resolved: number; pending: number }> {
  const changed: CatalystRecord[] = [];
  let resolved = 0;
  let pending = 0;
  for (const record of await loadAll(store)) {
    const due = record.calls.filter((c) => isResolvable(c, now));
    if (due.length === 0) continue;
    const bars = new Map<string, CandleBar[]>();
    let touched = false;
    for (const c of due) {
      const window = `${c.symbol}|${c.catalystStartsAt}|${c.catalystEndsAt}`;
      if (!bars.has(window)) {
        try {
          bars.set(window, await marks(c.symbol, Date.parse(c.catalystStartsAt) - 12 * HOUR, Date.parse(c.catalystEndsAt) + 4 * HOUR));
        } catch {
          bars.set(window, []);
        }
      }
      const outcome = resolveCall(c, bars.get(window)!, now);
      if (outcome) {
        c.outcome = outcome;
        touched = true;
        resolved++;
      } else pending++;
    }
    if (touched) changed.push(record);
  }
  await save(store, changed);
  return { resolved, pending };
}

export async function publicRecord(store: RedisStore, now = new Date()): Promise<PublicRecord[]> {
  return (await loadAll(store))
    .filter((r) => r.calls.length > 0)
    .map((r) => toPublic(r, now))
    .sort((a, b) => b.startsAt.localeCompare(a.startsAt));
}
