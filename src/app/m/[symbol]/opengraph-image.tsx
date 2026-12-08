import { ImageResponse } from "next/og";
import { distanceAtLeverage, hitsAtLeverage } from "@/lib/risk/leverage";
import { marketRisk, type MarketRisk } from "@/lib/web/market";
import { adverseMove } from "@/lib/web/risk-api";

export const runtime = "nodejs";
export const alt = "Gap risk for a Phoenix perp";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const SAMPLE_LEVERAGE = 10;
const TIMEOUT_MS = 8_000;

function withTimeout<T>(p: Promise<T>): Promise<T | null> {
  return Promise.race([p.catch(() => null), new Promise<null>((r) => setTimeout(() => r(null), TIMEOUT_MS))]);
}

function lines(d: MarketRisk | null): { big: string; small: string } {
  const ev = d?.events.find((e) => e.moves.length > 0) ?? d?.events[0];
  if (!d || !ev || ev.moves.length === 0) return { big: "Gap risk before earnings and weekend closes", small: "Phoenix perps" };
  const noun = ev.kind === "earnings" ? "earnings reports" : "weekends";
  const lev = Math.min(SAMPLE_LEVERAGE, d.maxLeverage);
  const moves = ev.moves.map((m) => adverseMove(m, 1));
  const hits = hitsAtLeverage(moves, lev, 1, d.maintenance);
  const dist = distanceAtLeverage(lev, 1, d.maintenance);
  const safeLong = ev.safeLong !== null ? `${ev.safeLong.toFixed(1)}x long` : "no safe long";
  const safeShort = ev.safeShort !== null ? `${ev.safeShort.toFixed(1)}x short` : "no safe short";
  return {
    big: `A ${lev}x long would have been liquidated by ${hits} of ${moves.length} past ${noun}`,
    small: `Largest move ${(ev.max * 100).toFixed(1)}%${dist ? `, liquidation at -${(dist * 100).toFixed(1)}%` : ""}. Survived every one: ${safeLong}, ${safeShort}.`,
  };
}

export default async function Image({ params }: { params: Promise<{ symbol: string }> }) {
  const symbol = decodeURIComponent((await params).symbol).toUpperCase();
  const d = await withTimeout(marketRisk(symbol));
  const { big, small } = lines(d);
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          background: "#0c0e12",
          color: "#e7e9ee",
          padding: 64,
          fontFamily: "sans-serif",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 16, fontSize: 36, fontWeight: 600 }}>
          <svg width="48" height="48" viewBox="0 0 20 20" fill="none" stroke="#82a8ff" strokeWidth="1.8">
            <path d="M2 13h5l2-6 2 9 2-4h5" />
          </svg>
          Gapguard
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
          <div style={{ display: "flex", alignItems: "baseline", gap: 24 }}>
            <span style={{ fontSize: 120, fontWeight: 700, letterSpacing: -3 }}>{symbol}</span>
            {d?.name && d.name !== symbol && <span style={{ fontSize: 44, color: "#9aa2b1" }}>{d.name}</span>}
          </div>
          <div style={{ display: "flex", fontSize: 52, fontWeight: 600, color: "#ff7a7a", lineHeight: 1.15 }}>{big}</div>
          <div style={{ display: "flex", fontSize: 30, color: "#9aa2b1" }}>{small}</div>
        </div>
        <div style={{ display: "flex", fontSize: 26, color: "#6c7484" }}>Phoenix perps, history from Phoenix mark candles and Nasdaq</div>
      </div>
    ),
    size,
  );
}
