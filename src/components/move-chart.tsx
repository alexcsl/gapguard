import type { PastMove } from "@/lib/web/market";
import { signedPct } from "@/lib/web/format";

interface Props {
  moves: PastMove[];
  /** Adverse move that liquidates the chosen position; drawn on the losing side only. */
  distance: number | null;
  side: 1 | -1;
  label: string;
}

const W = 640;
const H = 200;
const PAD = { top: 12, right: 8, bottom: 22, left: 44 };

export function MoveChart({ moves, distance, side, label }: Props) {
  const maxAbs = Math.max(0.02, ...moves.map((m) => Math.abs(m.move)), distance ?? 0) * 1.1;
  const innerW = W - PAD.left - PAD.right;
  const innerH = H - PAD.top - PAD.bottom;
  const y = (v: number) => PAD.top + innerH / 2 - (v / maxAbs) * (innerH / 2);
  const slot = innerW / Math.max(moves.length, 1);
  const barW = Math.max(2, Math.min(28, slot * 0.7));
  const liqY = distance !== null ? y(-side * distance) : null;
  const ticks = [maxAbs / 1.1, maxAbs / 2.2].flatMap((t) => [t, -t]);
  const labelEvery = Math.ceil(moves.length / 8);

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label={label}>
      {ticks.map((t) => (
        <g key={t}>
          <line x1={PAD.left} x2={W - PAD.right} y1={y(t)} y2={y(t)} className="stroke-border" strokeWidth="1" />
          <text x={PAD.left - 6} y={y(t) + 4} textAnchor="end" className="fill-faint text-[10px]">
            {signedPct(t, 0)}
          </text>
        </g>
      ))}
      <line x1={PAD.left} x2={W - PAD.right} y1={y(0)} y2={y(0)} className="stroke-border-strong" strokeWidth="1" />
      {moves.map((m, i) => {
        const x = PAD.left + slot * i + (slot - barW) / 2;
        const adverse = (side > 0 ? m.down : m.up) ?? m.move;
        const hit = distance !== null && adverse * side < 0 && Math.abs(adverse) >= distance;
        const shown = hit ? adverse : m.move;
        const top = Math.min(y(0), y(shown));
        const date = new Date(m.startsAt);
        const nasdaq = m.source === "nasdaq_daily_close_to_open";
        return (
          <g key={m.startsAt}>
            <rect
              x={x}
              y={top}
              width={barW}
              height={Math.max(1, Math.abs(y(shown) - y(0)))}
              rx="2"
              className={`gg-bar ${hit ? "fill-danger" : shown * side < 0 ? "fill-warn/60" : "fill-safe/50"}${nasdaq ? " opacity-50" : ""}`}
            >
              <title>{`${date.toISOString().slice(0, 10)}: ${signedPct(shown)}${hit ? ", reached liquidation" : ""}${nasdaq ? " (Nasdaq daily close-to-open)" : ""}`}</title>
            </rect>
            {i % labelEvery === 0 && (
              <text x={x + barW / 2} y={H - 6} textAnchor="middle" className="fill-faint text-[10px]">
                {date.toLocaleDateString("en-US", { month: "short", year: "2-digit", timeZone: "UTC" })}
              </text>
            )}
          </g>
        );
      })}
      {liqY !== null && (
        <g className="gg-glide" style={{ transform: `translateY(${liqY}px)` }}>
          <line
            x1={PAD.left}
            x2={W - PAD.right}
            y1={0}
            y2={0}
            className="stroke-danger"
            strokeWidth="1.5"
            strokeDasharray="5 4"
          />
          <text x={W - PAD.right} y={side > 0 ? 14 : -6} textAnchor="end" className="fill-danger text-[11px] font-medium">
            liquidation {signedPct(-side * distance!)}
          </text>
        </g>
      )}
    </svg>
  );
}
