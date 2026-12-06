import type { PositionScan } from "./scan";
import type { Catalyst, RiskLevel } from "./types";

/** Wallets holding more positions than this are treated as market makers and reported separately. */
export const MARKET_MAKER_POSITIONS = 50;

export type WalletClass = "trader" | "maker";

export interface LevelTotals {
  positions: number;
  notional: number;
}

export interface CatalystExposure {
  key: string;
  label: string;
  kind: Catalyst["kind"];
  startsAt: string;
  symbols: string[];
  positions: number;
  notional: number;
  danger: LevelTotals;
  watch: LevelTotals;
}

export interface ClassTotals {
  wallets: number;
  positions: number;
  notional: number;
  levels: Record<RiskLevel, LevelTotals>;
}

export interface ExchangeSnapshot {
  generatedAt: string;
  horizonDays: number;
  walletsKnown: number;
  walletsScanned: number;
  positionsSkipped: number;
  classes: Record<WalletClass, ClassTotals>;
  /** Trader (non market maker) exposure grouped by catalyst, soonest first. */
  catalysts: CatalystExposure[];
}

export interface ScannedWallet {
  cls: WalletClass;
  scans: PositionScan[];
}

const notionalOf = (s: PositionScan) => Math.abs(s.position.size * s.position.markPrice);

const emptyLevels = (): Record<RiskLevel, LevelTotals> => ({
  safe: { positions: 0, notional: 0 },
  watch: { positions: 0, notional: 0 },
  danger: { positions: 0, notional: 0 },
});

const emptyClass = (): ClassTotals => ({ wallets: 0, positions: 0, notional: 0, levels: emptyLevels() });

export function catalystGroup(c: Catalyst): { key: string; label: string } {
  if (c.kind === "weekend") return { key: `weekend|${c.startsAt}`, label: "Weekend market close" };
  if (c.kind === "macro") return { key: `macro|${c.label}|${c.startsAt}`, label: c.label };
  return { key: `${c.kind}|${c.symbol}|${c.startsAt}`, label: c.label };
}

export function walletClass(positionCount: number): WalletClass {
  return positionCount > MARKET_MAKER_POSITIONS ? "maker" : "trader";
}

export function aggregate(
  wallets: ScannedWallet[],
  opts: { horizonDays: number; walletsKnown: number; positionsSkipped: number; now: Date },
): ExchangeSnapshot {
  const classes: Record<WalletClass, ClassTotals> = { trader: emptyClass(), maker: emptyClass() };
  const groups = new Map<string, CatalystExposure>();
  for (const w of wallets) {
    const t = classes[w.cls];
    t.wallets++;
    for (const s of w.scans) {
      const n = notionalOf(s);
      const level = s.worst?.level ?? "safe";
      t.positions++;
      t.notional += n;
      t.levels[level].positions++;
      t.levels[level].notional += n;
      if (w.cls !== "trader") continue;
      for (const a of s.assessments) {
        if (Date.parse(a.catalyst.endsAt) <= opts.now.getTime()) continue;
        const { key, label } = catalystGroup(a.catalyst);
        const g =
          groups.get(key) ??
          ({
            key,
            label,
            kind: a.catalyst.kind,
            startsAt: a.catalyst.startsAt,
            symbols: [],
            positions: 0,
            notional: 0,
            danger: { positions: 0, notional: 0 },
            watch: { positions: 0, notional: 0 },
          } satisfies CatalystExposure);
        g.positions++;
        g.notional += n;
        if (!g.symbols.includes(s.position.symbol)) g.symbols.push(s.position.symbol);
        if (a.level !== "safe") {
          g[a.level].positions++;
          g[a.level].notional += n;
        }
        groups.set(key, g);
      }
    }
  }
  return {
    generatedAt: opts.now.toISOString(),
    horizonDays: opts.horizonDays,
    walletsKnown: opts.walletsKnown,
    walletsScanned: wallets.length,
    positionsSkipped: opts.positionsSkipped,
    classes,
    catalysts: [...groups.values()].sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt)),
  };
}

export interface WalletSeen {
  positions: number;
  at: string;
}

/**
 * Phoenix allows about one request a second, so a scan reads wallets in the order most likely to matter: wallets
 * that held trader-sized books last time, then wallets never read, then empty ones and market makers. Within a
 * group the least recently read goes first, so the tail rotates through over successive runs.
 */
export function loadOrder(wallets: string[], seen: Record<string, WalletSeen>): string[] {
  const group = (w: string) => {
    const s = seen[w];
    if (!s) return 1;
    if (s.positions > 0 && s.positions <= MARKET_MAKER_POSITIONS) return 0;
    return s.positions === 0 ? 2 : 3;
  };
  const age = (w: string) => (seen[w] ? Date.parse(seen[w].at) : 0);
  return [...wallets].sort((a, b) => group(a) - group(b) || age(a) - age(b));
}
