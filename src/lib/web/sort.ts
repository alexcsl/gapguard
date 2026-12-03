import type { RiskLevel } from "@/lib/types";
import type { WebPositionScan } from "./api-types";

const RANK: Record<RiskLevel, number> = { safe: 0, watch: 1, danger: 2 };

export function sortScans(scans: WebPositionScan[]): WebPositionScan[] {
  return [...scans].sort((a, b) => {
    const la = a.worst ? RANK[a.worst.level] : -1;
    const lb = b.worst ? RANK[b.worst.level] : -1;
    if (la !== lb) return lb - la;
    const da = a.worst?.distanceToLiq ?? Infinity;
    const db = b.worst?.distanceToLiq ?? Infinity;
    if (da !== db) return da - db;
    return Math.abs(b.position.size * b.position.markPrice) - Math.abs(a.position.size * a.position.markPrice);
  });
}
