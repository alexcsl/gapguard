import { existsSync } from "node:fs";
import { openStore } from "../src/lib/store";
import { RedisStore, redisConfigFromEnv } from "../src/lib/store/redis";

/** Copies watched wallets and lead times from the local SQLite store into the hosted Redis store. */
async function main() {
  const envFile = process.argv[2] ?? ".env.vercel";
  if (existsSync(envFile)) process.loadEnvFile(envFile);
  const cfg = redisConfigFromEnv();
  if (!cfg) throw new Error(`No Upstash credentials in ${envFile}. Run: vercel env pull ${envFile} --environment production`);
  const local = openStore();
  const redis = new RedisStore(cfg);
  const subs = local.subscriptions();
  for (const s of subs) {
    await redis.subscribe(s.telegramChatId, s.wallet);
    await redis.setLeadTime(s.telegramChatId, s.leadTimeMinutes);
  }
  local.close();
  console.log(`copied ${subs.length} subscriptions; hosted store now has ${(await redis.subscriptions()).length}`);
}

main().catch((e) => {
  console.error((e as Error).message);
  process.exit(1);
});
