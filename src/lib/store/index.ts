import Database from "better-sqlite3";
import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import type { RiskLevel, Subscription } from "../types";
import {
  DEFAULT_DATABASE_PATH,
  DEFAULT_LEAD_MINUTES,
  MAX_WALLETS_PER_CHAT,
  clampLead,
  type AlertKey,
  type AlertStore,
  type SentAlert,
} from "./types";

export * from "./types";

const SCHEMA = `
CREATE TABLE IF NOT EXISTS chats (
  chat_id TEXT PRIMARY KEY,
  lead_time_minutes INTEGER NOT NULL DEFAULT ${DEFAULT_LEAD_MINUTES},
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS subscriptions (
  chat_id TEXT NOT NULL,
  wallet TEXT NOT NULL,
  min_level TEXT NOT NULL DEFAULT 'watch',
  created_at TEXT NOT NULL,
  PRIMARY KEY (chat_id, wallet)
);
CREATE TABLE IF NOT EXISTS alerts_sent (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  chat_id TEXT NOT NULL,
  wallet TEXT NOT NULL,
  symbol TEXT NOT NULL,
  kind TEXT NOT NULL,
  starts_at TEXT NOT NULL,
  level TEXT NOT NULL,
  sent_at TEXT NOT NULL,
  UNIQUE (chat_id, wallet, symbol, kind, starts_at, level)
);
CREATE TABLE IF NOT EXISTS mutes (
  chat_id TEXT NOT NULL,
  wallet TEXT NOT NULL,
  symbol TEXT NOT NULL,
  kind TEXT NOT NULL,
  starts_at TEXT NOT NULL,
  expires_at TEXT,
  created_at TEXT NOT NULL,
  PRIMARY KEY (chat_id, wallet, symbol, kind, starts_at)
);
`;

interface SentRow {
  id: number;
  chat_id: string;
  wallet: string;
  symbol: string;
  kind: string;
  starts_at: string;
  level: RiskLevel;
  sent_at: string;
}

const toSent = (r: SentRow): SentAlert => ({
  id: r.id,
  chatId: r.chat_id,
  wallet: r.wallet,
  symbol: r.symbol,
  kind: r.kind,
  startsAt: r.starts_at,
  level: r.level,
  sentAt: r.sent_at,
});

export class Store {
  constructor(readonly db: Database.Database) {
    db.pragma("journal_mode = WAL");
    db.exec(SCHEMA);
  }

  close() {
    this.db.close();
  }

  private ensureChat(chatId: string, now: Date) {
    this.db
      .prepare("INSERT OR IGNORE INTO chats (chat_id, created_at) VALUES (?, ?)")
      .run(chatId, now.toISOString());
  }

  leadTime(chatId: string): number {
    const row = this.db.prepare("SELECT lead_time_minutes FROM chats WHERE chat_id = ?").get(chatId) as
      | { lead_time_minutes: number }
      | undefined;
    return row?.lead_time_minutes ?? DEFAULT_LEAD_MINUTES;
  }

  setLeadTime(chatId: string, minutes: number, now = new Date()): number {
    const lead = clampLead(minutes);
    this.ensureChat(chatId, now);
    this.db.prepare("UPDATE chats SET lead_time_minutes = ? WHERE chat_id = ?").run(lead, chatId);
    return lead;
  }

  /** Returns false when the chat already watches MAX_WALLETS_PER_CHAT other wallets. */
  subscribe(chatId: string, wallet: string, now = new Date()): boolean {
    const existing = this.walletsFor(chatId);
    if (existing.includes(wallet)) return true;
    if (existing.length >= MAX_WALLETS_PER_CHAT) return false;
    this.ensureChat(chatId, now);
    this.db
      .prepare("INSERT INTO subscriptions (chat_id, wallet, created_at) VALUES (?, ?, ?)")
      .run(chatId, wallet, now.toISOString());
    return true;
  }

  unsubscribe(chatId: string, wallet: string): boolean {
    return this.db.prepare("DELETE FROM subscriptions WHERE chat_id = ? AND wallet = ?").run(chatId, wallet).changes > 0;
  }

  walletsFor(chatId: string): string[] {
    const rows = this.db
      .prepare("SELECT wallet FROM subscriptions WHERE chat_id = ? ORDER BY created_at, wallet")
      .all(chatId) as { wallet: string }[];
    return rows.map((r) => r.wallet);
  }

  subscriptions(): Subscription[] {
    const rows = this.db
      .prepare(
        `SELECT s.chat_id, s.wallet, s.min_level, COALESCE(c.lead_time_minutes, ${DEFAULT_LEAD_MINUTES}) AS lead
         FROM subscriptions s LEFT JOIN chats c ON c.chat_id = s.chat_id
         ORDER BY s.wallet, s.chat_id`,
      )
      .all() as { chat_id: string; wallet: string; min_level: RiskLevel; lead: number }[];
    return rows.map((r) => ({
      wallet: r.wallet,
      telegramChatId: r.chat_id,
      leadTimeMinutes: r.lead,
      minLevel: r.min_level,
    }));
  }

  recordAlert(key: AlertKey, level: RiskLevel, now = new Date()): number {
    const res = this.db
      .prepare(
        `INSERT INTO alerts_sent (chat_id, wallet, symbol, kind, starts_at, level, sent_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (chat_id, wallet, symbol, kind, starts_at, level) DO UPDATE SET sent_at = excluded.sent_at`,
      )
      .run(key.chatId, key.wallet, key.symbol, key.kind, key.startsAt, level, now.toISOString());
    const row = this.db
      .prepare(
        "SELECT id FROM alerts_sent WHERE chat_id = ? AND wallet = ? AND symbol = ? AND kind = ? AND starts_at = ? AND level = ?",
      )
      .get(key.chatId, key.wallet, key.symbol, key.kind, key.startsAt, level) as { id: number } | undefined;
    return row?.id ?? Number(res.lastInsertRowid);
  }

  deleteAlert(id: number) {
    this.db.prepare("DELETE FROM alerts_sent WHERE id = ?").run(id);
  }

  alertById(id: number): SentAlert | null {
    const row = this.db.prepare("SELECT * FROM alerts_sent WHERE id = ?").get(id) as SentRow | undefined;
    return row ? toSent(row) : null;
  }

  sentFor(key: AlertKey): SentAlert[] {
    const rows = this.db
      .prepare(
        `SELECT * FROM alerts_sent
         WHERE chat_id = ? AND wallet = ? AND symbol = ? AND kind = ? AND starts_at = ?
         ORDER BY sent_at DESC`,
      )
      .all(key.chatId, key.wallet, key.symbol, key.kind, key.startsAt) as SentRow[];
    return rows.map(toSent);
  }

  mute(key: AlertKey, expiresAt: Date | null = null, now = new Date()) {
    this.db
      .prepare(
        `INSERT INTO mutes (chat_id, wallet, symbol, kind, starts_at, expires_at, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (chat_id, wallet, symbol, kind, starts_at) DO UPDATE SET expires_at = excluded.expires_at`,
      )
      .run(key.chatId, key.wallet, key.symbol, key.kind, key.startsAt, expiresAt?.toISOString() ?? null, now.toISOString());
  }

  isMuted(key: AlertKey, now = new Date()): boolean {
    const row = this.db
      .prepare(
        "SELECT expires_at FROM mutes WHERE chat_id = ? AND wallet = ? AND symbol = ? AND kind = ? AND starts_at = ?",
      )
      .get(key.chatId, key.wallet, key.symbol, key.kind, key.startsAt) as { expires_at: string | null } | undefined;
    if (!row) return false;
    return row.expires_at === null || Date.parse(row.expires_at) > now.getTime();
  }
}

export function openStore(path = process.env.DATABASE_PATH || DEFAULT_DATABASE_PATH): Store {
  if (path !== ":memory:") mkdirSync(dirname(resolve(path)), { recursive: true });
  return new Store(new Database(path));
}

/** Async view of the SQLite store, matching the Redis store used on serverless. */
export function asyncStore(store: Store): AlertStore {
  return {
    leadTime: async (chatId) => store.leadTime(chatId),
    setLeadTime: async (chatId, minutes, now) => store.setLeadTime(chatId, minutes, now),
    subscribe: async (chatId, wallet, now) => store.subscribe(chatId, wallet, now),
    unsubscribe: async (chatId, wallet) => store.unsubscribe(chatId, wallet),
    walletsFor: async (chatId) => store.walletsFor(chatId),
    subscriptions: async () => store.subscriptions(),
    recordAlert: async (key, level, now) => store.recordAlert(key, level, now),
    deleteAlert: async (id) => store.deleteAlert(id),
    alertById: async (id) => store.alertById(id),
    mute: async (key, expiresAt, now) => store.mute(key, expiresAt, now),
    ledger: async () => ({ sentFor: (k) => store.sentFor(k), isMuted: (k, now) => store.isMuted(k, now) }),
  };
}
