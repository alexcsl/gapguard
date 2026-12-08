"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import type { ReplayResponse, ReplayScenario } from "@/lib/web/api-types";
import { pct, price, shortDate, signedPct, usd, utcDateTime, utcTime } from "@/lib/web/format";
import { REPLAY_EVENTS, type ReplayEvent } from "@/lib/web/replay-events";
import { ReplayChart, SCENARIO_STYLES } from "./replay-chart";
import { buttonClass, focusRing, Panel, Skeleton } from "./ui";

type Load = { status: "loading" } | { status: "error"; message: string } | { status: "ready"; data: ReplayResponse };

const STEP_MS = 160;

function outcome(s: ReplayScenario, cursor: number, end: number): { text: string; tone: "danger" | "safe" | "muted" } {
  if (s.liquidatedIndex !== null && s.liquidatedIndex <= cursor) {
    return { text: `Liquidated at ${utcTime(s.liquidatedAt!)}, ${shortDate(s.liquidatedAt!)}`, tone: "danger" };
  }
  if (cursor < end) return { text: "Holding", tone: "muted" };
  if (s.liquidationPrice === null) return { text: "Survived, no liquidation price", tone: "safe" };
  return { text: `Survived, closest ${pct(s.closestDistance)} from liquidation`, tone: "safe" };
}

function summary(data: ReplayResponse): string {
  return data.scenarios
    .map((s) => {
      const name = s.kind === "original" ? "Original" : s.label;
      return s.liquidatedAt !== null ? `${name}: liquidated at ${utcTime(s.liquidatedAt)}.` : `${name}: survived.`;
    })
    .join(" ");
}

function prefersReducedMotion() {
  return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function ReplayView() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const selected: ReplayEvent = REPLAY_EVENTS.find((e) => e.id === params.get("e")) ?? REPLAY_EVENTS[0];
  const startAtEnd = params.get("at") === "end";
  const [load, setLoad] = useState<Load>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const [cursor, setCursor] = useState(0);
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    setLoad({ status: "loading" });
    setPlaying(false);
    fetch(`/api/replay?symbol=${selected.symbol}&event=${selected.date}`, { signal: controller.signal })
      .then(async (r) => {
        const body = await r.json();
        if (!r.ok) throw new Error(body.error ?? `Replay failed (HTTP ${r.status}).`);
        return body as ReplayResponse;
      })
      .then((data) => {
        setLoad({ status: "ready", data });
        setCursor(startAtEnd ? data.bars.length - 1 : data.entry.index);
      })
      .catch((e: Error) => {
        if (!controller.signal.aborted) setLoad({ status: "error", message: e.message });
      });
    return () => controller.abort();
  }, [selected.symbol, selected.date, attempt, startAtEnd]);

  const data = load.status === "ready" ? load.data : null;
  const end = data ? data.bars.length - 1 : 0;

  useEffect(() => {
    if (!playing || !data) return;
    if (cursor >= end) {
      setPlaying(false);
      return;
    }
    const id = setTimeout(() => setCursor((c) => Math.min(end, c + 1)), STEP_MS);
    return () => clearTimeout(id);
  }, [playing, cursor, end, data]);

  const play = useCallback(() => {
    if (!data) return;
    if (prefersReducedMotion()) {
      setCursor(end);
      return;
    }
    if (cursor >= end) setCursor(data.entry.index);
    setPlaying(true);
  }, [data, cursor, end]);

  const choose = (e: ReplayEvent) => router.replace(`${pathname}?e=${e.id}`, { scroll: false });

  useEffect(() => {
    if (!data) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target instanceof Element ? e.target : null;
      if (target?.closest("input, textarea, select, [contenteditable='true']")) return;
      if (e.key === " ") {
        if (target?.closest("button, a")) return;
        e.preventDefault();
        if (playing) setPlaying(false);
        else play();
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        setPlaying(false);
        setCursor((c) => Math.max(0, c - 1));
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        setPlaying(false);
        setCursor((c) => Math.min(end, c + 1));
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [data, playing, play, end]);

  return (
    <div className="space-y-5 pt-6">
      <div className="space-y-1">
        <h1 className="text-3xl font-semibold tracking-tighter sm:text-4xl">Replay an earnings gap</h1>
        <p className="max-w-2xl text-sm text-muted">
          A simulated 10x position opened at the last Phoenix mark before the report, played through the hourly mark price.
          Compare the original with the fixes Gapguard would have offered before the close.
        </p>
      </div>

      <div role="group" aria-label="Event" className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {REPLAY_EVENTS.map((e) => {
          const active = e.id === selected.id;
          return (
            <button
              key={e.id}
              type="button"
              aria-pressed={active}
              onClick={() => choose(e)}
              className={`rounded-lg border p-3 text-left ${focusRing} ${active ? "border-accent bg-surface" : "border-border bg-surface/50 hover:bg-surface"}`}
            >
              <span className="flex items-baseline justify-between gap-2">
                <span className="font-mono font-semibold">{e.symbol}</span>
                <span className="text-xs text-muted">{shortDate(`${e.date}T12:00:00Z`)}</span>
              </span>
              <span className="block truncate text-xs text-muted">{e.name}, after close</span>
              <span className={`mt-1 block text-xs ${e.side === "long" ? "text-safe" : "text-danger"}`}>10x {e.side}</span>
            </button>
          );
        })}
      </div>

      {load.status === "loading" && (
        <Panel className="space-y-3 p-4" >
          <Skeleton className="h-5 w-2/3" />
          <Skeleton className="h-72 w-full" />
          <span className="sr-only" role="status">Loading replay</span>
        </Panel>
      )}

      {load.status === "error" && (
        <Panel className="space-y-3 p-4">
          <h2 className="font-semibold text-danger" role="alert">
            Could not load this replay
          </h2>
          <p className="text-sm">{load.message}</p>
          <button type="button" className={buttonClass.secondary} onClick={() => setAttempt((a) => a + 1)}>
            Try again
          </button>
        </Panel>
      )}

      {data && (
        <>
          <Panel className="overflow-hidden">
            <div className="flex flex-wrap items-baseline justify-between gap-3 border-b border-border px-4 py-3">
              <div>
                <h2 className="font-semibold">
                  {data.event.symbol} earnings, {shortDate(`${data.event.date}T12:00:00Z`)} after close
                </h2>
                <p className="text-xs text-muted">
                  {usd(data.notional)} {data.event.side} at {data.leverage}x, entered in the {utcDateTime(data.entry.t)} candle at{" "}
                  {price(data.entry.price)}. Worst move{" "}
                  <span className={data.worstMove < 0 ? "text-danger" : "text-safe"}>{signedPct(data.worstMove)}</span> by{" "}
                  {utcTime(data.bars[data.worstIndex].t)}.
                </p>
              </div>
              <p className="font-mono text-xs text-muted">{data.bars[cursor] ? utcDateTime(data.bars[cursor].t) : ""}</p>
            </div>
            <div className="px-2 pt-2 sm:px-4">
              <ReplayChart data={data} cursor={cursor} />
            </div>
            <div className="flex flex-wrap items-center gap-2 border-t border-border px-4 py-3">
              {playing ? (
                <button type="button" className={`${buttonClass.primary} min-w-24`} onClick={() => setPlaying(false)}>
                  Pause
                </button>
              ) : (
                <button type="button" className={`${buttonClass.primary} min-w-24`} onClick={play}>
                  {cursor >= end ? "Replay" : "Play"}
                </button>
              )}
              <button
                type="button"
                className={buttonClass.secondary}
                aria-label="Step back one hour"
                onClick={() => {
                  setPlaying(false);
                  setCursor((c) => Math.max(0, c - 1));
                }}
              >
                -1h
              </button>
              <button
                type="button"
                className={buttonClass.secondary}
                aria-label="Step forward one hour"
                onClick={() => {
                  setPlaying(false);
                  setCursor((c) => Math.min(end, c + 1));
                }}
              >
                +1h
              </button>
              <label className="flex min-w-40 flex-1 items-center gap-2 text-xs text-muted">
                <span>Time</span>
                <input
                  type="range"
                  min={0}
                  max={end}
                  value={cursor}
                  onChange={(e) => {
                    setPlaying(false);
                    setCursor(Number(e.target.value));
                  }}
                  aria-valuetext={data.bars[cursor] ? utcDateTime(data.bars[cursor].t) : undefined}
                  className={`h-10 flex-1 accent-[var(--accent)] ${focusRing}`}
                />
              </label>
            </div>
          </Panel>

          <Panel className="overflow-hidden">
            <div className="border-b border-border px-4 py-3" aria-live="polite">
              <h2 className="font-semibold">{cursor >= end ? summary(data) : playing ? "Running the event hour by hour" : "Press Play to run the event"}</h2>
              <p className="text-xs text-muted">
                Fixes are the ones Gapguard computes from history before the event ({data.historySamples} past earnings on record).
                Times are the start of the 1h candle that crossed the level.
              </p>
            </div>
            <ul className="divide-y divide-border">
              {data.scenarios.map((s, i) => {
                const style = SCENARIO_STYLES[i % SCENARIO_STYLES.length];
                const o = outcome(s, cursor, end);
                return (
                  <li key={s.id} className="grid grid-cols-[1.5rem_1fr] gap-x-3 gap-y-1 px-4 py-3 sm:grid-cols-[1.5rem_minmax(9rem,1fr)_7rem_6rem_minmax(12rem,1.4fr)] sm:items-center">
                    <svg viewBox="0 0 24 8" className="h-2 w-6" aria-hidden>
                      <line x1="0" x2="24" y1="4" y2="4" stroke={style.stroke} strokeWidth="2.5" strokeDasharray={style.dash} />
                    </svg>
                    <span className="font-medium">{s.kind === "original" ? `Original ${data.leverage}x ${data.event.side}` : s.label}</span>
                    <span className="col-start-2 font-mono text-sm sm:col-start-auto sm:text-right">
                      <span className="text-xs text-muted sm:hidden">Liq </span>
                      {price(s.liquidationPrice)}
                    </span>
                    <span className="col-start-2 font-mono text-sm text-muted sm:col-start-auto sm:text-right">{pct(s.distance)} away</span>
                    <span
                      className={`col-start-2 inline-flex items-center gap-1.5 text-sm sm:col-start-auto ${o.tone === "danger" ? "text-danger" : o.tone === "safe" ? "text-safe" : "text-muted"}`}
                    >
                      {o.tone === "danger" && (
                        <svg viewBox="0 0 12 12" className="h-3 w-3" aria-hidden>
                          <path d="M2 2l8 8M10 2l-8 8" stroke="currentColor" strokeWidth="2" />
                        </svg>
                      )}
                      {o.tone === "safe" && (
                        <svg viewBox="0 0 12 12" className="h-3 w-3" aria-hidden>
                          <path d="M2 6.5l2.5 2.5L10 3.5" fill="none" stroke="currentColor" strokeWidth="2" />
                        </svg>
                      )}
                      {o.text}
                    </span>
                  </li>
                );
              })}
            </ul>
            <p className="border-t border-border px-4 py-3 text-xs text-muted">
              Source: Phoenix 1h mark candles ({data.source === "phoenix_live" ? "live API" : "saved fixture"}). Maintenance margin{" "}
              {pct(data.maintenanceRatio)} of notional from market metadata.
            </p>
          </Panel>
        </>
      )}
    </div>
  );
}
