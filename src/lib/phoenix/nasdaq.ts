import type { PhoenixHttp } from "./client";
import type { EarningsTime } from "./catalysts";
import { DAY, nyDate } from "./time";

/**
 * Nasdaq's public JSON API (api.nasdaq.com, no key, needs a browser User-Agent).
 * earnings-surprise lists the last 4 reported quarters with dates but no amc/bmo time;
 * historical gives regular-session daily OHLC for the underlying stock.
 */

interface SurpriseResponse {
  data: { earningsSurpriseTable?: { rows?: { dateReported: string }[] | null } | null } | null;
}

interface HistoricalResponse {
  data: { tradesTable?: { rows?: { date: string; open: string; close: string }[] | null } | null } | null;
}

export interface DailyBar {
  date: string;
  open: number;
  close: number;
}

function usDateToIso(us: string): string | null {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(us.trim());
  return m ? `${m[3]}-${m[1].padStart(2, "0")}-${m[2].padStart(2, "0")}` : null;
}

const money = (s: string) => Number(s.replace(/[$,]/g, ""));

export async function nasdaqPastEarningsDates(http: PhoenixHttp, symbol: string): Promise<string[]> {
  const res = await http.nasdaq<SurpriseResponse>(`/company/${encodeURIComponent(symbol)}/earnings-surprise`);
  const rows = res.data?.earningsSurpriseTable?.rows ?? [];
  return rows.map((r) => usDateToIso(r.dateReported)).filter((d): d is string => d !== null);
}

export async function nasdaqDailyBars(http: PhoenixHttp, symbol: string, nowMs: number): Promise<DailyBar[]> {
  const to = nyDate(nowMs);
  const from = nyDate(nowMs - 400 * DAY);
  const res = await http.nasdaq<HistoricalResponse>(
    `/quote/${encodeURIComponent(symbol)}/historical?assetclass=stocks&fromdate=${from}&todate=${to}&limit=400`,
  );
  return (res.data?.tradesTable?.rows ?? [])
    .map((r) => ({ date: usDateToIso(r.date) ?? "", open: money(r.open), close: money(r.close) }))
    .filter((b) => b.date && Number.isFinite(b.open) && Number.isFinite(b.close) && b.close > 0)
    .sort((a, b) => a.date.localeCompare(b.date));
}

/** Close-to-open gap of the underlying around an earnings date. Unknown time takes the larger of both gaps. */
export function dailyEarningsGap(bars: DailyBar[], date: string, time: EarningsTime): number | null {
  const i = bars.findIndex((b) => b.date === date);
  if (i < 0) return null;
  const amc = i + 1 < bars.length ? bars[i + 1].open / bars[i].close - 1 : null;
  const bmo = i > 0 ? bars[i].open / bars[i - 1].close - 1 : null;
  if (time === "amc") return amc;
  if (time === "bmo") return bmo;
  const candidates = [amc, bmo].filter((x): x is number => x !== null);
  if (candidates.length === 0) return null;
  return candidates.reduce((a, b) => (Math.abs(b) > Math.abs(a) ? b : a));
}
