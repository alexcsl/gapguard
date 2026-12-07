import { addDays, DAY, nyDate, weekdayOf, zonedToUtc, type Weekday } from "./time";

export interface CalendarSegment {
  start: string;
  end: string;
}

export type DaySchedule = Record<string, CalendarSegment[]>;

export interface PhoenixCalendar {
  id: string;
  kind: string;
  weekly_schedule: Partial<Record<Weekday, DaySchedule>>;
  date_overrides?: Record<string, DaySchedule>;
}

export interface ClosedWindow {
  start: number;
  end: number;
  includesWeekend: boolean;
}

const MIN_CLOSED_WINDOW_MS = 12 * 3_600_000;

export function daySchedule(cal: PhoenixCalendar, date: string): DaySchedule {
  return cal.date_overrides?.[date] ?? cal.weekly_schedule[weekdayOf(date)] ?? {};
}

/** Equities calendars mark price-less periods as INTERNAL; CME-style calendars use inactive_hours. */
function closedKey(cal: PhoenixCalendar): string {
  const days = [...Object.values(cal.weekly_schedule), ...Object.values(cal.date_overrides ?? {})];
  return days.some((d) => d && "INTERNAL" in d) ? "INTERNAL" : "inactive_hours";
}

function openKey(cal: PhoenixCalendar): string {
  return closedKey(cal) === "INTERNAL" ? "CASH_SESSION" : "active_hours";
}

export function isTradingDay(cal: PhoenixCalendar | null, date: string): boolean {
  if (!cal) {
    const wd = weekdayOf(date);
    return wd !== "Sat" && wd !== "Sun";
  }
  return (daySchedule(cal, date)[openKey(cal)] ?? []).length > 0;
}

export function nextTradingDay(cal: PhoenixCalendar | null, date: string): string {
  let d = addDays(date, 1);
  for (let i = 0; i < 14 && !isTradingDay(cal, d); i++) d = addDays(d, 1);
  return d;
}

export function prevTradingDay(cal: PhoenixCalendar | null, date: string): string {
  let d = addDays(date, -1);
  for (let i = 0; i < 14 && !isTradingDay(cal, d); i++) d = addDays(d, -1);
  return d;
}

function segmentToUtc(date: string, seg: CalendarSegment): [number, number] {
  const start = zonedToUtc(date, seg.start);
  const end = seg.end === "00:00:00" ? zonedToUtc(addDays(date, 1), "00:00:00") : zonedToUtc(date, seg.end);
  return [start, end];
}

const LOOKAROUND_DAYS = 5;

/** Merged closed (INTERNAL / inactive) periods of at least 12h overlapping [fromMs, toMs]. */
export function closedWindows(cal: PhoenixCalendar, fromMs: number, toMs: number): ClosedWindow[] {
  const key = closedKey(cal);
  const segments: [number, number, string][] = [];
  const last = nyDate(toMs + LOOKAROUND_DAYS * DAY);
  for (let d = nyDate(fromMs - LOOKAROUND_DAYS * DAY); d <= last; d = addDays(d, 1)) {
    for (const seg of daySchedule(cal, d)[key] ?? []) segments.push([...segmentToUtc(d, seg), d]);
  }
  segments.sort((a, b) => a[0] - b[0]);

  const merged: { start: number; end: number; dates: Set<string> }[] = [];
  for (const [start, end, date] of segments) {
    const prev = merged[merged.length - 1];
    if (prev && start <= prev.end) {
      prev.end = Math.max(prev.end, end);
      prev.dates.add(date);
    } else {
      merged.push({ start, end, dates: new Set([date]) });
    }
  }

  return merged
    .filter((w) => w.end - w.start >= MIN_CLOSED_WINDOW_MS && w.end > fromMs && w.start < toMs)
    .map((w) => ({
      start: w.start,
      end: w.end,
      includesWeekend: [...w.dates].some((d) => weekdayOf(d) === "Sat"),
    }));
}
