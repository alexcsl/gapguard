import type { RiskLevel, Subscription } from "../types";

export const DEFAULT_DATABASE_PATH = "./data/gapguard.db";
export const DEFAULT_LEAD_MINUTES = 120;
export const MIN_LEAD_MINUTES = 15;
export const MAX_LEAD_MINUTES = 2880;
export const MAX_WALLETS_PER_CHAT = 3;

export interface AlertKey {
  chatId: string;
  wallet: string;
  symbol: string;
  kind: string;
  startsAt: string;
}

export interface SentAlert extends AlertKey {
  id: number;
  level: RiskLevel;
  sentAt: string;
}

/** Read-only view of what was already sent or muted, used to decide whether to alert again. */
export interface Ledger {
  sentFor(key: AlertKey): { level: RiskLevel; sentAt: string }[];
  isMuted(key: AlertKey, now: Date): boolean;
}

/** Storage used by the bot and alert runner; SQLite for a long-running worker, Redis for serverless. */
export interface AlertStore {
  leadTime(chatId: string): Promise<number>;
  setLeadTime(chatId: string, minutes: number, now?: Date): Promise<number>;
  /** Resolves false when the chat already watches MAX_WALLETS_PER_CHAT other wallets. */
  subscribe(chatId: string, wallet: string, now?: Date): Promise<boolean>;
  unsubscribe(chatId: string, wallet: string): Promise<boolean>;
  walletsFor(chatId: string): Promise<string[]>;
  subscriptions(): Promise<Subscription[]>;
  recordAlert(key: AlertKey, level: RiskLevel, now?: Date): Promise<number>;
  deleteAlert(id: number): Promise<void>;
  alertById(id: number): Promise<SentAlert | null>;
  mute(key: AlertKey, expiresAt?: Date | null, now?: Date): Promise<void>;
  /** Snapshot of sent alerts and mutes for one chat and wallet. */
  ledger(chatId: string, wallet: string): Promise<Ledger>;
}

export function clampLead(minutes: number): number {
  return Math.min(MAX_LEAD_MINUTES, Math.max(MIN_LEAD_MINUTES, Math.round(minutes)));
}
