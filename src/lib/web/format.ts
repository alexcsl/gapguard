import type { CatalystKind, GapStats, RiskAssessment } from "@/lib/types";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

export function pct(x: number | null | undefined, digits = 1): string {
  if (x === null || x === undefined || !Number.isFinite(x)) return "n/a";
  return `${(x * 100).toFixed(digits)}%`;
}

export function signedPct(x: number, digits = 1): string {
  const s = (Math.abs(x) * 100).toFixed(digits);
  if (Number(s) === 0) return `${s}%`;
  return `${x < 0 ? "-" : "+"}${s}%`;
}

export function price(x: number | null | undefined): string {
  if (x === null || x === undefined || !Number.isFinite(x)) return "n/a";
  const digits = x >= 1000 ? 2 : x >= 1 ? 2 : x >= 0.01 ? 4 : 6;
  return x.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

export function usd(x: number, compact = false): string {
  if (!Number.isFinite(x)) return "n/a";
  const abs = Math.abs(x);
  const sign = x < 0 ? "-" : "";
  if (compact && abs >= 10_000) {
    return `${sign}$${Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 }).format(abs)}`;
  }
  const formatted = abs.toLocaleString("en-US", { maximumFractionDigits: abs >= 100 ? 0 : 2 });
  return `${formatted === "0" ? "" : sign}$${formatted}`;
}

export function units(x: number): string {
  const abs = Math.abs(x);
  const digits = abs >= 1000 ? 0 : abs >= 1 ? 2 : 4;
  return abs.toLocaleString("en-US", { maximumFractionDigits: digits });
}

export function leverage(x: number): string {
  return Number.isFinite(x) && x > 0 ? `${x.toFixed(1)}x` : "n/a";
}

export function shortAddress(a: string): string {
  return a.length > 12 ? `${a.slice(0, 4)}...${a.slice(-4)}` : a;
}

export function duration(ms: number): string {
  const abs = Math.abs(ms);
  const totalMin = Math.round(abs / MINUTE);
  if (totalMin < 60) return `${Math.max(1, totalMin)}m`;
  if (totalMin < 24 * 60) {
    const h = Math.floor(totalMin / 60);
    const m = totalMin % 60;
    return m ? `${h}h ${m}m` : `${h}h`;
  }
  const totalHours = Math.round(abs / HOUR);
  const d = Math.floor(totalHours / 24);
  const h = totalHours % 24;
  return h ? `${d}d ${h}h` : `${d}d`;
}

export function countdown(startsAt: string, endsAt: string, now: number): string {
  const start = Date.parse(startsAt);
  const end = Date.parse(endsAt);
  if (now < start) return `in ${duration(start - now)}`;
  if (now < end) return `live, ends in ${duration(end - now)}`;
  return `ended ${duration(now - end)} ago`;
}

export function utcTime(ms: number | string): string {
  const d = new Date(ms);
  return `${d.toISOString().slice(11, 16)} UTC`;
}

export function utcDateTime(ms: number | string): string {
  const d = new Date(ms);
  const day = d.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
  return `${day}, ${utcTime(ms)}`;
}

export function shortDate(ms: number | string): string {
  return new Date(ms).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
}

const NOUN: Record<CatalystKind, [string, string]> = {
  earnings: ["earnings report", "earnings reports"],
  weekend: ["weekend", "weekends"],
  session_open: ["market open", "market opens"],
  macro: ["macro release", "macro releases"],
};

export function eventNoun(kind: CatalystKind, n: number): string {
  return NOUN[kind][n === 1 ? 0 : 1];
}

export function hitCount(rate: number | null, stats: GapStats): number | null {
  if (rate === null) return null;
  return Math.round(rate * stats.moves.length);
}

export function hitRateText(rate: number | null, stats: GapStats, distance?: number | null): string {
  const n = stats.moves.length;
  const hits = hitCount(rate, stats);
  if (hits === null) {
    return stats.samples === 0 ? `No past ${eventNoun(stats.kind, 2)} on record` : `Only ${stats.samples} past ${eventNoun(stats.kind, stats.samples)}`;
  }
  if (hits === 0 && distance !== null && distance !== undefined) {
    const absHits = stats.moves.filter((m) => Math.abs(m) >= distance - 1e-12).length;
    if (absHits > 0) return `${absHits} of ${n} past ${eventNoun(stats.kind, n)} (other side)`;
  }
  return `${hits} of ${n} past ${eventNoun(stats.kind, n)}`;
}

export function sideOf(size: number): "Long" | "Short" {
  return size >= 0 ? "Long" : "Short";
}

export function positionKey(a: { symbol: string; subaccountIndex: number }): string {
  return `${a.symbol}:${a.subaccountIndex}`;
}

export function isAtRisk(a: RiskAssessment | null): a is RiskAssessment {
  return a !== null && a.distanceToLiq !== null && a.level !== "safe";
}

export function fixTitle(description: string): string {
  return description.split(":")[0];
}
