import { Api, type Bot } from "grammy";
import { createBot, type Log } from "@/lib/alerts";
import { RedisStore, redisConfigFromEnv } from "@/lib/store/redis";
import { HttpError, phoenixData } from "./server";

interface BotSingletons {
  store?: RedisStore;
  bot?: Bot;
}

const g = globalThis as unknown as { __gapguardBot?: BotSingletons };
const s = (g.__gapguardBot ??= {});

export const telegramToken = () => process.env.TELEGRAM_BOT_TOKEN?.trim() ?? "";
export const appUrl = () => process.env.PUBLIC_APP_URL?.trim() || "https://gapguard-vert.vercel.app";

export const log: Log = (msg) => {
  const token = telegramToken();
  console.log(token ? msg.split(token).join("<token>") : msg);
};

export function redisStore(): RedisStore {
  const cfg = redisConfigFromEnv();
  if (!cfg) throw new HttpError(503, "Alert storage is not configured.", "store_unconfigured");
  s.store ??= new RedisStore(cfg);
  return s.store;
}

export function hostedBot(): Bot {
  const token = telegramToken();
  if (!token) throw new HttpError(503, "Telegram is not configured.", "bot_unconfigured");
  s.bot ??= createBot(token, { store: redisStore(), data: phoenixData(), log, appUrl: appUrl() });
  return s.bot;
}

export const telegramApi = () => new Api(telegramToken());

/** Constant-time comparison so secrets are not leaked through timing. */
export function safeEqual(a: string, b: string): boolean {
  if (!a || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
