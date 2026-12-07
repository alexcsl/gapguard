import { aggregate, catalystGroup, walletClass, type CatalystExposure, type ExchangeSnapshot, type ScannedWallet } from "@/lib/exchange";
import type { ScannedTrader } from "@/lib/record";
import type { PositionScan } from "@/lib/scan";
import type { Position } from "@/lib/types";
import { phoenixData, scanOne } from "./server";

const HORIZON_DAYS = 7;
const CONCURRENCY = 4;
const LOAD_CONCURRENCY = 4;

export interface ExchangeCatalystExposure extends CatalystExposure {
  endsAt?: string;
}

export interface ExchangeSnapshotWithEnds extends Omit<ExchangeSnapshot, "catalysts"> {
  catalysts: ExchangeCatalystExposure[];
}

export interface ExchangeScan {
  /** Aggregates only, safe to publish. */
  snapshot: ExchangeSnapshotWithEnds;
  /** Per-wallet trader scans, for the private prediction record. */
  traders: ScannedTrader[];
  /** Every wallet read this round, including ones with no open positions. */
  read: { wallet: string; positions: Position[] }[];
}

function attachCatalystEnds(snapshot: ExchangeSnapshot, scanned: ScannedWallet[]): ExchangeSnapshotWithEnds {
  const endsByKey = new Map<string, string>();
  for (const w of scanned) {
    if (w.cls !== "trader") continue;
    for (const s of w.scans) {
      for (const a of s.assessments) {
        const { key } = catalystGroup(a.catalyst);
        const prev = endsByKey.get(key);
        if (!prev || Date.parse(a.catalyst.endsAt) > Date.parse(prev)) {
          endsByKey.set(key, a.catalyst.endsAt);
        }
      }
    }
  }
  return {
    ...snapshot,
    catalysts: snapshot.catalysts.map((c) => {
      const endsAt = endsByKey.get(c.key);
      return endsAt ? { ...c, endsAt } : c;
    }),
  };
}

/** Scans each wallet as soon as it is read, so a slow read pass never starves the scan. */
export async function computeExchange(wallets: string[], budgetMs: number, now = new Date()): Promise<ExchangeScan> {
  const deadline = Date.now() + budgetMs;
  const read: { wallet: string; positions: Position[] }[] = [];
  const scanned: ScannedWallet[] = [];
  const traders: ScannedTrader[] = [];
  let skipped = 0;

  async function load(wallet: string): Promise<Position[] | null> {
    for (let attempt = 0; attempt < 3 && Date.now() <= deadline; attempt++) {
      try {
        return await phoenixData().loadPositions(wallet);
      } catch {
        // rate limited or Phoenix unavailable; back off, then skip it this round
        await new Promise((r) => setTimeout(r, 1000 * (attempt + 1)));
      }
    }
    return null;
  }

  async function scanWallet(wallet: string, positions: Position[]) {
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

  let nextWallet = 0;
  const pipeline = async () => {
    while (nextWallet < wallets.length && Date.now() <= deadline) {
      const wallet = wallets[nextWallet++];
      const positions = await load(wallet);
      if (!positions) continue;
      read.push({ wallet, positions });
      if (positions.length > 0) await scanWallet(wallet, positions);
    }
  };
  await Promise.all(Array.from({ length: LOAD_CONCURRENCY }, pipeline));

  const raw = aggregate(scanned, { horizonDays: HORIZON_DAYS, walletsKnown: wallets.length, positionsSkipped: skipped, now });
  const snapshot = attachCatalystEnds(raw, scanned);
  return { snapshot, traders, read };
}
