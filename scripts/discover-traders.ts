import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";

/**
 * Finds Phoenix traders from recent public fills: each fill carries a transaction signature, and the
 * transaction's signers include the trader. Signers with an open Phoenix account are written to
 * data/traders.json. Needs a paid RPC (SOLANA_RPC_URL) for the getTransaction calls.
 * Then run scripts/push-traders.ts to add them to the hosted store for the exchange scan.
 */
if (existsSync(".env.local")) process.loadEnvFile(".env.local");

const API = process.env.PHOENIX_API_URL ?? "https://perp-api.phoenix.trade";
const RPC = process.env.SOLANA_RPC_URL ?? "";
const FILLS_PER_MARKET = Number(process.env.FILLS_PER_MARKET ?? 500);
const MAX_SIGNATURES = Number(process.env.MAX_SIGNATURES ?? 4000);
const BATCH = 50;
const PROGRESS = "data/discover-progress.json";

interface Fill {
  transactionSignature: string;
  instructionType: string;
}

interface Market {
  symbol: string;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

class HttpError extends Error {}

async function json<T>(url: string, init?: RequestInit): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    let res: Response;
    let body: T;
    try {
      res = await fetch(url, init);
      if ((res.status === 429 || res.status >= 500) && attempt < 5) {
        await sleep(500 * 2 ** attempt);
        continue;
      }
      if (!res.ok) throw new HttpError(`${init?.method ?? "GET"} ${url.split("?")[0]} -> ${res.status}`);
      body = (await res.json()) as T;
    } catch (e) {
      if (e instanceof HttpError || attempt >= 5) throw e;
      await sleep(1000 * 2 ** attempt);
      continue;
    }
    return body;
  }
}

async function signers(sigs: string[]): Promise<string[][]> {
  const body = sigs.map((s, i) => ({
    jsonrpc: "2.0",
    id: i,
    method: "getTransaction",
    params: [s, { encoding: "json", maxSupportedTransactionVersion: 0 }],
  }));
  const rows = await json<{ id: number; result?: { transaction: { message: { accountKeys: string[]; header: { numRequiredSignatures: number } } } } }[]>(
    RPC,
    { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) },
  );
  return rows.map((r) => {
    const m = r.result?.transaction.message;
    return m ? m.accountKeys.slice(0, m.header.numRequiredSignatures) : [];
  });
}

async function main() {
  if (!RPC.startsWith("https://")) throw new Error("Set SOLANA_RPC_URL to a paid mainnet RPC.");
  const markets = await json<Market[]>(`${API}/v1/view/exchange/markets`);
  const sigs = new Set<string>();
  for (const m of markets) {
    try {
      const r = await json<{ data?: Fill[] }>(`${API}/v1/trades/${encodeURIComponent(m.symbol)}/fills?limit=${FILLS_PER_MARKET}`);
      for (const f of r.data ?? []) if (f.instructionType === "PlaceMarketOrder") sigs.add(f.transactionSignature);
    } catch (e) {
      console.log(`fills ${m.symbol}: ${(e as Error).message}`);
    }
  }
  const list = [...sigs].slice(0, MAX_SIGNATURES);
  console.log(`${markets.length} markets, ${sigs.size} taker transactions, reading ${list.length}`);

  mkdirSync("data", { recursive: true });
  const saved: { done: string[]; counts: [string, number][] } = existsSync(PROGRESS)
    ? JSON.parse(readFileSync(PROGRESS, "utf8"))
    : { done: [], counts: [] };
  const done = new Set(saved.done);
  const counts = new Map<string, number>(saved.counts);
  const todo = list.filter((s) => !done.has(s));
  if (done.size) console.log(`resuming: ${done.size} already read, ${todo.length} left`);
  for (let i = 0; i < todo.length; i += BATCH) {
    const batch = todo.slice(i, i + BATCH);
    for (const keys of await signers(batch)) {
      for (const k of keys) counts.set(k, (counts.get(k) ?? 0) + 1);
    }
    for (const s of batch) done.add(s);
    if ((i / BATCH) % 20 === 19 || i + BATCH >= todo.length) {
      writeFileSync(PROGRESS, JSON.stringify({ done: [...done], counts: [...counts] }));
      console.log(`read ${done.size} of ${list.length}, ${counts.size} signers`);
    }
  }
  console.log(`${counts.size} distinct signers`);

  const traders: { wallet: string; fills: number; positions: number; symbols: string[] }[] = [];
  for (const [wallet, fills] of counts) {
    try {
      const st = await json<{ snapshot?: { subaccounts?: { positions?: { symbol: string; basePositionLots: string }[] }[] } }>(
        `${API}/v1/trader/state/${wallet}`,
      );
      const positions = (st.snapshot?.subaccounts ?? []).flatMap((s) => s.positions ?? []).filter((p) => Number(p.basePositionLots) !== 0);
      traders.push({ wallet, fills, positions: positions.length, symbols: [...new Set(positions.map((p) => p.symbol))] });
    } catch {
      // not a Phoenix trader (relayer or fee payer)
    }
  }
  traders.sort((a, b) => b.positions - a.positions || b.fills - a.fills);
  mkdirSync("data", { recursive: true });
  writeFileSync("data/traders.json", JSON.stringify({ discoveredAt: new Date().toISOString(), traders }, null, 1));
  const open = traders.filter((t) => t.positions > 0);
  console.log(`${traders.length} Phoenix accounts, ${open.length} with open positions -> data/traders.json`);
  for (const t of open.slice(0, 25)) console.log(`${t.wallet} fills=${t.fills} positions=${t.positions} ${t.symbols.slice(0, 8).join(",")}`);
}

main().catch((e) => {
  console.error((e as Error).message);
  process.exit(1);
});
