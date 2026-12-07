import type { PhoenixCalendar } from "./calendar";

export const DEFAULT_API_URL = "https://perp-api.phoenix.trade";
export const NASDAQ_API_URL = "https://api.nasdaq.com/api";

export const TTL_TRADER = 2_000;
export const TTL_MARKS = 30_000;
export const TTL_SHORT = TTL_MARKS;
export const TTL_LONG = 6 * 3_600_000;

export const PHOENIX_TIMEOUT_MS = 15_000;
export const NASDAQ_TIMEOUT_MS = 8_000;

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
    value.catch(() => {
      if (this.entries.get(key)?.value === value) this.entries.delete(key);
    });
    return value;
  }

  clear() {
    this.entries.clear();
  }
}

/** Token bucket: a short burst, then one request per refill. Steady pacing gets more through Phoenix than retrying 429s. */
export class Pacer {
  private tokens: number;
  private last = Date.now();

  constructor(
    private readonly refillMs: number,
    private readonly burst = 1,
  ) {
    this.tokens = burst;
  }

  async wait(): Promise<void> {
    for (;;) {
      const now = Date.now();
      this.tokens = Math.min(this.burst, this.tokens + (now - this.last) / this.refillMs);
      this.last = now;
      if (this.tokens >= 1) {
        this.tokens -= 1;
        return;
      }
      await sleep((1 - this.tokens) * this.refillMs);
    }
  }
}

/** One bucket per process for every Phoenix API caller. Phoenix sustains about 60 requests a minute with a small burst. */
export const PHOENIX_PACER = new Pacer(1_100, 8);

export class PhoenixHttp {
  readonly cache = new TtlCache();

  constructor(
    private readonly apiUrl: string,
    private readonly fetchFn: FetchFn,
    private readonly pacer?: Pacer,
  ) {}

  async json<T>(url: string, init?: RequestInit, timeoutMs?: number): Promise<T> {
    const ms = timeoutMs ?? (url.startsWith(NASDAQ_API_URL) ? NASDAQ_TIMEOUT_MS : PHOENIX_TIMEOUT_MS);
    for (let attempt = 0; ; attempt++) {
      if (this.pacer && url.startsWith(this.apiUrl)) await this.pacer.wait();
      const timeoutSignal = AbortSignal.timeout(ms);
      const signal = init?.signal ? AbortSignal.any([init.signal, timeoutSignal]) : timeoutSignal;
      const res = await this.fetchFn(url, { ...init, signal });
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
    const res = await this.cache.get("stats", TTL_MARKS, () =>
      this.json<{ markets: MarketStats[] }>(`${this.apiUrl}/v1/markets/stats/latest`),
    );
    return res.markets;
  }

  async markPrices(): Promise<Map<string, number>> {
    return new Map((await this.statsLatest()).map((s) => [s.symbol, s.mark_price]));
  }

  traderState(wallet: string): Promise<TraderStateResponse> {
    return this.cache.get(`trader:${wallet}`, TTL_TRADER, () =>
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
    return this.history(symbol, "1h", toMs);
  }

  /** 30m bars, so a release at half past the hour (CPI at 8:30 ET) starts exactly on a bar boundary. */
  halfHourHistory(symbol: string, toMs = Date.now()): Promise<CandleBar[]> {
    return this.history(symbol, "30m", toMs);
  }

  private history(symbol: string, timeframe: "1h" | "30m", toMs: number): Promise<CandleBar[]> {
    const key = timeframe === "1h" ? `candles:${symbol}` : `candles${timeframe}:${symbol}`;
    return this.cache.get(key, TTL_LONG, async () => {
      const base = `${this.apiUrl}/v1/candles_v2/${encodeURIComponent(symbol)}`;
      let url: string | null = `${base}?timeframe=${timeframe}&from=${HISTORY_START_MS}&to=${toMs}&limit=10000`;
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

  nasdaq<T>(path: string): Promise<T> {
    return this.cache.get(`nasdaq:${path}`, TTL_LONG, () =>
      this.json<T>(
        `${NASDAQ_API_URL}${path}`,
        { headers: { "User-Agent": BROWSER_UA, Accept: "application/json" } },
        NASDAQ_TIMEOUT_MS,
      ),
    );
  }
}

export const tokenAmount = (t: TokenAmount | undefined): number | null => (t ? Number(t.ui) : null);
