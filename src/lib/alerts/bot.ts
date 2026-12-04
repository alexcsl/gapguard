import { Bot, InlineKeyboard, type Api, type Context } from "grammy";
import type { PhoenixDataClient } from "../phoenix";
import { MAX_LEAD_MINUTES, MAX_WALLETS_PER_CHAT, MIN_LEAD_MINUTES, type AlertStore } from "../store/types";
import { escapeHtml, formatDuration, formatSummary, shortWallet, type AlertMessage, type Button } from "./format";
import { muteAlert, scanWalletResilient, type Log, type Sender } from "./runner";
import { CHECK_USAGE, parseCheck, runCheck } from "./check";
import { isWalletAddress } from "./wallet";

export interface BotDeps {
  store: AlertStore;
  data: PhoenixDataClient;
  log: Log;
  /** Base URL for links to market pages. */
  appUrl?: string;
}

const HTML = { parse_mode: "HTML" as const, link_preview_options: { is_disabled: true } };

export const START_TEXT = [
  "<b>Gapguard</b> warns you before earnings, weekend closes and CPI/FOMC prints that could gap your Phoenix perp through its liquidation price, and links you to a one-tap fix.",
  "",
  "Send /watch &lt;wallet&gt; to start, or /check AVGO 10x long before you trade.",
].join("\n");

export const COMMANDS = [
  { command: "watch", args: "<wallet>", description: `Watch a Phoenix wallet (up to ${MAX_WALLETS_PER_CHAT})` },
  { command: "unwatch", args: "[wallet]", description: "Stop watching a wallet" },
  { command: "status", args: "", description: "Current risk summary" },
  { command: "check", args: "<symbol> [leverage] [long|short]", description: "Pre-trade check against past gaps" },
  { command: "lead", args: "<minutes>", description: `Alert lead time, ${MIN_LEAD_MINUTES} to ${MAX_LEAD_MINUTES} (default 120)` },
  { command: "help", args: "", description: "List commands" },
];

export const HELP_TEXT = [
  "<b>Commands</b>",
  ...COMMANDS.map((c) => `/${c.command}${c.args ? ` ${escapeHtml(c.args)}` : ""} - ${c.description}`),
].join("\n");

export function isPublicUrl(url: string): boolean {
  try {
    const u = new URL(url);
    if (u.protocol !== "https:" && u.protocol !== "http:") return false;
    return !["localhost", "127.0.0.1", "0.0.0.0", "[::1]"].includes(u.hostname);
  } catch {
    return false;
  }
}

/** Telegram rejects inline URL buttons that point at localhost, so those links move into the text. */
export function toTelegram(msg: AlertMessage): { text: string; keyboard: InlineKeyboard } {
  const keyboard = new InlineKeyboard();
  const extra: string[] = [];
  msg.buttons.forEach((b: Button) => {
    if (b.url && isPublicUrl(b.url)) keyboard.url(b.text, b.url);
    else if (b.url) extra.push(`${escapeHtml(b.text)}: ${escapeHtml(b.url)}`);
    else if (b.callbackData) keyboard.text(b.text, b.callbackData);
  });
  return { text: extra.length ? `${msg.text}\n${extra.join("\n")}` : msg.text, keyboard };
}

export function telegramSender(api: Api): Sender {
  return {
    async send(chatId, msg) {
      const { text, keyboard } = toTelegram(msg);
      await api.sendMessage(chatId, text, { ...HTML, reply_markup: keyboard });
    },
  };
}

const chatIdOf = (ctx: Context) => String(ctx.chat?.id ?? "");

export function createBot(token: string, deps: BotDeps): Bot {
  const { store, data, log } = deps;
  const appUrl = deps.appUrl ?? "https://gapguard-vert.vercel.app";
  const bot = new Bot(token);

  async function watch(ctx: Context, wallet: string) {
    const chatId = chatIdOf(ctx);
    if (!isWalletAddress(wallet)) {
      await ctx.reply("That is not a valid Solana wallet address. Send /watch followed by the base58 address.");
      return;
    }
    const watched = await store.walletsFor(chatId);
    if (!watched.includes(wallet) && watched.length >= MAX_WALLETS_PER_CHAT) {
      await ctx.reply(`You already watch ${MAX_WALLETS_PER_CHAT} wallets. Use /unwatch first.`);
      return;
    }
    await ctx.reply(`Checking ${shortWallet(wallet)} on Phoenix...`);
    let summary: string;
    try {
      const now = new Date();
      summary = formatSummary((await scanWalletResilient(data, wallet, now, log)).scan, now);
    } catch (err) {
      log(`watch scan ${wallet} failed: ${(err as Error).message}`);
      await ctx.reply("Could not read this wallet from Phoenix right now. Try again in a minute.");
      return;
    }
    await store.subscribe(chatId, wallet);
    const lead = await store.leadTime(chatId);
    await ctx.reply(`${summary}\n\nWatching. Alerts arrive ${formatDuration(lead * 60_000)} before a risky catalyst. Change with /lead.`, HTML);
  }

  bot.command("start", async (ctx) => {
    const payload = ctx.match.trim();
    await ctx.reply(START_TEXT, HTML);
    if (payload) await watch(ctx, payload);
  });

  bot.command("help", (ctx) => ctx.reply(HELP_TEXT, HTML));

  bot.command("watch", async (ctx) => {
    const wallet = ctx.match.trim();
    if (!wallet) {
      await ctx.reply("Usage: /watch <wallet>");
      return;
    }
    await watch(ctx, wallet);
  });

  bot.command("unwatch", async (ctx) => {
    const chatId = chatIdOf(ctx);
    const wallet = ctx.match.trim();
    const watched = await store.walletsFor(chatId);
    if (wallet) {
      await ctx.reply((await store.unsubscribe(chatId, wallet)) ? `Stopped watching ${shortWallet(wallet)}.` : "You are not watching that wallet.");
      return;
    }
    if (watched.length === 0) {
      await ctx.reply("You are not watching any wallet.");
      return;
    }
    if (watched.length === 1) {
      await store.unsubscribe(chatId, watched[0]);
      await ctx.reply(`Stopped watching ${shortWallet(watched[0])}.`);
      return;
    }
    const keyboard = new InlineKeyboard();
    for (const w of watched) keyboard.text(shortWallet(w), `unwatch:${w}`).row();
    await ctx.reply("Which wallet should I stop watching?", { reply_markup: keyboard });
  });

  bot.command("status", async (ctx) => {
    const watched = await store.walletsFor(chatIdOf(ctx));
    if (watched.length === 0) {
      await ctx.reply("You are not watching any wallet. Send /watch <wallet>.");
      return;
    }
    const now = new Date();
    const parts: string[] = [];
    for (const wallet of watched) {
      try {
        parts.push(formatSummary((await scanWalletResilient(data, wallet, now, log)).scan, now));
      } catch (err) {
        log(`status scan ${wallet} failed: ${(err as Error).message}`);
        parts.push(`<b>${shortWallet(wallet)}</b>: Phoenix did not respond, try again shortly.`);
      }
    }
    await ctx.reply(parts.join("\n\n"), HTML);
  });

  bot.command("check", async (ctx) => {
    const req = parseCheck(ctx.match);
    if (!req) {
      await ctx.reply(CHECK_USAGE);
      return;
    }
    try {
      await ctx.reply(await runCheck(data, req, appUrl), HTML);
    } catch (err) {
      log(`check ${req.symbol} failed: ${(err as Error).message}`);
      await ctx.reply("Phoenix did not respond. Try again in a minute.");
    }
  });

  bot.command("lead", async (ctx) => {
    const chatId = chatIdOf(ctx);
    const arg = ctx.match.trim();
    if (!arg) {
      await ctx.reply(`Alert lead time is ${await store.leadTime(chatId)} minutes. Set with /lead <minutes>.`);
      return;
    }
    const minutes = Number(arg);
    if (!Number.isInteger(minutes) || minutes < MIN_LEAD_MINUTES || minutes > MAX_LEAD_MINUTES) {
      await ctx.reply(`Lead time must be a whole number of minutes from ${MIN_LEAD_MINUTES} to ${MAX_LEAD_MINUTES}.`);
      return;
    }
    const lead = await store.setLeadTime(chatId, minutes);
    await ctx.reply(`Alerts will arrive ${formatDuration(lead * 60_000)} before a risky catalyst.`);
  });

  bot.callbackQuery(/^mute:(\d+)$/, async (ctx) => {
    const ok = await muteAlert(store, Number(ctx.match[1]), chatIdOf(ctx));
    await ctx.answerCallbackQuery({ text: ok ? "Muted. No more alerts for this event." : "This alert can no longer be muted." });
    if (!ok) return;
    const kept = ctx.callbackQuery.message?.reply_markup?.inline_keyboard
      .flat()
      .filter((b) => "url" in b);
    try {
      await ctx.editMessageReplyMarkup({ reply_markup: { inline_keyboard: kept?.length ? [kept] : [] } });
    } catch (err) {
      log(`edit markup failed: ${(err as Error).message}`);
    }
  });

  bot.callbackQuery(/^unwatch:(\w+)$/, async (ctx) => {
    const wallet = ctx.match[1];
    const ok = await store.unsubscribe(chatIdOf(ctx), wallet);
    await ctx.answerCallbackQuery({ text: ok ? "Stopped watching." : "Already removed." });
    try {
      await ctx.editMessageText(ok ? `Stopped watching ${shortWallet(wallet)}.` : "Already removed.");
    } catch (err) {
      log(`edit text failed: ${(err as Error).message}`);
    }
  });

  bot.catch((err) => log(`bot error in update ${err.ctx.update.update_id}: ${(err.error as Error)?.message ?? err.error}`));

  return bot;
}
