"use client";

import { createTimeline, svg, utils } from "animejs";
import Link from "next/link";
import { useEffect, useRef } from "react";

const BEFORE = "M16 104 L36 98 L52 101 L70 92 L88 95 L104 88 L122 93 L140 90 L156 97 L174 94 L190 86 L208 91 L226 89 L244 95 L262 92 L278 98 L290 100";
const AFTER = "M350 228 L366 236 L380 224 L396 231 L412 222 L428 229 L446 218 L464 224";
const CUT_X = 262;
const STOP_Y = 128;
const LIQ_Y = 150;
const LIQ_AFTER_Y = 272;

/** The product in one picture: a stop and a liquidation price that a gap skips, and the cut that moves liquidation out of reach. */
export function GapHero() {
  const root = useRef<SVGSVGElement>(null);

  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const q = (s: string) => el.querySelectorAll<SVGElement>(s);
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      utils.set(q("[data-liq-new]"), { translateY: LIQ_AFTER_Y - LIQ_Y });
      return;
    }

    const lines = svg.createDrawable(q("[data-level], [data-before], [data-gap], [data-after]"));
    const reset = () => {
      utils.set(q("[data-pop]"), { opacity: 0 });
      utils.set(q("[data-liq-new]"), { translateY: 0 });
      utils.set(lines, { draw: "0 0" });
    };
    reset();
    const tl = createTimeline({ loop: true, loopDelay: 400, defaults: { ease: "out(3)" } })
      .add(q("[data-scene]"), { opacity: [0, 1], duration: 300 }, 0)
      .add(svg.createDrawable(q("[data-level]")), { draw: ["0 0", "0 1"], duration: 700 }, 0)
      .add(q("[data-label]"), { opacity: [0, 1], duration: 400 }, 200)
      .add(svg.createDrawable(q("[data-before]")), { draw: ["0 0", "0 1"], duration: 1500, ease: "inOut(2)" }, 300)
      .add(q("[data-cut]"), { opacity: [0, 1], scale: [0.6, 1], duration: 500, ease: "outBack(2)" }, 1350)
      .add(q("[data-liq-new]"), { translateY: [0, LIQ_AFTER_Y - LIQ_Y], duration: 900, ease: "inOut(3)" }, 1550)
      .add(q("[data-ghost]"), { opacity: [0, 1], duration: 300 }, 1550)
      .add(q("[data-band]"), { opacity: [0, 1], duration: 500 }, 1900)
      .add(svg.createDrawable(q("[data-gap]")), { draw: ["0 0", "0 1"], duration: 380, ease: "in(2)" }, 2450)
      .add(q("[data-skip]"), { opacity: [0, 1], scale: [0.4, 1], duration: 350, ease: "outBack(3)" }, 2600)
      .add(svg.createDrawable(q("[data-after]")), { draw: ["0 0", "0 1"], duration: 900 }, 2830)
      .add(q("[data-result]"), { opacity: [0, 1], translateY: [6, 0], duration: 500 }, 3000)
      .add(q("[data-scene]"), { opacity: [1, 0], duration: 600, ease: "in(2)" }, 7400)
      .call(reset, 8050);
    return () => {
      tl.revert();
    };
  }, []);

  return (
    <figure className="gg-hero-chart relative overflow-hidden rounded-2xl border border-border bg-surface">
      <div className="flex items-center justify-between border-b border-border px-4 py-3 text-xs">
        <span className="font-mono font-semibold">CRM-PERP</span>
        <span className="text-muted">10x long into earnings</span>
      </div>
      <svg ref={root} viewBox="0 0 480 300" className="block w-full" role="img" aria-labelledby="gap-hero-title">
        <title id="gap-hero-title">
          A 10x long drifts above its stop-loss and liquidation price. The market closes for earnings and reopens 13% lower, past both.
          Gapguard cut the position to 5x an hour before the close, which moved its liquidation price below the gap.
        </title>
        <g data-scene>
        <g stroke="var(--border)" strokeWidth="1">
          {[56, 96, 136, 176, 216, 256].map((y) => (
            <line key={y} x1="0" x2="480" y1={y} y2={y} strokeDasharray="2 6" />
          ))}
        </g>

        <rect data-band data-pop x="290" y="0" width="60" height="300" fill="var(--surface-2)" />
        <text data-band data-pop x="320" y="22" textAnchor="middle" className="fill-muted text-[10px]">
          closed
        </text>

        <line data-level x1="16" x2="464" y1={STOP_Y} y2={STOP_Y} stroke="var(--warn)" strokeWidth="1.25" strokeDasharray="5 4" />
        <text data-label x="16" y={STOP_Y - 6} className="fill-warn text-[11px] font-medium">
          Stop-loss
        </text>

        <line data-ghost data-pop x1={CUT_X} x2="464" y1={LIQ_Y} y2={LIQ_Y} stroke="var(--danger)" strokeOpacity="0.35" strokeWidth="1.25" strokeDasharray="2 4" />
        <line data-level x1="16" x2={CUT_X} y1={LIQ_Y} y2={LIQ_Y} stroke="var(--danger)" strokeWidth="1.5" />
        <g data-liq-new>
          <line data-level x1={CUT_X} x2="464" y1={LIQ_Y} y2={LIQ_Y} stroke="var(--danger)" strokeWidth="1.5" />
        </g>
        <text data-label x="16" y={LIQ_Y + 16} className="fill-danger text-[11px] font-medium">
          Liquidation
        </text>
        <text data-result data-pop x="464" y={LIQ_AFTER_Y - 7} textAnchor="end" className="fill-danger text-[11px] font-medium">
          Liquidation after the cut
        </text>

        <path data-before d={BEFORE} fill="none" stroke="var(--fg)" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
        <path data-gap d="M290 100 L350 228" fill="none" stroke="var(--danger)" strokeWidth="1.5" strokeDasharray="3 4" />
        <path data-after d={AFTER} fill="none" stroke="var(--fg)" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />

        <g data-cut data-pop style={{ transformOrigin: `${CUT_X}px 92px` }}>
          <line x1={CUT_X} x2={CUT_X} y1="56" y2="92" stroke="var(--accent)" strokeWidth="1.5" />
          <circle cx={CUT_X} cy="92" r="5" fill="var(--accent)" />
          <circle cx={CUT_X} cy="92" r="10" fill="none" stroke="var(--accent)" strokeOpacity="0.4" />
          <text x={CUT_X - 8} y="48" textAnchor="end" className="fill-accent text-[11px] font-semibold">
            Gapguard cuts to 5x
          </text>
        </g>

        {[
          [303, STOP_Y],
          [313, LIQ_Y],
        ].map(([x, y]) => (
          <g key={y} data-skip data-pop style={{ transformOrigin: `${x}px ${y}px` }} stroke="var(--danger)" strokeWidth="1.75">
            <path d={`M${x - 4} ${y - 4} L${x + 4} ${y + 4} M${x + 4} ${y - 4} L${x - 4} ${y + 4}`} />
          </g>
        ))}

        <g data-result data-pop>
          <text x="358" y="180" className="fill-safe text-[11px] font-medium">
            Position survives
          </text>
          <text x="358" y="204" className="fill-danger font-mono text-[15px] font-semibold">
            -13.0%
          </text>
        </g>
        </g>
      </svg>
      <figcaption className="border-t border-border px-4 py-3 text-xs text-muted">
        Schematic of CRM&apos;s Dec 2 report.{" "}
        <Link href="/replay" className="text-accent hover:underline">
          Replay the real candles
        </Link>
      </figcaption>
    </figure>
  );
}
