import { catalystGroup } from "./exchange";
import type { CandleBar } from "./phoenix/client";
import { currentLiquidationPrice, distanceToLiquidation } from "./risk/liquidation";
import type { PositionScan } from "./scan";
import type { Catalyst, RiskLevel } from "./types";

/** Positions are recorded from this long before a catalyst until it starts. */
export const CAPTURE_WITHIN_MS = 48 * 3_600_000;
/** A call is resolved once Phoenix has marks this long past the catalyst's end. */
export const RESOLVE_AFTER_MS = 3 * 3_600_000;
const HOUR = 3_600_000;
const TAIL_MS = 2 * HOUR;
const REDUCED_BELOW = 0.95;

export interface CallOutcome {
  resolvedAt: string;
  baseline: number;
  /** Lowest mark for a long, highest for a short, from the catalyst start to 2h after it ends. */
  worstPrice: number;
  /** Signed move from baseline to worstPrice. */
  adverseMove: number;
  /** Whether the worst price went through the liquidation price recorded before the event. */
  reached: boolean;
}

export interface Call {
  id: string;
  wallet: string;
  sub: number;
  symbol: string;
  side: 1 | -1;
  /** Largest absolute size seen before the event. */
  peakSize: number;
  size: number;
  leverage: number;
  notional: number;
  mark: number;
  liqPrice: number | null;
  distance: number | null;
  level: RiskLevel;
  hitRate: number | null;
  samples: number;
  catalystStartsAt: string;
  catalystEndsAt: string;
  firstCalledAt: string;
  calledAt: string;
  /** Set when the position was cut or closed before the event started. */
  exit?: { kind: "reduced" | "closed"; at: string; kept: number };
  outcome?: CallOutcome;
}

export interface CatalystRecord {
  key: string;
  label: string;
  kind: Catalyst["kind"];
  startsAt: string;
  calls: Call[];
}

export interface ScannedTrader {
  wallet: string;
  scans: PositionScan[];
}

function hash(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, "0");
}

const positionKey = (wallet: string, sub: number, symbol: string) => `${wallet}|${sub}|${symbol}`;

/**
 * Records each trader position facing a catalyst in the next 48 hours, with the verdict Gapguard gave it.
 * Calls already recorded for a catalyst that has not started are updated; a position that disappeared or
 * shrank from a wallet that was read this round is marked as closed or reduced before the event.
 */
export function capture(
  existing: CatalystRecord[],
  traders: ScannedTrader[],
  loaded: { wallet: string; positions: { subaccountIndex: number; symbol: string }[] }[],
  now: Date,
): CatalystRecord[] {
  const t = now.getTime();
  const at = now.toISOString();
  const records = new Map(existing.map((r) => [r.key, { ...r, calls: [...r.calls] }]));
  const loadedWallets = new Set(loaded.map((l) => l.wallet));
  const open = new Set(loaded.flatMap((l) => l.positions.map((p) => positionKey(l.wallet, p.subaccountIndex, p.symbol))));

  for (const trader of traders) {
    for (const s of trader.scans) {
      const p = s.position;
      for (const a of s.assessments) {
        const start = Date.parse(a.catalyst.startsAt);
        if (start <= t || start - t > CAPTURE_WITHIN_MS) continue;
        const { key, label } = catalystGroup(a.catalyst);
        const record = records.get(key) ?? { key, label, kind: a.catalyst.kind, startsAt: a.catalyst.startsAt, calls: [] };
        records.set(key, record);
        const pk = positionKey(trader.wallet, p.subaccountIndex, p.symbol);
        const idx = record.calls.findIndex((c) => positionKey(c.wallet, c.sub, c.symbol) === pk);
        const prev = idx >= 0 ? record.calls[idx] : null;
        const size = Math.abs(p.size);
        const peakSize = Math.max(prev?.peakSize ?? 0, size);
        const reduced = size < peakSize * REDUCED_BELOW;
        const keepPriorCall = prev !== null && reduced && LEVEL_ORDER[prev.level] < LEVEL_ORDER[a.level];
        const call: Call = keepPriorCall
          ? {
              ...prev,
              peakSize,
              size,
              calledAt: at,
              exit: { kind: "reduced", at, kept: size / peakSize },
            }
          : {
              id: hash(`${pk}|${key}`),
              wallet: trader.wallet,
              sub: p.subaccountIndex,
              symbol: p.symbol,
              side: p.size > 0 ? 1 : -1,
              peakSize,
              size,
              leverage: p.leverage,
              notional: size * p.markPrice,
              mark: p.markPrice,
              liqPrice: currentLiquidationPrice(p),
              distance: a.distanceToLiq,
              level: a.level,
              hitRate: a.historicalHitRate,
              samples: a.stats.samples,
              catalystStartsAt: a.catalyst.startsAt,
              catalystEndsAt: a.catalyst.endsAt,
              firstCalledAt: prev?.firstCalledAt ?? at,
              calledAt: at,
              ...(reduced ? { exit: { kind: "reduced" as const, at, kept: size / peakSize } } : {}),
            };
        if (idx >= 0) record.calls[idx] = call;
        else record.calls.push(call);
      }
    }
  }

  for (const record of records.values()) {
    if (Date.parse(record.startsAt) <= t) continue;
    record.calls = record.calls.map((c) => {
      if (!loadedWallets.has(c.wallet) || open.has(positionKey(c.wallet, c.sub, c.symbol)) || c.exit?.kind === "closed") return c;
      return { ...c, exit: { kind: "closed", at, kept: 0 } };
    });
  }
  return [...records.values()].sort((a, b) => a.startsAt.localeCompare(b.startsAt));
}

export const isResolvable = (c: Call, now: Date) => !c.outcome && Date.parse(c.catalystEndsAt) + RESOLVE_AFTER_MS <= now.getTime();

/** Compares the worst Phoenix mark through the event with the liquidation price recorded before it. */
export function resolveCall(c: Call, bars: CandleBar[], now: Date): CallOutcome | null {
  const start = Date.parse(c.catalystStartsAt);
  const tailEnd = Date.parse(c.catalystEndsAt) + TAIL_MS;
  let baseline: CandleBar | undefined;
  let hi = -Infinity;
  let lo = Infinity;
  for (const b of [...bars].sort((x, y) => x.time - y.time)) {
    if (b.time + HOUR <= start) baseline = b;
    else if (b.time < tailEnd) {
      hi = Math.max(hi, b.markHigh);
      lo = Math.min(lo, b.markLow);
    }
  }
  if (!baseline || !(baseline.markClose > 0) || hi === -Infinity) return null;
  const worstPrice = c.side > 0 ? lo : hi;
  const reached = c.liqPrice !== null && (c.side > 0 ? worstPrice <= c.liqPrice : worstPrice >= c.liqPrice);
  return {
    resolvedAt: now.toISOString(),
    baseline: baseline.markClose,
    worstPrice,
    adverseMove: worstPrice / baseline.markClose - 1,
    reached,
  };
}

export interface PublicCall {
  symbol: string;
  side: "long" | "short";
  leverage: number | null;
  notional: number;
  distance: number | null;
  level: RiskLevel;
  hitRate: number | null;
  samples: number;
  exit: Call["exit"] | null;
  outcome: Omit<CallOutcome, "resolvedAt"> | null;
}

export interface LevelTally {
  calls: number;
  resolved: number;
  reached: number;
  /** Reached, and the position was still fully held into the event. */
  liquidated: number;
  exited: number;
}

export interface PublicRecord {
  key: string;
  label: string;
  kind: Catalyst["kind"];
  startsAt: string;
  status: "upcoming" | "live" | "resolved";
  /** When the last call becomes checkable against Phoenix marks. */
  resultsAt: string;
  tally: Record<RiskLevel, LevelTally>;
  calls: PublicCall[];
}

const LEVEL_ORDER: Record<RiskLevel, number> = { danger: 0, watch: 1, safe: 2 };
const emptyTally = (): LevelTally => ({ calls: 0, resolved: 0, reached: 0, liquidated: 0, exited: 0 });

/** The record as shown publicly: no wallets, no ids, notional rounded. */
export function toPublic(r: CatalystRecord, now: Date): PublicRecord {
  const tally: Record<RiskLevel, LevelTally> = { danger: emptyTally(), watch: emptyTally(), safe: emptyTally() };
  for (const c of r.calls) {
    const t = tally[c.level];
    t.calls++;
    if (c.exit) t.exited++;
    if (c.outcome) {
      t.resolved++;
      if (c.outcome.reached) t.reached++;
      if (c.outcome.reached && !c.exit) t.liquidated++;
    }
  }
  const resolved = r.calls.length > 0 && r.calls.every((c) => c.outcome);
  const status = resolved ? "resolved" : Date.parse(r.startsAt) <= now.getTime() ? "live" : "upcoming";
  const calls = r.calls
    .map(
      (c): PublicCall => {
        const distance =
          c.outcome && c.liqPrice !== null && c.outcome.baseline > 0
            ? distanceToLiquidation(c.side, c.outcome.baseline, c.liqPrice)
            : c.distance;
        return {
          symbol: c.symbol,
          side: c.side > 0 ? "long" : "short",
          leverage:
            typeof c.leverage === "number" && Number.isFinite(c.leverage) && c.leverage > 0
              ? Math.round(c.leverage * 10) / 10
              : null,
          notional: Math.round(c.notional),
          distance,
          level: c.level,
          hitRate: c.hitRate,
          samples: c.samples,
          exit: c.exit ?? null,
          outcome: c.outcome
            ? {
                baseline: c.outcome.baseline,
                worstPrice: c.outcome.worstPrice,
                adverseMove: c.outcome.adverseMove,
                reached: c.outcome.reached,
              }
            : null,
        };
      },
    )
    .sort((a, b) => LEVEL_ORDER[a.level] - LEVEL_ORDER[b.level] || (a.distance ?? Infinity) - (b.distance ?? Infinity));
  const lastEnd = Math.max(Date.parse(r.startsAt), ...r.calls.map((c) => Date.parse(c.catalystEndsAt)));
  const resultsAt = new Date(lastEnd + RESOLVE_AFTER_MS).toISOString();
  return { key: r.key, label: r.label, kind: r.kind, startsAt: r.startsAt, status, resultsAt, tally, calls };
}
