import type { AssetClass } from "../types";

export interface MacroEvent {
  id: string;
  label: string;
  date: string;
  time: string;
  durationMinutes: number;
  appliesTo: AssetClass[];
  verified: boolean;
  source: string;
}

const ALL: AssetClass[] = ["equities", "commodities", "crypto", "fx", "preipo"];
const BLS_CPI = "https://www.bls.gov/schedule/news_release/cpi.htm";
const FOMC = "https://www.federalreserve.gov/monetarypolicy/fomccalendars.htm";

const cpi = (id: string, label: string, date: string): MacroEvent => ({
  id,
  label,
  date,
  time: "08:30",
  durationMinutes: 120,
  appliesTo: ALL,
  verified: true,
  source: BLS_CPI,
});

const fomc = (id: string, label: string, date: string): MacroEvent => ({
  id,
  label,
  date,
  time: "14:00",
  durationMinutes: 120,
  appliesTo: ALL,
  verified: true,
  source: FOMC,
});

/**
 * Dates and times are America/New_York, checked against BLS and Federal Reserve 2026 schedules.
 * Past 2026 releases are included so Gapguard measures real per-asset moves from Phoenix 1h candles.
 */
export const MACRO_EVENTS: MacroEvent[] = [
  cpi("cpi-2025-12", "US CPI (Dec 2025)", "2026-01-13"),
  fomc("fomc-2026-01", "FOMC decision", "2026-01-28"),
  cpi("cpi-2026-01", "US CPI (Jan 2026)", "2026-02-13"),
  cpi("cpi-2026-02", "US CPI (Feb 2026)", "2026-03-11"),
  fomc("fomc-2026-03", "FOMC decision (with projections)", "2026-03-18"),
  cpi("cpi-2026-03", "US CPI (Mar 2026)", "2026-04-10"),
  fomc("fomc-2026-04", "FOMC decision", "2026-04-29"),
  cpi("cpi-2026-04", "US CPI (Apr 2026)", "2026-05-12"),
  cpi("cpi-2026-05", "US CPI (May 2026)", "2026-06-10"),
  fomc("fomc-2026-06", "FOMC decision (with projections)", "2026-06-17"),
  cpi("cpi-2026-06", "US CPI (Jun 2026)", "2026-07-14"),
  fomc("fomc-2026-07", "FOMC decision", "2026-07-29"),
  cpi("cpi-2026-07", "US CPI (Jul 2026)", "2026-08-12"),
  cpi("cpi-2026-08", "US CPI (Aug 2026)", "2026-09-11"),
  fomc("fomc-2026-09", "FOMC decision (with projections)", "2026-09-16"),
  cpi("cpi-2026-09", "US CPI (Sep 2026)", "2026-10-14"),
  fomc("fomc-2026-10", "FOMC decision", "2026-10-28"),
  cpi("cpi-2026-10", "US CPI (Oct 2026)", "2026-11-10"),
  fomc("fomc-2026-12", "FOMC decision (with projections)", "2026-12-09"),
  cpi("cpi-2026-11", "US CPI (Nov 2026)", "2026-12-10"),
  cpi("cpi-2026-12", "US CPI (Dec 2026)", "2027-01-13"),
  fomc("fomc-2027-01", "FOMC decision", "2027-01-27"),
];
