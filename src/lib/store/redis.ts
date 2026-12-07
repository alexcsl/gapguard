import type { RiskLevel, Subscription } from "../types";
import {
  DEFAULT_LEAD_MINUTES,
  MAX_WALLETS_PER_CHAT,
  clampLead,
  type AlertKey,
  type AlertStore,
  type Ledger,
  type SentAlert,
} from "./types";

type Command = (string | number)[];
type FetchFn = typeof fetch;

const ALERT_TTL_SECONDS = 60 * 86_400;
const P = "gg:";
export const REDIS_TIMEOUT_MS = 5_000;

export interface RedisConfig {
  url: string;
  token: string;
  fetch?: FetchFn;
  timeoutMs?: number;
}

/** Upstash REST credentials as set by the Vercel Marketplace integration, or Upstash's own names. */
export function redisConfigFromEnv(env: Record<string, string | undefined> = process.env): RedisConfig | null {
  const url = env.KV_REST_API_URL || env.UPSTASH_REDIS_REST_URL;
  const token = env.KV_REST_API_TOKEN || env.UPSTASH_REDIS_REST_TOKEN;
  return url && token ? { url: url.replace(/\/+$/, ""), token } : null;
}

const k = {
  chats: () => `${P}chats`,
  lead: (chat: string) => `${P}lead:${chat}`,
  wallets: (chat: string) => `${P}wallets:${chat}`,
  seq: () => `${P}alert:seq`,
  alert: (id: number) => `${P}alert:${id}`,
  sent: (chat: string, wallet: string) => `${P}sent:${chat}:${wallet}`,
  mutes: (chat: string, wallet: string) => `${P}mutes:${chat}:${wallet}`,
  traders: () => `${P}traders`,
  json: (name: string) => `${P}json:${name}`,
  count: (name: string) => `${P}count:${name}`,
  set: (name: string) => `${P}set:${name}`,
};

const eventField = (key: AlertKey) => `${key.symbol}|${key.kind}|${key.startsAt}`;
const sentField = (key: AlertKey, level: RiskLevel) => `${eventField(key)}|${level}`;

function pairs(flat: string[] | null): [string, string][] {
  const out: [string, string][] = [];
  for (let i = 0; flat && i + 1 < flat.length; i += 2) out.push([flat[i], flat[i + 1]]);
  return out;
}

interface SentEntry {
  id: number;
  level: RiskLevel;
  sentAt: string;
}

export class RedisStore implements AlertStore {
  private readonly fetchFn: FetchFn;

  constructor(private readonly cfg: RedisConfig) {
    this.fetchFn = cfg.fetch ?? fetch;
  }

  private async post<T>(path: string, body: unknown): Promise<T> {
    const res = await this.fetchFn(`${this.cfg.url}${path}`, {
      method: "POST",
      headers: { authorization: `Bearer ${this.cfg.token}`, "content-type": "application/json" },
      body: JSON.stringify(body),
      cache: "no-store",
      signal: AbortSignal.timeout(this.cfg.timeoutMs ?? REDIS_TIMEOUT_MS),
    });
    if (!res.ok) throw new Error(`Redis ${path || "/"} -> ${res.status}`);
    return (await res.json()) as T;
  }

  async cmd<T = unknown>(...command: Command): Promise<T> {
    const r = await this.post<{ result?: T; error?: string }>("", command);
    if (r.error) throw new Error(`Redis ${command[0]}: ${r.error}`);
    return r.result as T;
  }

  async pipeline(commands: Command[]): Promise<unknown[]> {
    if (commands.length === 0) return [];
    const rows = await this.post<{ result?: unknown; error?: string }[]>("/pipeline", commands);
    return rows.map((r, i) => {
      if (r.error) throw new Error(`Redis ${commands[i][0]}: ${r.error}`);
      return r.result;
    });
  }

  async leadTime(chatId: string): Promise<number> {
    const v = await this.cmd<string | null>("GET", k.lead(chatId));
    return v === null ? DEFAULT_LEAD_MINUTES : Number(v);
  }

  async setLeadTime(chatId: string, minutes: number): Promise<number> {
    const lead = clampLead(minutes);
    await this.cmd("SET", k.lead(chatId), lead);
    return lead;
  }

  async walletsFor(chatId: string): Promise<string[]> {
    return (await this.cmd<string[]>("ZRANGE", k.wallets(chatId), 0, -1)) ?? [];
  }

  async subscribe(chatId: string, wallet: string, now = new Date()): Promise<boolean> {
    const existing = await this.walletsFor(chatId);
    if (existing.includes(wallet)) return true;
    if (existing.length >= MAX_WALLETS_PER_CHAT) return false;
    await this.pipeline([
      ["ZADD", k.wallets(chatId), now.getTime(), wallet],
      ["SADD", k.chats(), chatId],
    ]);
    return true;
  }

  async unsubscribe(chatId: string, wallet: string): Promise<boolean> {
    return (await this.cmd<number>("ZREM", k.wallets(chatId), wallet)) > 0;
  }

  async subscriptions(): Promise<Subscription[]> {
    const chats = ((await this.cmd<string[]>("SMEMBERS", k.chats())) ?? []).sort();
    const rows = await this.pipeline(chats.flatMap((c): Command[] => [["ZRANGE", k.wallets(c), 0, -1], ["GET", k.lead(c)]]));
    const subs: Subscription[] = [];
    chats.forEach((chatId, i) => {
      const wallets = (rows[2 * i] as string[] | null) ?? [];
      const lead = rows[2 * i + 1] as string | null;
      for (const wallet of wallets) {
        subs.push({
          wallet,
          telegramChatId: chatId,
          leadTimeMinutes: lead === null ? DEFAULT_LEAD_MINUTES : Number(lead),
          minLevel: "watch",
        });
      }
    });
    return subs.sort((a, b) => a.wallet.localeCompare(b.wallet) || a.telegramChatId.localeCompare(b.telegramChatId));
  }

  async recordAlert(key: AlertKey, level: RiskLevel, now = new Date()): Promise<number> {
    const hash = k.sent(key.chatId, key.wallet);
    const field = sentField(key, level);
    const existing = await this.cmd<string | null>("HGET", hash, field);
    const id = existing ? (JSON.parse(existing) as SentEntry).id : await this.cmd<number>("INCR", k.seq());
    const sentAt = now.toISOString();
    const alert: SentAlert = { ...key, id, level, sentAt };
    await this.pipeline([
      ["HSET", hash, field, JSON.stringify({ id, level, sentAt } satisfies SentEntry)],
      ["EXPIRE", hash, ALERT_TTL_SECONDS],
      ["SET", k.alert(id), JSON.stringify(alert), "EX", ALERT_TTL_SECONDS],
    ]);
    return id;
  }

  async alertById(id: number): Promise<SentAlert | null> {
    const raw = await this.cmd<string | null>("GET", k.alert(id));
    return raw ? (JSON.parse(raw) as SentAlert) : null;
  }

  async deleteAlert(id: number): Promise<void> {
    const alert = await this.alertById(id);
    if (!alert) return;
    await this.pipeline([
      ["HDEL", k.sent(alert.chatId, alert.wallet), sentField(alert, alert.level)],
      ["DEL", k.alert(id)],
    ]);
  }

  async mute(key: AlertKey, expiresAt: Date | null = null): Promise<void> {
    const hash = k.mutes(key.chatId, key.wallet);
    await this.pipeline([
      ["HSET", hash, eventField(key), expiresAt?.toISOString() ?? ""],
      ["EXPIRE", hash, ALERT_TTL_SECONDS],
    ]);
  }

  async ledger(chatId: string, wallet: string): Promise<Ledger> {
    const [sentRaw, mutesRaw] = (await this.pipeline([
      ["HGETALL", k.sent(chatId, wallet)],
      ["HGETALL", k.mutes(chatId, wallet)],
    ])) as [string[] | null, string[] | null];
    const sent = new Map<string, SentEntry[]>();
    for (const [field, value] of pairs(sentRaw)) {
      const event = field.slice(0, field.lastIndexOf("|"));
      sent.set(event, [...(sent.get(event) ?? []), JSON.parse(value) as SentEntry]);
    }
    const mutes = new Map(pairs(mutesRaw));
    return {
      sentFor: (key) => [...(sent.get(eventField(key)) ?? [])].sort((a, b) => b.sentAt.localeCompare(a.sentAt)),
      isMuted: (key, now) => {
        const expires = mutes.get(eventField(key));
        if (expires === undefined) return false;
        return expires === "" || Date.parse(expires) > now.getTime();
      },
    };
  }

  async addTraders(wallets: string[]): Promise<number> {
    if (wallets.length === 0) return 0;
    return this.cmd<number>("SADD", k.traders(), ...wallets);
  }

  async traders(): Promise<string[]> {
    return (await this.cmd<string[]>("SMEMBERS", k.traders())) ?? [];
  }

  async setJson(name: string, value: unknown): Promise<void> {
    await this.cmd("SET", k.json(name), JSON.stringify(value));
  }

  async getJson<T>(name: string): Promise<T | null> {
    const raw = await this.cmd<string | null>("GET", k.json(name));
    return raw ? (JSON.parse(raw) as T) : null;
  }

  async addToSet(name: string, ...members: string[]): Promise<number> {
    if (members.length === 0) return 0;
    return this.cmd<number>("SADD", k.set(name), ...members);
  }

  async setMembers(name: string): Promise<string[]> {
    return (await this.cmd<string[]>("SMEMBERS", k.set(name))) ?? [];
  }

  async getJsonMany<T>(names: string[]): Promise<(T | null)[]> {
    const rows = await this.pipeline(names.map((n): Command => ["GET", k.json(n)]));
    return rows.map((raw) => (raw ? (JSON.parse(raw as string) as T) : null));
  }

  async incr(name: string): Promise<number> {
    return this.cmd<number>("INCR", k.count(name));
  }

  async counts(names: readonly string[]): Promise<Record<string, number>> {
    const rows = await this.pipeline(names.map((n): Command => ["GET", k.count(n)]));
    return Object.fromEntries(names.map((n, i) => [n, Number(rows[i] ?? 0)]));
  }
}
