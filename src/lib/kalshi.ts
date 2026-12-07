export const KALSHI_API_URL = "https://api.elections.kalshi.com/trade-api/v2";
export const KALSHI_TIMEOUT_MS = 10_000;
export const CONTESTED_BELOW = 0.8;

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
  /** Best YES bid and ask in dollars, when quoted. */
  yesBid: number | null;
  yesAsk: number | null;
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

/** Quotes wider than this are an empty or stale book, not a price. */
export const MAX_SPREAD = 0.1;

/** Mid of a tight two-sided quote. A wide or one-sided book has no usable price, so stale last trades are ignored. */
export function impliedProbability(m: KalshiMarket): number | null {
  const bid = num(m.yes_bid_dollars);
  const ask = num(m.yes_ask_dollars);
  if (bid === null || ask === null || !(ask > 0) || ask < bid || ask - bid > MAX_SPREAD) return null;
  return (bid + ask) / 2;
}

function strike(label: string): number {
  const match = label.match(/-?\d+(\.\d+)?/);
  return match ? Number(match[0]) : 0;
}

export function toMacroOdds(topic: MacroTopic, series: string, ladder: boolean, event: KalshiEvent): MacroOdds | null {
  const markets = (event.markets ?? []).filter((m) => m.status === "active" || m.status === "open");
  const outcomes = markets
    .map((m) => ({
      label: m.yes_sub_title || m.subtitle || m.ticker,
      probability: impliedProbability(m),
      yesBid: num(m.yes_bid_dollars),
      yesAsk: num(m.yes_ask_dollars),
    }))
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

export async function loadMacroOdds(
  fetchFn: typeof fetch = fetch,
  now = Date.now(),
  timeoutMs = KALSHI_TIMEOUT_MS,
): Promise<MacroOdds[]> {
  const out: MacroOdds[] = [];
  await Promise.all(
    MACRO_SERIES.map(async ({ series, topic, ladder }) => {
      const res = await fetchFn(
        `${KALSHI_API_URL}/events?series_ticker=${series}&status=open&with_nested_markets=true&limit=10`,
        { headers: { accept: "application/json" }, signal: AbortSignal.timeout(timeoutMs) },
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
export function oddsForCatalyst(all: readonly MacroOdds[], label: string, endsAt: string): MacroOdds | null {
  const topic: MacroTopic | null = label.includes("FOMC") ? "FOMC" : label.includes("CPI") ? "CPI" : null;
  if (!topic) return null;
  const end = Date.parse(endsAt);
  return all.find((o) => o.topic === topic && Math.abs(Date.parse(o.closesAt) - end) <= 2 * 86_400_000) ?? null;
}

export interface MacroHedgeEstimate {
  topic: MacroTopic;
  eventTitle: string;
  /** The outcome(s) bought. Several labels mean a basket of mutually exclusive outcomes that pays if any resolves. */
  contractLabel: string;
  side: "YES" | "NO";
  /** The surprise this hedge pays on, e.g. "hawkish" for a long before FOMC. */
  pays: "hawkish" | "dovish" | "hot" | "cool";
  /** Cost per contract (or per basket) at the ask, in dollars. */
  price: number;
  contracts: number;
  estimatedCostUsd: number;
  /** Payout if the hedged outcome resolves, net of the premium. */
  lossCoveredUsd: number;
  url: string;
}

export const MIN_HEDGE_PRICE = 0.05;
const MAX_HEDGE_PRICE = 0.9;

/** Fed stance of an outcome label: +1 per 25bp hike, -1 per 25bp cut, one extra step for "more than". */
export function fedStance(label: string): number | null {
  const l = label.toLowerCase();
  if (/maintain|hold|unchanged|no change/.test(l)) return 0;
  const dir = /hike|raise|increase/.test(l) ? 1 : /cut|lower|decrease/.test(l) ? -1 : 0;
  if (dir === 0) return null;
  const bps = Number(l.match(/(\d+)\s*bps?/)?.[1] ?? 25);
  return dir * (bps / 25 + (l.includes(">") ? 1 : 0));
}

function size(
  odds: MacroOdds,
  contractLabel: string,
  side: "YES" | "NO",
  pays: MacroHedgeEstimate["pays"],
  price: number,
  loss: number,
): MacroHedgeEstimate | null {
  if (!(price >= MIN_HEDGE_PRICE) || price >= MAX_HEDGE_PRICE) return null;
  const contracts = Math.ceil(loss / (1 - price));
  return {
    topic: odds.topic,
    eventTitle: odds.title,
    contractLabel,
    side,
    pays,
    price,
    contracts,
    estimatedCostUsd: Math.round(contracts * price * 100) / 100,
    lossCoveredUsd: Math.round(loss * 100) / 100,
    url: odds.url,
  };
}

/**
 * Sizes a Kalshi position that pays lossAtLiqUsd (net of premium) if the release surprises against this side.
 * Assumes the usual risk-asset reaction: a hawkish Fed or hot CPI hurts longs, the reverse hurts shorts.
 * Priced at the ask; excludes exchange fees. A consensus print can still move the perp, so this is partial cover.
 */
export function macroHedgeEstimate(odds: MacroOdds, lossAtLiqUsd: number, positionSide: 1 | -1 = 1): MacroHedgeEstimate | null {
  if (!Number.isFinite(lossAtLiqUsd) || lossAtLiqUsd <= 0 || odds.outcomes.length === 0) return null;
  const long = positionSide > 0;

  if (odds.ladder) {
    // "Above x%": a long fears a hot print (YES on a rung the market thinks unlikely),
    // a short fears a cool one (NO on a rung the market thinks likely).
    const candidates = odds.outcomes.filter((o) => {
      if (!(long ? o.probability < 0.5 : o.probability > 0.5)) return false;
      if (o.yesBid === null || !(o.yesBid > 0)) return false;
      const p = long ? o.yesAsk : 1 - o.yesBid;
      return p !== null && p >= MIN_HEDGE_PRICE && p < MAX_HEDGE_PRICE;
    });
    const rung = [...candidates].sort((a, b) => Math.abs(a.probability - 0.5) - Math.abs(b.probability - 0.5))[0];
    if (!rung) return null;
    const price = long ? (rung.yesAsk as number) : 1 - (rung.yesBid as number);
    return size(odds, rung.label, long ? "YES" : "NO", long ? "hot" : "cool", price, lossAtLiqUsd);
  }

  const consensus = odds.outcomes[0];
  const center = fedStance(consensus.label);
  if (center === null) return null;
  const basket = odds.outcomes.filter((o) => {
    const s = fedStance(o.label);
    return (
      s !== null &&
      (long ? s > center : s < center) &&
      typeof o.yesBid === "number" &&
      o.yesBid > 0 &&
      typeof o.yesAsk === "number" &&
      o.yesAsk >= MIN_HEDGE_PRICE
    );
  });
  if (basket.length === 0) return null;
  const price = basket.reduce((sum, o) => sum + (o.yesAsk as number), 0);
  return size(odds, basket.map((o) => o.label).join(" or "), "YES", long ? "hawkish" : "dovish", price, lossAtLiqUsd);
}

export interface MacroRiskCandidate {
  catalyst: { kind: string; label: string; startsAt: string; endsAt: string };
  level: string;
  distanceToLiq: number | null;
}

export function pickMacroHedge(
  assessments: readonly MacroRiskCandidate[],
  odds: readonly MacroOdds[] | null,
  notionalUsd: number,
  positionSide: 1 | -1,
  contestedBelow = CONTESTED_BELOW,
): MacroHedgeEstimate | null {
  if (!odds || odds.length === 0 || !(notionalUsd > 0)) return null;
  const risky = assessments
    .filter((a): a is MacroRiskCandidate & { distanceToLiq: number } =>
      a.catalyst.kind === "macro" && a.level !== "safe" && a.distanceToLiq !== null,
    )
    .sort((a, b) => Date.parse(a.catalyst.startsAt) - Date.parse(b.catalyst.startsAt));

  let fallback: MacroHedgeEstimate | null = null;
  for (const a of risky) {
    const macroOdds = oddsForCatalyst(odds, a.catalyst.label, a.catalyst.endsAt);
    if (!macroOdds) continue;
    const hedge = macroHedgeEstimate(macroOdds, notionalUsd * a.distanceToLiq, positionSide);
    if (!hedge) continue;
    if (macroOdds.consensus < contestedBelow) return hedge;
    fallback ??= hedge;
  }
  return fallback;
}