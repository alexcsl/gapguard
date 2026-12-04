export const KALSHI_API_URL = "https://api.elections.kalshi.com/trade-api/v2";

/** Kalshi series that price the macro releases Gapguard tracks. */
export const MACRO_SERIES = [
  { series: "KXFEDDECISION", topic: "FOMC", ladder: false },
  { series: "KXCPI", topic: "CPI", ladder: true },
] as const;

export type MacroTopic = (typeof MACRO_SERIES)[number]["topic"];

interface KalshiMarket {
  ticker: string;
  yes_sub_title?: string;
  subtitle?: string;
  close_time: string;
  status: string;
  yes_bid_dollars?: string;
  yes_ask_dollars?: string;
  last_price_dollars?: string;
  volume_fp?: string;
  open_interest_fp?: string;
}

interface KalshiEvent {
  event_ticker: string;
  title: string;
  sub_title?: string;
  markets?: KalshiMarket[];
}

export interface MacroOutcome {
  label: string;
  probability: number;
}

export interface MacroOdds {
  topic: MacroTopic;
  eventTicker: string;
  title: string;
  closesAt: string;
  url: string;
  /** For mutually exclusive outcomes: sorted by probability. For a ladder ("Above x%"): in strike order. */
  outcomes: MacroOutcome[];
  ladder: boolean;
  /** Probability of the single most likely outcome; for a ladder, how far the median rung is from a coin flip. */
  consensus: number;
}

const num = (s: string | undefined) => (s === undefined || s === "" ? null : Number(s));

/** Mid of bid and ask when both are quoted, otherwise the last trade. */
export function impliedProbability(m: KalshiMarket): number | null {
  const bid = num(m.yes_bid_dollars);
  const ask = num(m.yes_ask_dollars);
  if (bid !== null && ask !== null && ask > 0 && ask >= bid) return (bid + ask) / 2;
  return num(m.last_price_dollars);
}

function strike(label: string): number {
  const match = label.match(/-?\d+(\.\d+)?/);
  return match ? Number(match[0]) : 0;
}

export function toMacroOdds(topic: MacroTopic, series: string, ladder: boolean, event: KalshiEvent): MacroOdds | null {
  const markets = (event.markets ?? []).filter((m) => m.status === "active" || m.status === "open");
  const outcomes = markets
    .map((m) => ({ label: m.yes_sub_title || m.subtitle || m.ticker, probability: impliedProbability(m) }))
    .filter((o): o is MacroOutcome => o.probability !== null);
  if (outcomes.length === 0) return null;
  if (ladder) outcomes.sort((a, b) => strike(a.label) - strike(b.label));
  else outcomes.sort((a, b) => b.probability - a.probability);
  const consensus = ladder
    ? Math.min(...outcomes.map((o) => Math.abs(o.probability - 0.5))) * 2
    : outcomes[0].probability;
  return {
    topic,
    eventTicker: event.event_ticker,
    title: event.sub_title ? `${event.title} (${event.sub_title})` : event.title,
    closesAt: markets.map((m) => m.close_time).sort()[0],
    url: `https://kalshi.com/markets/${series.toLowerCase()}`,
    outcomes,
    ladder,
    consensus,
  };
}

/** Rungs of an "Above x%" ladder nearest to a coin flip, which is where the release can surprise. */
export function pivotalRungs(odds: MacroOdds, count = 3): MacroOutcome[] {
  if (!odds.ladder) return odds.outcomes.slice(0, count);
  return [...odds.outcomes]
    .sort((a, b) => Math.abs(a.probability - 0.5) - Math.abs(b.probability - 0.5))
    .slice(0, count)
    .sort((a, b) => strike(a.label) - strike(b.label));
}

export async function loadMacroOdds(fetchFn: typeof fetch = fetch, now = Date.now()): Promise<MacroOdds[]> {
  const out: MacroOdds[] = [];
  await Promise.all(
    MACRO_SERIES.map(async ({ series, topic, ladder }) => {
      const res = await fetchFn(
        `${KALSHI_API_URL}/events?series_ticker=${series}&status=open&with_nested_markets=true&limit=10`,
        { headers: { accept: "application/json" } },
      );
      if (!res.ok) throw new Error(`Kalshi ${series} -> ${res.status}`);
      const body = (await res.json()) as { events?: KalshiEvent[] };
      const odds = (body.events ?? [])
        .map((e) => toMacroOdds(topic, series, ladder, e))
        .filter((o): o is MacroOdds => o !== null && Date.parse(o.closesAt) > now)
        .sort((a, b) => Date.parse(a.closesAt) - Date.parse(b.closesAt));
      if (odds[0]) out.push(odds[0]);
    }),
  );
  return out.sort((a, b) => Date.parse(a.closesAt) - Date.parse(b.closesAt));
}

/** Kalshi odds for a macro catalyst: same topic, market closing within two days before the release ends. */
export function oddsForCatalyst(all: MacroOdds[], label: string, endsAt: string): MacroOdds | null {
  const topic: MacroTopic | null = label.includes("FOMC") ? "FOMC" : label.includes("CPI") ? "CPI" : null;
  if (!topic) return null;
  const end = Date.parse(endsAt);
  return all.find((o) => o.topic === topic && Math.abs(Date.parse(o.closesAt) - end) <= 2 * 86_400_000) ?? null;
}

export interface MacroHedgeEstimate {
  topic: MacroTopic;
  eventTitle: string;
  contractLabel: string;
  side: "YES" | "NO";
  price: number;
  contracts: number;
  estimatedCostUsd: number;
  lossCoveredUsd: number;
  url: string;
}

/**
 * Estimates the Kalshi surprise contract stake that offsets lossAtLiqUsd if the release breaks consensus.
 * Estimate only; excludes exchange fees and book spread.
 */
export function macroHedgeEstimate(odds: MacroOdds, lossAtLiqUsd: number): MacroHedgeEstimate | null {
  if (!Number.isFinite(lossAtLiqUsd) || lossAtLiqUsd <= 0 || odds.outcomes.length === 0) return null;
  let contractLabel: string;
  let side: "YES" | "NO";
  let rawPrice: number;
  if (odds.ladder) {
    const rung = pivotalRungs(odds, 1)[0];
    if (!rung) return null;
    contractLabel = rung.label;
    if (rung.probability <= 0.5) {
      side = "YES";
      rawPrice = rung.probability;
    } else {
      side = "NO";
      rawPrice = 1 - rung.probability;
    }
  } else {
    const top = odds.outcomes[0];
    contractLabel = top.label;
    side = "NO";
    rawPrice = 1 - top.probability;
  }
  const price = Math.min(0.95, Math.max(0.02, rawPrice));
  const contracts = Math.ceil(lossAtLiqUsd / (1 - price));
  return {
    topic: odds.topic,
    eventTitle: odds.title,
    contractLabel,
    side,
    price,
    contracts,
    estimatedCostUsd: Math.round(contracts * price * 100) / 100,
    lossCoveredUsd: Math.round(lossAtLiqUsd * 100) / 100,
    url: odds.url,
  };
}
