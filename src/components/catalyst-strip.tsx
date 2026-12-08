"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import type { CatalystsResponse, UpcomingCatalyst } from "@/lib/web/api-types";
import { countdown, utcDateTime } from "@/lib/web/format";
import { useNow } from "@/lib/web/use-now";
import { oddsForCatalyst } from "@/lib/kalshi";
import { MacroOddsLine, useMacroOdds } from "./macro-odds";
import { buttonClass, focusRing, Skeleton } from "./ui";

type State = { status: "loading" } | { status: "error"; message: string } | { status: "ready"; catalysts: UpcomingCatalyst[] };

function macroTitle(label: string): string {
  if (label.includes("FOMC")) return "FOMC";
  if (label.includes("CPI")) return "CPI";
  return "MACRO";
}

function kindLabel(c: UpcomingCatalyst): string {
  if (c.kind === "macro") return "Macro";
  return c.time === "amc" ? "Earnings, after close" : c.time === "bmo" ? "Earnings, before open" : "Earnings, time not set";
}

const FADE = "48px";

const iconButton = `inline-flex h-9 w-9 items-center justify-center rounded-lg border border-border text-muted hover:bg-surface-2 hover:text-fg disabled:pointer-events-none disabled:opacity-35 ${focusRing}`;

export function CatalystStrip() {
  const [state, setState] = useState<State>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const now = useNow();
  const odds = useMacroOdds();
  const railRef = useRef<HTMLUListElement>(null);
  const [ends, setEnds] = useState({ start: true, end: true });

  const measure = useCallback(() => {
    const rail = railRef.current;
    if (!rail) return;
    const atStart = rail.scrollLeft <= 1;
    const atEnd = rail.scrollLeft + rail.clientWidth >= rail.scrollWidth - 1;
    rail.style.setProperty("--fl", atStart ? "0px" : FADE);
    rail.style.setProperty("--fr", atEnd ? "0px" : FADE);
    setEnds((prev) => (prev.start === atStart && prev.end === atEnd ? prev : { start: atStart, end: atEnd }));
  }, []);

  const ready = state.status === "ready" && state.catalysts.length > 0;

  useEffect(() => {
    const rail = railRef.current;
    if (!ready || !rail) return;
    let frame = 0;
    const schedule = () => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        measure();
      });
    };
    measure();
    rail.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    return () => {
      cancelAnimationFrame(frame);
      rail.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
    };
  }, [ready, measure]);

  const page = (dir: 1 | -1) => {
    const rail = railRef.current;
    if (!rail) return;
    const smooth = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    rail.scrollBy({ left: dir * rail.clientWidth * 0.8, behavior: smooth ? "smooth" : "auto" });
  };

  useEffect(() => {
    let cancelled = false;
    fetch("/api/catalysts")
      .then(async (r) => {
        const body = await r.json();
        if (!r.ok) throw new Error(body.error ?? "Could not load catalysts.");
        return body as CatalystsResponse;
      })
      .then((body) => !cancelled && setState({ status: "ready", catalysts: body.catalysts }))
      .catch((e: Error) => !cancelled && setState({ status: "error", message: e.message }));
    return () => {
      cancelled = true;
    };
  }, [attempt]);

  return (
    <section aria-labelledby="upcoming-heading" className="space-y-6">
      <div className="flex items-end justify-between gap-4">
        <h2 id="upcoming-heading" className="text-2xl font-semibold tracking-tight sm:text-3xl">
          Next catalysts
        </h2>
        <div className="flex shrink-0 gap-2">
          <button type="button" aria-label="Previous" className={iconButton} disabled={!ready || ends.start} onClick={() => page(-1)}>
            <svg viewBox="0 0 16 16" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
              <path d="M10 4l-4 4 4 4" />
            </svg>
          </button>
          <button type="button" aria-label="Next" className={iconButton} disabled={!ready || ends.end} onClick={() => page(1)}>
            <svg viewBox="0 0 16 16" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
              <path d="M6 4l4 4-4 4" />
            </svg>
          </button>
        </div>
      </div>
      {state.status === "loading" && (
        <ul className="flex gap-3 overflow-hidden" aria-busy="true" aria-label="Loading catalysts">
          {Array.from({ length: 5 }, (_, i) => (
            <li key={i} className="gg-glass w-60 shrink-0 rounded-2xl p-4">
              <Skeleton className="h-4 w-12" />
              <Skeleton className="mt-2 h-3 w-28" />
              <Skeleton className="mt-2 h-3 w-20" />
            </li>
          ))}
        </ul>
      )}
      {state.status === "error" && (
        <div className="flex items-center justify-between gap-3 rounded-lg border border-border bg-surface p-3 text-sm">
          <span className="text-muted">Catalysts unavailable: {state.message}</span>
          <button type="button" className={buttonClass.ghost} onClick={() => setAttempt((a) => a + 1)}>
            Retry
          </button>
        </div>
      )}
      {state.status === "ready" &&
        (state.catalysts.length === 0 ? (
          <p className="rounded-lg border border-border bg-surface p-3 text-sm text-muted">No scheduled catalysts found.</p>
        ) : (
          <ul ref={railRef} className="gg-rail -mx-1" tabIndex={0} aria-label="Upcoming catalysts, scroll sideways">
            {state.catalysts.map((c) => {
              const o = c.kind === "macro" && odds ? oddsForCatalyst(odds, c.label, c.endsAt) : null;
              return (
                <li
                  key={`${c.symbol}-${c.startsAt}-${c.label}`}
                  className="gg-glass group relative w-60 shrink-0 snap-start rounded-2xl p-4 transition-colors duration-150 hover:border-border-strong"
                >
                  <div className="flex items-baseline justify-between gap-2 font-mono">
                    {c.kind === "macro" ? (
                      <span className="truncate text-sm font-semibold">{macroTitle(c.label)}</span>
                    ) : (
                      <Link
                        href={`/m/${c.symbol}`}
                        className={`truncate rounded text-sm font-semibold after:absolute after:inset-0 after:rounded-2xl group-hover:text-accent ${focusRing}`}
                      >
                        {c.symbol}
                      </Link>
                    )}
                    {now !== null && <span className="shrink-0 text-xs text-accent">{countdown(c.startsAt, c.endsAt, now)}</span>}
                  </div>
                  <p className="mt-1 truncate text-xs text-muted">{c.kind === "macro" ? c.label : c.name ?? c.label}</p>
                  <p className="mt-3 font-mono text-[11px] uppercase tracking-[0.14em] text-muted">{kindLabel(c)}</p>
                  <p className="mt-1 font-mono text-xs text-faint">{utcDateTime(c.startsAt)}</p>
                  {o && (
                    <div className="mt-3 border-t border-border pt-2">
                      <MacroOddsLine odds={o} compact />
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        ))}
      <p className="font-mono text-[11px] text-faint">Earnings from Phoenix market metadata, macro from BLS and the Fed, odds from Kalshi</p>
    </section>
  );
}
