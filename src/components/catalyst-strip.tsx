"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { CatalystsResponse, UpcomingCatalyst } from "@/lib/web/api-types";
import { countdown, utcDateTime } from "@/lib/web/format";
import { useNow } from "@/lib/web/use-now";
import { oddsForCatalyst } from "@/lib/kalshi";
import { MacroOddsLine, useMacroOdds } from "./macro-odds";
import { buttonClass, Skeleton } from "./ui";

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

export function CatalystStrip() {
  const [state, setState] = useState<State>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const now = useNow();
  const odds = useMacroOdds();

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
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between sm:gap-4">
        <div className="space-y-2">
          <p className="font-mono text-xs uppercase tracking-[0.18em] text-faint">Next on the calendar</p>
          <h2 id="upcoming-heading" className="text-2xl font-semibold tracking-tight sm:text-3xl">
            Upcoming catalysts on Phoenix
          </h2>
        </div>
        <span className="max-w-[44ch] text-xs text-muted">Earnings from Phoenix market metadata, macro from BLS and the Fed, odds from Kalshi</span>
      </div>
      {state.status === "loading" && (
        <ul className="flex gap-2 overflow-hidden" aria-busy="true" aria-label="Loading catalysts">
          {Array.from({ length: 5 }, (_, i) => (
            <li key={i} className="w-44 shrink-0 rounded-lg border border-border bg-surface p-3">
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
          <ul className="-mx-4 flex snap-x gap-2 overflow-x-auto px-4 pb-2 sm:mx-0 sm:px-0 sm:[mask-image:linear-gradient(to_right,black_calc(100%-3rem),transparent)]">
            {state.catalysts.map((c, i) => {
              const o = c.kind === "macro" && odds ? oddsForCatalyst(odds, c.label, c.endsAt) : null;
              return (
                <li
                  key={`${c.symbol}-${c.startsAt}-${c.label}`}
                  className="gg-enter w-48 shrink-0 snap-start rounded-lg border border-border bg-surface p-3 transition-colors duration-150 hover:border-border-strong"
                  style={{ "--i": i } as React.CSSProperties}
                >
                  <div className="flex items-baseline justify-between gap-2">
                    {c.kind === "macro" ? (
                      <span className="truncate font-mono text-sm font-semibold">{macroTitle(c.label)}</span>
                    ) : (
                      <Link href={`/m/${c.symbol}`} className="truncate font-mono text-sm font-semibold text-accent hover:underline">
                        {c.symbol}
                      </Link>
                    )}
                    {now !== null && <span className="shrink-0 text-xs text-muted">{countdown(c.startsAt, c.endsAt, now)}</span>}
                  </div>
                  <p className="mt-1 truncate text-xs text-muted">{c.kind === "macro" ? c.label : c.name ?? c.label}</p>
                  <p className="mt-2 text-xs">{kindLabel(c)}</p>
                  <p className="text-xs text-muted">{utcDateTime(c.startsAt)}</p>
                  {o && <MacroOddsLine odds={o} compact />}
                </li>
              );
            })}
          </ul>
        ))}
    </section>
  );
}
