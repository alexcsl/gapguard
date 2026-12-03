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

/**
 * Dates and times are America/New_York. Dates checked on 2026-12-03 against the sources below.
 * FOMC statements are released at 14:00 ET on the last meeting day; the window covers the press conference.
 */
export const MACRO_EVENTS: MacroEvent[] = [
  {
    id: "cpi-2026-11",
    label: "US CPI (Nov 2026)",
    date: "2026-12-10",
    time: "08:30",
    durationMinutes: 120,
    appliesTo: ALL,
    verified: true,
    source: BLS_CPI,
  },
  {
    id: "fomc-2026-12",
    label: "FOMC decision (with projections)",
    date: "2026-12-09",
    time: "14:00",
    durationMinutes: 120,
    appliesTo: ALL,
    verified: true,
    source: FOMC,
  },
  {
    id: "cpi-2026-12",
    label: "US CPI (Dec 2026)",
    date: "2027-01-13",
    time: "08:30",
    durationMinutes: 120,
    appliesTo: ALL,
    verified: true,
    source: BLS_CPI,
  },
  {
    id: "fomc-2027-01",
    label: "FOMC decision",
    date: "2027-01-27",
    time: "14:00",
    durationMinutes: 120,
    appliesTo: ALL,
    verified: true,
    source: FOMC,
  },
];
