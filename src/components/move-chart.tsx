import { useId } from "react";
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
const PAD = { top: 14, right: 8, bottom: 24, left: 48 };

export function MoveChart({ moves, distance, side, label }: Props) {
  const hatchId = `gg${useId().replace(/[^a-zA-Z0-9_-]/g, "")}-nasdaq`;
  const maxAbs = Math.max(0.02, ...moves.map((m) => Math.abs(m.move)), distance ?? 0) * 1.1;
  const innerW = W - PAD.left - PAD.right;
  const innerH = H - PAD.top - PAD.bottom;
  const y = (v: number) => PAD.top + innerH / 2 - (v / maxAbs) * (innerH / 2);
  const slot = innerW / Math.max(moves.length, 1);
  const barW = Math.max(2, Math.min(28, slot * 0.7));
  const liqY = distance !== null ? y(-side * distance) : null;
  const ticks = [maxAbs / 1.1, maxAbs / 2.2].flatMap((t) => [t, -t]);
  const labelEvery = Math.ceil(moves.length / 8);

  const liqLabelDy =
    liqY === null
      ? 0
      : side > 0
        ? liqY + 14 > H - PAD.bottom - 2
          ? -6
          : 13
        : liqY - 6 < PAD.top + 8
          ? 13
          : -6;

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label={label}>
      <defs>
        <pattern id={hatchId} width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <line x1="0" y1="0" x2="0" y2="6" stroke="var(--bg)" strokeOpacity="0.55" strokeWidth="2" />
        </pattern>
      </defs>
      {ticks.map((t) => (
        <g key={t}>
          <line x1={PAD.left} x2={W - PAD.right} y1={y(t)} y2={y(t)} className="stroke-border" strokeWidth="1" />
          <text x={PAD.left - 6} y={y(t) + 3.5} textAnchor="end" className="fill-faint font-mono text-[10px]">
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
        const barH = Math.max(1, Math.abs(y(shown) - y(0)));
        const date = new Date(m.startsAt);
        const nasdaq = m.source === "nasdaq_daily_close_to_open";
        const fillCls = hit ? "fill-danger" : shown * side < 0 ? "fill-warn/85" : "fill-safe/80";
        const strokeCls = hit ? "stroke-danger" : shown * side < 0 ? "stroke-warn" : "stroke-safe";
        const cx = x + barW / 2;
        const anchor = cx - 22 < PAD.left ? "start" : cx + 22 > W - PAD.right ? "end" : "middle";
        const lx = anchor === "start" ? Math.max(PAD.left, x) : anchor === "end" ? Math.min(W - PAD.right, x + barW) : cx;
        return (
          <g key={m.startsAt}>
            <rect
              x={x}
              y={top}
              width={barW}
              height={barH}
              rx="2"
              className={`gg-bar ${fillCls}`}
            >
              <title>{`${date.toISOString().slice(0, 10)}: ${signedPct(shown)}${hit ? ", reached liquidation" : ""}${nasdaq ? " (Nasdaq daily close-to-open)" : ""}`}</title>
            </rect>
            {nasdaq && (
              <rect
                x={x}
                y={top}
                width={barW}
                height={barH}
                rx="2"
                fill={`url(#${hatchId})`}
                strokeWidth="1.25"
                className={`pointer-events-none ${strokeCls}`}
              />
            )}
            {i % labelEvery === 0 && (
              <text x={lx} y={H - 5} textAnchor={anchor} className="fill-faint font-mono text-[10px]">
                {`${date.toLocaleDateString("en-US", { month: "short", timeZone: "UTC" })} '${String(date.getUTCFullYear()).slice(2)}`}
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
          <text
            x={W - PAD.right}
            y={liqLabelDy}
            textAnchor="end"
            stroke="var(--surface)"
            strokeWidth="3"
            paintOrder="stroke"
            className="fill-danger font-mono text-[11px] font-medium"
          >
            liquidation {signedPct(-side * distance!)}
          </text>
        </g>
      )}
    </svg>
  );
}
