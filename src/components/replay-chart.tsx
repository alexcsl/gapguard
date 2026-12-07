"use client";

import { useEffect, useRef, useState } from "react";
import type { ReplayResponse } from "@/lib/web/api-types";
import { price } from "@/lib/web/format";

export const SCENARIO_STYLES = [
  { stroke: "var(--danger)", dash: "" },
  { stroke: "var(--accent)", dash: "6 4" },
  { stroke: "var(--warn)", dash: "2 3" },
  { stroke: "var(--safe)", dash: "8 3 2 3" },
  { stroke: "var(--muted)", dash: "1 4" },
];

const HOUR = 3_600_000;
const M = { top: 16, right: 72, bottom: 28, left: 8 };

function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, width] as const;
}

function spread(ys: { y: number; i: number }[], gap: number, min: number, max: number) {
  const sorted = [...ys].sort((a, b) => a.y - b.y);
  for (let k = 1; k < sorted.length; k++) {
    if (sorted[k].y - sorted[k - 1].y < gap) sorted[k].y = sorted[k - 1].y + gap;
  }
  const overflow = sorted.length ? sorted[sorted.length - 1].y - max : 0;
  if (overflow > 0) for (const s of sorted) s.y -= overflow;
  for (const s of sorted) s.y = Math.max(min, s.y);
  return sorted;
}

export function ReplayChart({ data, cursor }: { data: ReplayResponse; cursor: number }) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const height = width < 520 ? 280 : 380;
  const { bars, scenarios, event, entry } = data;

  const liqs = scenarios.map((s) => s.liquidationPrice).filter((x): x is number => x !== null);
  const lows = bars.map((b) => b.l);
  const highs = bars.map((b) => b.h);
  const rawMin = Math.min(...lows, ...liqs);
  const rawMax = Math.max(...highs, ...liqs);
  const pad = (rawMax - rawMin) * 0.06;
  const yMin = rawMin - pad;
  const yMax = rawMax + pad;
  const t0 = bars[0].t;
  const t1 = bars[bars.length - 1].t + HOUR;

  const innerW = Math.max(0, width - M.left - M.right);
  const innerH = height - M.top - M.bottom;
  const x = (t: number) => M.left + ((t - t0) / (t1 - t0)) * innerW;
  const y = (p: number) => M.top + (1 - (p - yMin) / (yMax - yMin)) * innerH;
  const barW = Math.max(1, innerW / bars.length);

  const shown = bars.slice(0, cursor + 1);
  const path = shown.map((b, i) => `${i ? "L" : "M"}${(x(b.t) + barW / 2).toFixed(1)},${y(b.c).toFixed(1)}`).join("");

  const ticks = Array.from({ length: 5 }, (_, i) => yMin + ((i + 0.5) * (yMax - yMin)) / 5);
  const timeTicks = bars.filter((b) => new Date(b.t).getUTCHours() % (width < 520 ? 12 : 6) === 0);

  const labels = spread(
    scenarios.map((s, i) => ({ y: s.liquidationPrice === null ? -1 : y(s.liquidationPrice), i })).filter((l) => l.y >= 0),
    14,
    M.top + 6,
    M.top + innerH - 2,
  );

  return (
    <div ref={ref} className="w-full">
      {width > 0 && (
        <svg
          width={width}
          height={height}
          role="img"
          aria-label={`${event.symbol} hourly mark price around earnings on ${event.date}, with liquidation levels for each scenario`}
          className="block"
        >
          <rect
            x={x(event.windowStart)}
            y={M.top}
            width={Math.max(0, x(Math.min(event.windowEnd, t1)) - x(event.windowStart))}
            height={innerH}
            fill="var(--accent)"
            opacity={0.07}
          />
          <text x={x(event.windowStart) + 4} y={M.top + 12} className="fill-muted text-[10px]">
            Earnings window
          </text>

          {ticks.map((p) => {
            const ty = y(p);
            const hideLabel = labels.some((l) => Math.abs(l.y - ty) < 14);
            return (
              <g key={p}>
                <line x1={M.left} x2={M.left + innerW} y1={ty} y2={ty} stroke="var(--border)" strokeWidth={1} />
                {!hideLabel && (
                  <text x={M.left + innerW + 6} y={ty + 3} className="fill-faint font-mono text-[10px]">
                    {price(p)}
                  </text>
                )}
              </g>
            );
          })}
          {timeTicks.map((b) => {
            const d = new Date(b.t);
            const h = d.getUTCHours();
            return (
              <text key={b.t} x={x(b.t)} y={height - 8} textAnchor="middle" className="fill-faint font-mono text-[10px]">
                {h === 0 ? d.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" }) : `${String(h).padStart(2, "0")}:00`}
              </text>
            );
          })}

          {shown.map((b) => (
            <line
              key={b.t}
              x1={x(b.t) + barW / 2}
              x2={x(b.t) + barW / 2}
              y1={y(b.h)}
              y2={y(b.l)}
              stroke="var(--muted)"
              strokeWidth={Math.max(1, Math.min(4, barW * 0.5))}
              opacity={0.6}
            />
          ))}
          <path d={path} fill="none" stroke="var(--fg)" strokeWidth={1.75} strokeLinejoin="round" />

          {scenarios.map((s, i) => {
            if (s.liquidationPrice === null) return null;
            const style = SCENARIO_STYLES[i % SCENARIO_STYLES.length];
            const hit = s.liquidatedIndex !== null && s.liquidatedIndex <= cursor;
            const ly = y(s.liquidationPrice);
            return (
              <g key={s.id}>
                <line
                  x1={M.left}
                  x2={M.left + innerW}
                  y1={ly}
                  y2={ly}
                  stroke={style.stroke}
                  strokeDasharray={style.dash}
                  strokeWidth={hit ? 2 : 1.5}
                  opacity={hit ? 1 : 0.85}
                />
                {hit && s.liquidatedIndex !== null && (
                  <g transform={`translate(${x(bars[s.liquidatedIndex].t) + barW / 2},${ly})`}>
                    <circle r={7} fill="var(--bg)" stroke={style.stroke} strokeWidth={2} />
                    <path d="M-3,-3L3,3M3,-3L-3,3" stroke={style.stroke} strokeWidth={2} />
                  </g>
                )}
              </g>
            );
          })}
          {labels.map(({ y: ly, i }) => {
            const s = scenarios[i];
            const style = SCENARIO_STYLES[i % SCENARIO_STYLES.length];
            return (
              <text key={s.id} x={M.left + innerW + 6} y={ly + 3} className="font-mono text-[10px] font-semibold" fill={style.stroke}>
                {price(s.liquidationPrice)}
              </text>
            );
          })}

          {cursor >= entry.index && (() => {
            const ex = x(entry.t) + barW / 2;
            const ey = y(entry.price);
            const placeRight = ex - M.left < 96;
            const lx = placeRight ? Math.min(M.left + innerW - 4, ex + 6) : Math.max(M.left + 4, ex - 6);
            const ly = Math.min(M.top + innerH - 4, Math.max(M.top + 12, ey - 8 < M.top + 12 ? ey + 14 : ey - 8));
            return (
              <g>
                <circle cx={ex} cy={ey} r={4} fill="var(--accent)" />
                <text
                  x={lx}
                  y={ly}
                  textAnchor={placeRight ? "start" : "end"}
                  stroke="var(--surface)"
                  strokeWidth={3}
                  paintOrder="stroke"
                  className="fill-fg font-mono text-[10px]"
                >
                  Entry {price(entry.price)}
                </text>
              </g>
            );
          })()}
          {shown.length > 0 && (
            <line
              x1={x(shown[shown.length - 1].t) + barW / 2}
              x2={x(shown[shown.length - 1].t) + barW / 2}
              y1={M.top}
              y2={M.top + innerH}
              stroke="var(--border-strong)"
              strokeWidth={1}
            />
          )}
        </svg>
      )}
      {width === 0 && <div style={{ height: 380 }} />}
    </div>
  );
}
