import { aggregate, walletClass, type ExchangeSnapshot, type ScannedWallet } from "@/lib/exchange";
import type { PositionScan } from "@/lib/scan";
import { phoenixData, scanOne } from "./server";

const HORIZON_DAYS = 7;
const CONCURRENCY = 4;
const LOAD_CONCURRENCY = 4;

/** Scans known wallets within a time budget and returns exchange-wide aggregates (no wallet addresses). */
export async function computeExchange(wallets: string[], budgetMs: number, now = new Date()): Promise<ExchangeSnapshot> {
  const deadline = Date.now() + budgetMs;
  const loaded: { wallet: string; positions: Awaited<ReturnType<ReturnType<typeof phoenixData>["loadPositions"]>> }[] = [];
  let nextWallet = 0;
  const loader = async () => {
    while (nextWallet < wallets.length && Date.now() <= deadline) {
      const wallet = wallets[nextWallet++];
      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          const positions = await phoenixData().loadPositions(wallet);
          if (positions.length) loaded.push({ wallet, positions });
          break;
        } catch {
          // rate limited or Phoenix unavailable; back off, then skip it this round
          await new Promise((r) => setTimeout(r, 1000 * (attempt + 1)));
        }
      }
    }
  };
  await Promise.all(Array.from({ length: LOAD_CONCURRENCY }, loader));
  loaded.sort((a, b) => a.positions.length - b.positions.length);

  const scanned: ScannedWallet[] = [];
  let skipped = 0;
  for (const { positions } of loaded) {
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
    scanned.push({ cls: walletClass(positions.length), scans });
  }
  return aggregate(scanned, { horizonDays: HORIZON_DAYS, walletsKnown: wallets.length, positionsSkipped: skipped, now });
}
