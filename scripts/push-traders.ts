import { existsSync, readFileSync } from "node:fs";
import { RedisStore, redisConfigFromEnv } from "../src/lib/store/redis";

/** Adds wallets from a discover-traders output file to the hosted store. */
async function main() {
  const file = process.argv[2] ?? "data/traders.json";
  if (existsSync(".env.vercel")) process.loadEnvFile(".env.vercel");
  const cfg = redisConfigFromEnv();
  if (!cfg) throw new Error("No Upstash credentials; run vercel env pull .env.vercel --environment production");
  const { traders } = JSON.parse(readFileSync(file, "utf8")) as { traders: { wallet: string }[] };
  const store = new RedisStore(cfg);
  await store.addTraders(traders.map((t) => t.wallet));
  console.log(`hosted store now knows ${(await store.traders()).length} traders`);
}

main().catch((e) => {
  console.error((e as Error).message);
  process.exit(1);
});
