import { existsSync } from "node:fs";
import {
  COMMANDS,
  createBot,
  isWalletAddress,
  runTick,
  telegramSender,
  type Log,
} from "../src/lib/alerts";
import { createPhoenixData } from "../src/lib/phoenix";
import { DEFAULT_LEAD_MINUTES, asyncStore, openStore } from "../src/lib/store";
import type { RiskLevel, Subscription } from "../src/lib/types";

const TICK_MS = 5 * 60_000;

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

const token = process.env.TELEGRAM_BOT_TOKEN ?? "";
const appUrl = process.env.PUBLIC_APP_URL || "http://localhost:3000";

const log: Log = (msg) => {
  const safe = token ? msg.split(token).join("<token>") : msg;
  console.log(`${new Date().toISOString()} ${safe}`);
};

function flagValue(args: string[], name: string): string | undefined {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
}

/** Dev only: ALERT_FORCE_LEVEL=watch|danger raises every assessment, ALERT_FORCE_LEAD_MINUTES widens the window. */
function devOverrides(): { forceLevel?: RiskLevel; forceLeadMinutes?: number } {
  const level = process.env.ALERT_FORCE_LEVEL;
  const lead = Number(process.env.ALERT_FORCE_LEAD_MINUTES);
  return {
    forceLevel: level === "watch" || level === "danger" ? level : undefined,
    forceLeadMinutes: lead > 0 ? lead : undefined,
  };
}

async function main() {
  const args = process.argv.slice(2);
  const once = args.includes("--once");
  const dryRun = args.includes("--dry-run");
  const extraWallet = flagValue(args, "--wallet");
  if (extraWallet && !isWalletAddress(extraWallet)) throw new Error(`--wallet ${extraWallet} is not a valid address`);
  if (!dryRun && !token) throw new Error("TELEGRAM_BOT_TOKEN is not set");

  const db = openStore();
  const store = asyncStore(db);
  const data = createPhoenixData();
  const overrides = devOverrides();
  if (overrides.forceLevel || overrides.forceLeadMinutes) log(`dev overrides active: ${JSON.stringify(overrides)}`);

  const extraSubscriptions: Subscription[] = extraWallet
    ? [{ wallet: extraWallet, telegramChatId: "cli", leadTimeMinutes: DEFAULT_LEAD_MINUTES, minLevel: "watch" }]
    : [];
  const bot = token ? createBot(token, { store, data, log, appUrl }) : null;
  const sender = dryRun || !bot ? null : telegramSender(bot.api);

  let running = false;
  const tick = async () => {
    if (running) return;
    running = true;
    try {
      const r = await runTick({ data, store, appUrl, log, sender, extraSubscriptions, ...overrides });
      log(`tick: ${r.wallets} wallets, ${r.failed} failed, ${r.sent} alerts${dryRun ? " (dry run)" : ""}`);
    } catch (err) {
      log(`tick failed: ${(err as Error).message}`);
    } finally {
      running = false;
    }
  };

  if (once) {
    await tick();
    db.close();
    return;
  }

  const timer = setInterval(tick, TICK_MS);
  const stop = async () => {
    clearInterval(timer);
    if (bot?.isRunning()) await bot.stop();
    db.close();
    process.exit(0);
  };
  process.once("SIGINT", stop);
  process.once("SIGTERM", stop);

  void tick();
  if (bot) {
    await bot.api.setMyCommands(COMMANDS.map(({ command, description }) => ({ command, description })));
    await bot.start({
      drop_pending_updates: false,
      onStart: (me) => log(`bot @${me.username} polling`),
    });
  }
}

main().catch((err) => {
  log(`worker crashed: ${(err as Error).message}`);
  process.exit(1);
});
