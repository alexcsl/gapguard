"use client";

import { createTimeline, svg, utils } from "animejs";
import Link from "next/link";
import { useCallback, useEffect, useId, useRef, useState, useSyncExternalStore } from "react";

const BEFORE = "M16 104 L36 98 L52 101 L70 92 L88 95 L104 88 L122 93 L140 90 L156 97 L174 94 L190 86 L208 91 L226 89 L244 95 L262 92 L278 98 L290 100";
const AFTER = "M350 228 L366 236 L380 224 L396 231 L412 222 L428 229 L446 218 L464 224";
const CUT_X = 262;
const STOP_Y = 128;
const LIQ_Y = 150;
const LIQ_AFTER_Y = 272;

const STOP_CLIP_W = 448;
const GAP_CLIP_H = 136;

function subscribeReducedMotion(cb: () => void) {
  const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
  mq.addEventListener("change", cb);
  return () => mq.removeEventListener("change", cb);
}

const getReducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** The product in one picture: a stop and a liquidation price that a gap skips, and the cut that moves liquidation out of reach. */
export function GapHero() {
  const figureRef = useRef<HTMLElement>(null);
  const root = useRef<SVGSVGElement>(null);
  const tlRef = useRef<ReturnType<typeof createTimeline> | null>(null);
  const userPausedRef = useRef(false);
  const inViewRef = useRef(true);
  const visibleRef = useRef(true);
  const [paused, setPaused] = useState(false);
  const reduced = useSyncExternalStore(subscribeReducedMotion, getReducedMotion, () => false);
  const clipPrefix = `gg${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const stopClipId = `${clipPrefix}-stop`;
  const gapClipId = `${clipPrefix}-gap`;

  const syncPlayback = useCallback(() => {
    const tl = tlRef.current;
    if (!tl) return;
    if (!userPausedRef.current && inViewRef.current && visibleRef.current) {
      tl.play();
    } else {
      tl.pause();
    }
  }, []);

  const togglePaused = () => {
    const next = !userPausedRef.current;
    userPausedRef.current = next;
    setPaused(next);
    syncPlayback();
  };

  useEffect(() => {
    const el = root.current;
    const fig = figureRef.current;
    if (!el || !fig) return;
    const q = (s: string) => el.querySelectorAll<SVGElement>(s);
    if (reduced) {
      const liqNew = q("[data-liq-new]");
      utils.set(liqNew, { translateY: LIQ_AFTER_Y - LIQ_Y });
      return () => {
        utils.set(liqNew, { translateY: 0 });
      };
    }

    const solidEls = Array.from(q("[data-level], [data-before], [data-after]"));
    const savedAttrs = solidEls.map((node) => ({
      node,
      pathLength: node.getAttribute("pathLength"),
      draw: node.getAttribute("draw"),
      dasharray: node.getAttribute("stroke-dasharray"),
      dashoffset: node.getAttribute("stroke-dashoffset"),
      linecap: node.style.strokeLinecap,
    }));

    const solidLevels = svg.createDrawable(q("[data-level]"));
    const beforeLine = svg.createDrawable(q("[data-before]"));
    const afterLine = svg.createDrawable(q("[data-after]"));
    const solidDrawables = [...solidLevels, ...beforeLine, ...afterLine];
    const stopClip = q("[data-stop-clip]");
    const gapClip = q("[data-gap-clip]");

    const reset = () => {
      utils.set(q("[data-pop], [data-label]"), { opacity: 0 });
      utils.set(q("[data-liq-new]"), { translateY: 0 });
      utils.set(solidDrawables, { draw: "0 0" });
      utils.set(stopClip, { width: 0 });
      utils.set(gapClip, { height: 0 });
    };
    reset();
    const tl = createTimeline({ loop: true, loopDelay: 400, defaults: { ease: "out(3)" } })
      .add(q("[data-scene]"), { opacity: [0, 1], duration: 300 }, 0)
      .add(solidLevels, { draw: ["0 0", "0 1"], duration: 700 }, 0)
      .add(stopClip, { width: [0, STOP_CLIP_W], duration: 700 }, 0)
      .add(q("[data-label]"), { opacity: [0, 1], duration: 400 }, 200)
      .add(beforeLine, { draw: ["0 0", "0 1"], duration: 1500, ease: "inOut(2)" }, 300)
      .add(q("[data-cut]"), { opacity: [0, 1], scale: [0.6, 1], duration: 500, ease: "outBack(2)" }, 1350)
      .add(q("[data-liq-new]"), { translateY: [0, LIQ_AFTER_Y - LIQ_Y], duration: 900, ease: "inOut(3)" }, 1550)
      .add(q("[data-ghost]"), { opacity: [0, 1], duration: 300 }, 1550)
      .add(q("[data-band]"), { opacity: [0, 1], duration: 500 }, 1900)
      .add(gapClip, { height: [0, GAP_CLIP_H], duration: 380, ease: "in(2)" }, 2450)
      .add(q("[data-skip]"), { opacity: [0, 1], scale: [0.4, 1], duration: 350, ease: "outBack(3)" }, 2600)
      .add(afterLine, { draw: ["0 0", "0 1"], duration: 900 }, 2830)
      .add(q("[data-result]"), { opacity: [0, 1], translateY: [6, 0], duration: 500 }, 3000)
      .add(q("[data-scene]"), { opacity: [1, 0], duration: 600, ease: "in(2)" }, 7400)
      .call(reset, 8050);

    tlRef.current = tl;
    visibleRef.current = !document.hidden;
    syncPlayback();

    const io = new IntersectionObserver(
      (entries) => {
        inViewRef.current = entries.some((entry) => entry.isIntersecting);
        syncPlayback();
      },
      { threshold: 0.05 },
    );
    io.observe(fig);

    const onVisibility = () => {
      visibleRef.current = !document.hidden;
      syncPlayback();
    };
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      io.disconnect();
      document.removeEventListener("visibilitychange", onVisibility);
      tlRef.current = null;
      tl.revert();
      utils.set(q("[data-scene], [data-pop], [data-label]"), { opacity: 1 });
      utils.set(q("[data-liq-new]"), { translateY: 0 });
      utils.set(stopClip, { width: STOP_CLIP_W });
      utils.set(gapClip, { height: GAP_CLIP_H });
      const restoreAttr = (node: SVGElement, name: string, value: string | null) => {
        if (value === null) node.removeAttribute(name);
        else node.setAttribute(name, value);
      };
      for (const saved of savedAttrs) {
        restoreAttr(saved.node, "pathLength", saved.pathLength);
        restoreAttr(saved.node, "draw", saved.draw);
        restoreAttr(saved.node, "stroke-dasharray", saved.dasharray);
        restoreAttr(saved.node, "stroke-dashoffset", saved.dashoffset);
        saved.node.style.strokeLinecap = saved.linecap;
      }
    };
  }, [reduced, syncPlayback]);

  return (
    <figure ref={figureRef} className="gg-hero-chart relative overflow-hidden rounded-2xl border border-border bg-surface">
      <div className="flex items-center justify-between gap-2 border-b border-border px-4 py-2.5 text-xs">
        <div className="flex items-center gap-2.5">
          <span className="font-mono font-semibold">CRM-PERP</span>
          <span className="text-muted">10x long into earnings</span>
        </div>
        {!reduced && (
          <button
            type="button"
            aria-pressed={paused}
            aria-label={paused ? "Play schematic animation" : "Pause schematic animation"}
            onClick={togglePaused}
            className="inline-flex h-7 items-center gap-1.5 rounded-md border border-border-control bg-surface-2 px-2 font-mono text-[11px] font-medium text-muted hover:text-fg"
          >
            {paused ? (
              <svg viewBox="0 0 10 10" className="h-2.5 w-2.5" fill="currentColor" aria-hidden>
                <path d="M2 1.5l6.5 3.5L2 8.5z" />
              </svg>
            ) : (
              <svg viewBox="0 0 10 10" className="h-2.5 w-2.5" fill="currentColor" aria-hidden>
                <path d="M2 1.5h2.2v7H2zM5.8 1.5H8v7H5.8z" />
              </svg>
            )}
            <span>{paused ? "Play" : "Pause"}</span>
          </button>
        )}
      </div>
      <svg ref={root} viewBox="0 0 480 300" className="block w-full" role="img" aria-labelledby="gap-hero-title">
        <title id="gap-hero-title">
          A 10x long drifts above its stop-loss and liquidation price. The market closes for earnings and reopens 13% lower, past both.
          Gapguard cut the position to 5x an hour before the close, which moved its liquidation price below the gap.
        </title>
        <defs>
          <clipPath id={stopClipId}>
            <rect data-stop-clip x="16" y={STOP_Y - 6} width={STOP_CLIP_W} height={12} />
          </clipPath>
          <clipPath id={gapClipId}>
            <rect data-gap-clip x="286" y="96" width={68} height={GAP_CLIP_H} />
          </clipPath>
        </defs>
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

        <line
          x1="16"
          x2="464"
          y1={STOP_Y}
          y2={STOP_Y}
          stroke="var(--warn)"
          strokeWidth="1.25"
          strokeDasharray="5 4"
          clipPath={`url(#${stopClipId})`}
        />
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
        <path
          data-gap
          d="M290 100 L350 228"
          fill="none"
          stroke="var(--danger)"
          strokeWidth="1.5"
          strokeDasharray="3 4"
          clipPath={`url(#${gapClipId})`}
        />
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
