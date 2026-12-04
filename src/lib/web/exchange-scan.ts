import { aggregate, walletClass, type ExchangeSnapshot, type ScannedWallet } from "@/lib/exchange";
import type { ScannedTrader } from "@/lib/record";
import type { PositionScan } from "@/lib/scan";
import type { Position } from "@/lib/types";
import { phoenixData, scanOne } from "./server";

const HORIZON_DAYS = 7;
const CONCURRENCY = 4;
const LOAD_CONCURRENCY = 4;

export interface ExchangeScan {
  /** Aggregates only, safe to publish. */
  snapshot: ExchangeSnapshot;
  /** Per-wallet trader scans, for the private prediction record. */
  traders: ScannedTrader[];
  /** Every wallet read this round, including ones with no open positions. */
  read: { wallet: string; positions: Position[] }[];
}

/** Scans known wallets within a time budget. */
export async function computeExchange(wallets: string[], budgetMs: number, now = new Date()): Promise<ExchangeScan> {
  const deadline = Date.now() + budgetMs;
  const read: { wallet: string; positions: Position[] }[] = [];
  let nextWallet = 0;
  const loader = async () => {
    while (nextWallet < wallets.length && Date.now() <= deadline) {
      const wallet = wallets[nextWallet++];
      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          const positions = await phoenixData().loadPositions(wallet);
          read.push({ wallet, positions });
          break;
        } catch {
          // rate limited or Phoenix unavailable; back off, then skip it this round
          await new Promise((r) => setTimeout(r, 1000 * (attempt + 1)));
        }
      }
    }
  };
  await Promise.all(Array.from({ length: LOAD_CONCURRENCY }, loader));
  const loaded = read.filter((r) => r.positions.length > 0).sort((a, b) => a.positions.length - b.positions.length);

  const scanned: ScannedWallet[] = [];
  const traders: ScannedTrader[] = [];
  let skipped = 0;
  for (const { wallet, positions } of loaded) {
    if (Date.now() > deadline) {
      skipped += positions.length;
      continue;
    }
    const scans: PositionScan[] = [];
    let next = 0;
    const worker = async () => {
      while (next < positions.length) {
        const p = positions[next++];
        if (Date.now() > deadline) {
          skipped++;
          continue;
        }
        const s = await scanOne(p, HORIZON_DAYS);
        if (s.error) skipped++;
        else scans.push(s);
      }
    };
    await Promise.all(Array.from({ length: CONCURRENCY }, worker));
    const cls = walletClass(positions.length);
    scanned.push({ cls, scans });
    if (cls === "trader") traders.push({ wallet, scans });
  }
  const snapshot = aggregate(scanned, { horizonDays: HORIZON_DAYS, walletsKnown: wallets.length, positionsSkipped: skipped, now });
  return { snapshot, traders, read };
}
