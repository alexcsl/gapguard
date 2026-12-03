import type { AssetClass, Catalyst } from "../types";
import { closedWindows, nextTradingDay, prevTradingDay, type PhoenixCalendar } from "./calendar";
import { MACRO_EVENTS, type MacroEvent } from "./macro";
import { DAY, iso, zonedToUtc } from "./time";

export type EarningsTime = "amc" | "bmo" | null;

export interface Window {
  start: number;
  end: number;
}

/**
 * amc: report day 16:00 ET to next trading day 10:30 ET (open + 60 min).
 * bmo: previous trading day 16:00 ET to report day 10:30 ET.
 * unknown time: previous trading day 16:00 ET to next trading day 10:30 ET, covering both cases.
 */
export function earningsWindow(cal: PhoenixCalendar | null, date: string, time: EarningsTime): Window {
  const start = time === "amc" ? zonedToUtc(date, "16:00") : zonedToUtc(prevTradingDay(cal, date), "16:00");
  const end = time === "bmo" ? zonedToUtc(date, "10:30") : zonedToUtc(nextTradingDay(cal, date), "10:30");
  return { start, end };
}

const TIME_LABEL: Record<string, string> = { amc: "after close", bmo: "before open" };

export function earningsCatalysts(
  symbol: string,
  dates: { date: string; time: EarningsTime }[],
  cal: PhoenixCalendar | null,
): Catalyst[] {
  return dates.map(({ date, time }) => {
    const w = earningsWindow(cal, date, time);
    return {
      symbol,
      kind: "earnings",
      startsAt: iso(w.start),
      endsAt: iso(w.end),
      label: `${symbol} earnings, ${time ? TIME_LABEL[time] : "time not announced"}`,
      source: "phoenix_metadata",
    };
  });
}

export function weekendCatalysts(symbol: string, cal: PhoenixCalendar, fromMs: number, toMs: number): Catalyst[] {
  return closedWindows(cal, fromMs, toMs).map((w) => ({
    symbol,
    kind: "weekend",
    startsAt: iso(w.start),
    endsAt: iso(w.end),
    label: `${symbol} ${w.includesWeekend ? "weekend" : "holiday"} market close`,
    source: "phoenix_calendar",
  }));
}

export function macroWindow(e: MacroEvent): Window {
  const start = zonedToUtc(e.date, e.time);
  return { start, end: start + e.durationMinutes * 60_000 };
}

export function macroCatalysts(symbol: string, assetClass: AssetClass, events = MACRO_EVENTS): Catalyst[] {
  return events
    .filter((e) => e.appliesTo.includes(assetClass))
    .map((e) => {
      const w = macroWindow(e);
      return {
        symbol,
        kind: "macro",
        startsAt: iso(w.start),
        endsAt: iso(w.end),
        label: e.label,
        source: "macro_static",
      };
    });
}

export function withinHorizon(catalysts: Catalyst[], now: Date, horizonDays: number): Catalyst[] {
  const from = now.getTime();
  const to = from + horizonDays * DAY;
  return catalysts
    .filter((c) => Date.parse(c.endsAt) > from && Date.parse(c.startsAt) < to)
    .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt));
}
