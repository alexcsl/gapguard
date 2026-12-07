import type { PhoenixDataClient } from "../phoenix";
import { assetClassOf, maxLeverageOf } from "../phoenix/positions";
import { adverseMoves, pct } from "../risk/assess";
import { distanceAtLeverage, hitsAtLeverage, maintenanceFraction, maxSurvivingLeverage, type Side } from "../risk/leverage";
import { MIN_SAMPLES_FOR_HIT_RATE, type CatalystKind } from "../types";
import { escapeHtml, formatWhen } from "./format";

export interface CheckRequest {
  symbol: string;
  leverage: number | null;
  side: Side;
}

export const CHECK_USAGE = "Usage: /check SYMBOL [leverage] [long|short], for example /check AVGO 10x long";

/** Parses "AVGO 10x short", "avgo short 5", "AVGO". Returns null when no symbol is given. */
export function parseCheck(args: string): CheckRequest | null {
  const parts = args.trim().split(/\s+/).filter(Boolean);
  let symbol: string | null = null;
  let leverage: number | null = null;
  let side: Side = 1;
  for (const p of parts) {
    const lower = p.toLowerCase();
    const lev = lower.match(/^(\d+(?:\.\d+)?)x?$/);
    if (lower === "long") side = 1;
    else if (lower === "short") side = -1;
    else if (lev) leverage = Number(lev[1]);
    else if (!symbol) symbol = p.toUpperCase();
  }
  return symbol ? { symbol, leverage, side } : null;
}

const NOUN: Partial<Record<CatalystKind, string>> = { earnings: "earnings reports", weekend: "weekends" };

export async function runCheck(data: PhoenixDataClient, req: CheckRequest, appUrl: string, now = new Date()): Promise<string> {
  let market;
  try {
    market = await data.market(req.symbol);
  } catch {
    return `Phoenix has no ${escapeHtml(req.symbol)} market. ${CHECK_USAGE}`;
  }
  const maxLev = maxLeverageOf(market);
  const lev = Math.min(Math.max(req.leverage ?? Math.min(10, maxLev), 1), maxLev);
  const m = maintenanceFraction(maxLev, market.riskFactors?.maintenanceBps);
  const sideWord = req.side > 0 ? "long" : "short";
  const assetClass = assetClassOf(market);
  const kinds: CatalystKind[] = assetClass === "commodities" ? ["weekend"] : assetClass === "equities" || assetClass === "preipo" ? ["earnings", "weekend"] : [];
  const dist = distanceAtLeverage(lev, req.side, m);
  const lines = [`<b>${escapeHtml(req.symbol)} ${sideWord} ${lev}x</b> (max ${maxLev}x)`];
  lines.push(dist === null ? "This position cannot be liquidated by a price move." : `Liquidated by a ${pct(dist)} ${req.side > 0 ? "drop" : "rise"}.`);
  if (kinds.length === 0) lines.push("Trades around the clock, so only macro releases apply.");
  for (const kind of kinds) {
    const stats = await data.loadGapStats(req.symbol, kind);
    const n = stats.moves.length;
    if (n === 0) {
      lines.push(`No past ${NOUN[kind]} on record.`);
      continue;
    }
    const hits = hitsAtLeverage(adverseMoves(stats, req.side), lev, req.side, m);
    const safe = maxSurvivingLeverage(adverseMoves(stats, req.side), req.side, m, maxLev);
    const thin = n < MIN_SAMPLES_FOR_HIT_RATE ? " (few events, rough guide)" : "";
    const safeLine = safe === null ? `Even 1x would have been liquidated${thin}.` : `None would have at ${safe}x or less${thin}.`;
    lines.push(`${hits} of ${n} past ${NOUN[kind]} would have liquidated it. ${safeLine}`);
  }
  const next = (await data.loadCatalysts(req.symbol, 14, now)).sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt)).slice(0, 3);
  if (next.length) lines.push("", "<b>Next</b>", ...next.map((c) => `- ${escapeHtml(c.label)}, ${formatWhen(c.startsAt, now)}`));
  lines.push("", `${appUrl.replace(/\/+$/, "")}/m/${encodeURIComponent(req.symbol)}`);
  return lines.join("\n");
}
