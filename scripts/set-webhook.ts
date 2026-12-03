import { existsSync } from "node:fs";
import { Api } from "grammy";
import { COMMANDS } from "../src/lib/alerts";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

async function main() {
  const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
  const secret = process.env.TELEGRAM_WEBHOOK_SECRET?.trim();
  const appUrl = (process.env.PUBLIC_APP_URL || process.argv[2] || "").replace(/\/+$/, "");
  if (!token || !secret || !appUrl.startsWith("https://")) {
    throw new Error("Set TELEGRAM_BOT_TOKEN, TELEGRAM_WEBHOOK_SECRET and an https PUBLIC_APP_URL (or pass it as an argument).");
  }
  const api = new Api(token);
  if (process.argv.includes("--delete")) {
    await api.deleteWebhook();
    console.log("webhook removed; the local worker can poll again");
    return;
  }
  await api.setWebhook(`${appUrl}/api/telegram`, { secret_token: secret, allowed_updates: ["message", "callback_query"] });
  await api.setMyCommands(COMMANDS.map(({ command, description }) => ({ command, description })));
  const info = await api.getWebhookInfo();
  console.log(`webhook: ${info.url}, pending updates: ${info.pending_update_count}, last error: ${info.last_error_message ?? "none"}`);
}

main().catch((e) => {
  console.error((e as Error).message);
  process.exit(1);
});
