import type { CatalystKind, GapStats } from "../types";
import type { CandleBar } from "./client";
import type { Window } from "./catalysts";
import { HOUR, iso } from "./time";

export const POST_WINDOW_MS = 2 * HOUR;
const MAX_BASELINE_AGE_MS = 6 * HOUR;

export type GapSampleSource = "phoenix_mark_1h" | "phoenix_mark_30m" | "nasdaq_daily_close_to_open";

export interface GapSample {
  startsAt: string;
  endsAt: string;
  move: number;
  /** Largest rise and largest fall inside the window. Both are kept so each side is scored on its own adverse move. */
  up: number;
  down: number;
  source: GapSampleSource;
  /** false when Phoenix candles do not cover the whole window plus the 2h tail */
  complete: boolean;
  note?: string;
}

export interface DetailedGapStats extends GapStats {
  sampleDetails: GapSample[];
}

/**
 * Signed fractional move from the last mark before the window to the most extreme mark inside
 * [start, end + 2h). Both directions are measured; the one with the larger absolute value is returned.
 */
export function measureWindow(
  bars: CandleBar[],
  w: Window,
  barMs = HOUR,
): { move: number; up: number; down: number; complete: boolean } | null {
  const tailEnd = w.end + POST_WINDOW_MS;
  let baseline: CandleBar | undefined;
  let hi = -Infinity;
  let lo = Infinity;
  let lastInside = -Infinity;
  for (const b of bars) {
    if (b.time + barMs <= w.start) {
      baseline = b;
    } else if (b.time < tailEnd) {
      hi = Math.max(hi, b.markHigh);
      lo = Math.min(lo, b.markLow);
      lastInside = b.time;
    }
  }
  if (!baseline || baseline.time + barMs < w.start - MAX_BASELINE_AGE_MS || lastInside === -Infinity) return null;
  const base = baseline.markClose;
  if (!(base > 0)) return null;
  const up = hi / base - 1;
  const down = lo / base - 1;
  return { move: Math.abs(up) >= Math.abs(down) ? up : down, up, down, complete: lastInside + barMs >= tailEnd };
}

export function phoenixSample(bars: CandleBar[], w: Window, barMs = HOUR): GapSample | null {
  const m = measureWindow(bars, w, barMs);
  return m
    ? {
        startsAt: iso(w.start),
        endsAt: iso(w.end),
        move: m.move,
        up: m.up,
        down: m.down,
        source: barMs === HOUR ? "phoenix_mark_1h" : "phoenix_mark_30m",
        complete: m.complete,
      }
    : null;
}

function quantile(sorted: number[], q: number): number {
  if (sorted.length === 0) return 0;
  const pos = (sorted.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}

export function summarize(symbol: string, kind: CatalystKind, samples: GapSample[]): DetailedGapStats {
  const ordered = [...samples].sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  const abs = ordered.map((s) => Math.abs(s.move)).sort((a, b) => a - b);
  return {
    symbol,
    kind,
    samples: ordered.length,
    moves: ordered.map((s) => s.move),
    ups: ordered.map((s) => s.up),
    downs: ordered.map((s) => s.down),
    p50: quantile(abs, 0.5),
    p90: quantile(abs, 0.9),
    max: abs.length ? abs[abs.length - 1] : 0,
    sampleDetails: ordered,
  };
}
