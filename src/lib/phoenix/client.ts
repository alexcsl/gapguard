import type { PhoenixCalendar } from "./calendar";

export const DEFAULT_API_URL = "https://perp-api.phoenix.trade";
export const NASDAQ_API_URL = "https://api.nasdaq.com/api";

export const TTL_SHORT = 5 * 60_000;
export const TTL_LONG = 6 * 3_600_000;

export type FetchFn = typeof fetch;

export interface TokenAmount {
  value: number;
  decimals: number;
  ui: string;
}

export interface MarketConfig {
  symbol: string;
  baseLotsDecimals: number;
  leverageTiers: { maxLeverage: number }[];
  riskFactors?: { maintenanceBps?: number };
  metadata?: {
    assetClass?: string | null;
    classifications?: string[];
    earningsDatesV2?: { date: string; time: "amc" | "bmo" | null }[];
    calendar?: { id: string; calendarUri: string } | null;
  };
}

export interface MarketStats {
  symbol: string;
  mark_price: number;
  open_interest?: number;
  day_volume_usd?: number;
  prev_day_mark_price?: number;
}

export interface PositionMargin {
  positionValue?: TokenAmount;
  maintenanceMargin?: TokenAmount;
  liquidationPrice?: TokenAmount;
}

export interface RawPosition {
  symbol: string;
  basePositionLots: string;
  entryPriceUsd: string;
}

export interface RawSubaccount {
  subaccountIndex: number;
  collateral: string;
  positions?: RawPosition[];
  margin?: { positions?: Record<string, PositionMargin> } | null;
}

export interface TraderStateResponse {
  authority: string;
  snapshot: { subaccounts: RawSubaccount[] };
}

export interface CandleBar {
  time: number;
  markOpen: number;
  markHigh: number;
  markLow: number;
  markClose: number;
}

interface CandlesPage {
  bars?: CandleBar[];
  page?: { hasMore?: boolean; nextCursor?: string | null };
}

const QUOTE_DECIMALS = 6;
const HISTORY_START_MS = Date.parse("2026-01-01T00:00:00Z");
const MAX_CANDLE_PAGES = 40;
const MAX_RETRIES = 4;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const BROWSER_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36";

export const quoteToUsd = (lots: string | number) => Number(lots) / 10 ** QUOTE_DECIMALS;

export class TtlCache {
  private entries = new Map<string, { expires: number; value: Promise<unknown> }>();

  get<T>(key: string, ttlMs: number, load: () => Promise<T>): Promise<T> {
    const now = Date.now();
    const hit = this.entries.get(key);
    if (hit && hit.expires > now) return hit.value as Promise<T>;
    const value = load();
    this.entries.set(key, { expires: now + ttlMs, value });
    value.catch(() => this.entries.delete(key));
    return value;
  }

  clear() {
    this.entries.clear();
  }
}

export class PhoenixHttp {
  readonly cache = new TtlCache();

  constructor(
    private readonly apiUrl: string,
    private readonly fetchFn: FetchFn,
  ) {}

  async json<T>(url: string, init?: RequestInit): Promise<T> {
    for (let attempt = 0; ; attempt++) {
      const res = await this.fetchFn(url, init);
      if (res.status === 429 && attempt < MAX_RETRIES) {
        const retryAfter = Number(res.headers.get("retry-after"));
        await sleep(retryAfter > 0 ? retryAfter * 1000 : 500 * 2 ** attempt);
        continue;
      }
      if (!res.ok) throw new Error(`GET ${url} -> ${res.status}`);
      return (await res.json()) as T;
    }
  }

  markets(): Promise<MarketConfig[]> {
    return this.cache.get("markets", TTL_LONG, () => this.json(`${this.apiUrl}/v1/view/exchange/markets`));
  }

  async market(symbol: string): Promise<MarketConfig> {
    const m = (await this.markets()).find((x) => x.symbol === symbol);
    if (!m) throw new Error(`Unknown Phoenix market ${symbol}`);
    return m;
  }

  async statsLatest(): Promise<MarketStats[]> {
    const res = await this.cache.get("stats", TTL_SHORT, () =>
      this.json<{ markets: MarketStats[] }>(`${this.apiUrl}/v1/markets/stats/latest`),
    );
    return res.markets;
  }

  async markPrices(): Promise<Map<string, number>> {
    return new Map((await this.statsLatest()).map((s) => [s.symbol, s.mark_price]));
  }

  traderState(wallet: string): Promise<TraderStateResponse> {
    return this.cache.get(`trader:${wallet}`, TTL_SHORT, () =>
      this.json(`${this.apiUrl}/v1/trader/state/${encodeURIComponent(wallet)}`),
    );
  }

  calendar(uri: string): Promise<PhoenixCalendar> {
    return this.cache.get(`calendar:${uri}`, TTL_LONG, () => this.json(uri));
  }

  async marketCalendar(market: MarketConfig): Promise<PhoenixCalendar | null> {
    const uri = market.metadata?.calendar?.calendarUri;
    return uri ? this.calendar(uri) : null;
  }

  /** All 1h bars from HISTORY_START_MS to now, following candles_v2 cursors. */
  hourlyHistory(symbol: string, toMs = Date.now()): Promise<CandleBar[]> {
    return this.cache.get(`candles:${symbol}`, TTL_LONG, async () => {
      const base = `${this.apiUrl}/v1/candles_v2/${encodeURIComponent(symbol)}`;
      let url: string | null = `${base}?timeframe=1h&from=${HISTORY_START_MS}&to=${toMs}&limit=10000`;
      const bars: CandleBar[] = [];
      for (let i = 0; url && i < MAX_CANDLE_PAGES; i++) {
        const page: CandlesPage = await this.json<CandlesPage>(url);
        bars.push(...(page.bars ?? []));
        const cursor = page.page?.hasMore ? page.page.nextCursor : null;
        url = cursor ? `${base}?cursor=${encodeURIComponent(cursor)}` : null;
      }
      const byTime = new Map(bars.map((b) => [b.time, b]));
      return [...byTime.values()].sort((a, b) => a.time - b.time);
    });
  }

  /** 5m bars for one short range, used where an event starts inside an hour. */
  fiveMinuteBars(symbol: string, fromMs: number, toMs: number): Promise<CandleBar[]> {
    return this.cache.get(`candles5m:${symbol}:${fromMs}:${toMs}`, TTL_LONG, async () => {
      const url = `${this.apiUrl}/v1/candles_v2/${encodeURIComponent(symbol)}?timeframe=5m&from=${fromMs}&to=${toMs}&limit=1000`;
      const page = await this.json<CandlesPage>(url);
      return [...(page.bars ?? [])].sort((x, y) => x.time - y.time);
    });
  }

  nasdaq<T>(path: string): Promise<T> {
    return this.cache.get(`nasdaq:${path}`, TTL_LONG, () =>
      this.json<T>(`${NASDAQ_API_URL}${path}`, { headers: { "User-Agent": BROWSER_UA, Accept: "application/json" } }),
    );
  }
}

export const tokenAmount = (t: TokenAmount | undefined): number | null => (t ? Number(t.ui) : null);
