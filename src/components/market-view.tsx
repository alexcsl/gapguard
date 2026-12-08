"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { oddsForCatalyst } from "@/lib/kalshi";
import { distanceAtLeverage, type Side } from "@/lib/risk/leverage";
import type { EventRisk, MarketRisk } from "@/lib/web/market";
import { evaluateEventRisk } from "@/lib/web/risk-api";
import { countdown, eventNoun, pct, price, signedPct, usd, utcDateTime } from "@/lib/web/format";
import { useNow } from "@/lib/web/use-now";
import { MacroOddsLine, useMacroOdds } from "./macro-odds";
import { MoveChart } from "./move-chart";
import { LevelBadge, Panel, Skeleton, buttonClass, focusRing } from "./ui";

export const BOT_URL = "https://t.me/Gapguard_SOL_Bot";

type State = { status: "loading" } | { status: "error"; message: string } | { status: "ready"; data: MarketRisk };

const KIND_LABEL: Record<EventRisk["kind"], string> = { earnings: "Earnings", weekend: "Weekend close" };

function segment(active: boolean) {
  return `h-9 flex-1 rounded-md px-3 text-sm font-medium ${active ? "bg-surface text-fg shadow-sm ring-1 ring-border-strong" : "text-muted hover:text-fg"} ${focusRing}`;
}

export function MarketView({ symbol }: { symbol: string }) {
  const [state, setState] = useState<State>({ status: "loading" });
  const [side, setSide] = useState<Side>(1);
  const [lev, setLev] = useState(5);
  const [kindIndex, setKindIndex] = useState(0);
  const now = useNow();
  const odds = useMacroOdds();

  useEffect(() => {
    let cancelled = false;
    setState({ status: "loading" });
    setKindIndex(0);
    fetch(`/api/market/${encodeURIComponent(symbol)}`)
      .then(async (r) => {
        const body = await r.json();
        if (!r.ok) throw new Error(body.error ?? "Could not load this market.");
        return body as MarketRisk;
      })
      .then((data) => {
        if (cancelled) return;
        const defaultIdx = data.events.findIndex((e) => e.samples > 0);
        setKindIndex(defaultIdx >= 0 ? defaultIdx : 0);
        setState({ status: "ready", data });
        setLev((l) => Math.min(l, data.maxLeverage));
      })
      .catch((e: Error) => !cancelled && setState({ status: "error", message: e.message }));
    return () => {
      cancelled = true;
    };
  }, [symbol]);

  const data = state.status === "ready" ? state.data : null;
  const ev = data?.events[kindIndex] ?? data?.events[0] ?? null;
  const result = useMemo(() => {
    if (!data || !ev) return null;
    const distance = distanceAtLeverage(lev, side, data.maintenance);
    const summary = evaluateEventRisk(data, ev, side, lev);
    const otherSideHit =
      summary.level !== "safe" &&
      summary.hits === 0 &&
      distance !== null &&
      ev.moves.some((m) => Math.abs(m.move) >= distance - 1e-12);
    return { distance, hits: summary.hits, n: summary.samples, level: summary.level, otherSideHit };
  }, [data, ev, lev, side]);

  if (state.status === "loading") {
    return (
      <div className="space-y-4 pt-8" aria-busy="true">
        <div>
          <Link href="/board" className={`text-sm text-muted hover:text-fg ${focusRing}`}>
            Markets
          </Link>
          <h1 className="mt-1 text-3xl font-semibold tracking-tighter sm:text-4xl">
            <span className="font-mono">{symbol}</span>
          </h1>
        </div>
        <Skeleton className="h-4 w-72" />
        <Skeleton className="h-64 w-full" />
        <p className="text-sm text-muted">Measuring every past earnings report and weekend for {symbol}. The first load can take up to a minute.</p>
      </div>
    );
  }
  if (state.status === "error") {
    return (
      <Panel className="mt-8 p-5">
        <p className="font-semibold">Could not load {symbol}</p>
        <p className="mt-1 text-sm text-muted">{state.message}</p>
        <Link href="/board" className={`${buttonClass.secondary} mt-4`}>
          Back to Markets
        </Link>
      </Panel>
    );
  }

  const d = state.data;
  const safe = ev ? (side > 0 ? ev.safeLong : ev.safeShort) : null;
  const sideWord = side > 0 ? "long" : "short";

  return (
    <div className="space-y-6 pt-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <Link href="/board" className={`text-sm text-muted hover:text-fg ${focusRing}`}>
            Markets
          </Link>
          <h1 className="mt-1 text-3xl font-semibold tracking-tighter sm:text-4xl">
            <span className="font-mono">{d.symbol}</span> {d.name && d.name !== d.symbol && <span className="text-muted">{d.name}</span>}
          </h1>
        </div>
        <dl className="flex flex-wrap gap-x-6 gap-y-1 text-sm">
          <div>
            <dt className="text-xs text-muted">Mark</dt>
            <dd className="font-mono">
              {price(d.mark)}{" "}
              {d.dayChange !== null && (
                <span className={d.dayChange <= -0.0005 ? "text-danger" : d.dayChange >= 0.0005 ? "text-safe" : "text-muted"}>{signedPct(d.dayChange)}</span>
              )}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-muted">Max leverage</dt>
            <dd className="font-mono">{d.maxLeverage}x</dd>
          </div>
          <div>
            <dt className="text-xs text-muted">Open interest</dt>
            <dd className="font-mono">{d.openInterestUsd !== null ? usd(d.openInterestUsd, true) : "n/a"}</dd>
          </div>
        </dl>
      </div>

      {d.events.length === 0 ? (
        <Panel className="p-5 text-sm text-muted">
          {d.symbol} trades around the clock with no market close, so Gapguard only tracks macro releases for it.
        </Panel>
      ) : (
        <Panel className="p-4 sm:p-5">
          <h2 className="font-semibold">Before you open a position</h2>
          <p className="mt-1 text-sm text-muted">Pick a side and leverage. Every past event for {d.symbol} is replayed against it.</p>
          <div className="mt-4 grid gap-4 md:grid-cols-[1fr_1.4fr]">
            <div className="space-y-4">
              <div className="flex rounded-lg bg-surface-2 p-1" role="group" aria-label="Side">
                <button type="button" className={segment(side > 0)} aria-pressed={side > 0} onClick={() => setSide(1)}>
                  Long
                </button>
                <button type="button" className={segment(side < 0)} aria-pressed={side < 0} onClick={() => setSide(-1)}>
                  Short
                </button>
              </div>
              {d.events.length > 1 && (
                <div className="flex rounded-lg bg-surface-2 p-1" role="group" aria-label="Event">
                  {d.events.map((e, i) => (
                    <button key={e.kind} type="button" className={segment(i === kindIndex)} aria-pressed={i === kindIndex} onClick={() => setKindIndex(i)}>
                      {KIND_LABEL[e.kind]}
                    </button>
                  ))}
                </div>
              )}
              <div>
                <label htmlFor="lev" className="flex items-baseline justify-between text-sm">
                  <span>Leverage</span>
                  <span className="font-mono text-lg font-semibold">{lev.toFixed(1)}x</span>
                </label>
                <input
                  id="lev"
                  type="range"
                  min={1}
                  max={d.maxLeverage}
                  step={0.5}
                  value={lev}
                  onChange={(e) => setLev(Number(e.target.value))}
                  className="mt-2 w-full accent-[var(--accent)]"
                />
              </div>
              {ev && result && (
                <div className="space-y-2 rounded-lg border border-border bg-surface-2 p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm">
                      Liquidated by a {result.distance !== null ? pct(result.distance) : "n/a"} {side > 0 ? "drop" : "rise"}
                    </span>
                    <LevelBadge level={result.level} />
                  </div>
                  <p className="text-lg font-semibold">
                    {result.n === 0
                      ? `No past ${eventNoun(ev.kind, 2)} on record`
                      : `${result.hits} of ${result.n} past ${eventNoun(ev.kind, result.n)} would have liquidated it`}
                  </p>
                  {result.otherSideHit && result.distance !== null && (
                    <p className="text-xs text-muted">
                      A past move the other way was larger than {pct(result.distance)}; gaps are treated as two-sided.
                    </p>
                  )}
                  {result.n > 0 && (
                    <p className="text-sm text-muted">
                      {safe !== null ? (
                        <>
                          Highest leverage that survived every one: <span className="font-mono text-fg">{safe.toFixed(1)}x {sideWord}</span>
                        </>
                      ) : (
                        <>Even 1.0x {sideWord} was liquidated by a past move.</>
                      )}
                    </p>
                  )}
                  {result.n > 0 && result.n < 3 && <p className="text-xs text-warn">Only {result.n} past {eventNoun(ev.kind, result.n)}; treat this as a rough guide.</p>}
                </div>
              )}
            </div>
            {ev && (
              <div>
                <p className="mb-1 text-xs text-muted">
                  Worst mark move per {eventNoun(ev.kind, 1)}. Median {pct(ev.p50)}, 90th percentile {pct(ev.p90)}, largest {pct(ev.max)}.
                </p>
                <MoveChart
                  moves={ev.moves}
                  distance={result?.distance ?? null}
                  side={side}
                  label={`Past ${eventNoun(ev.kind, 2)} for ${d.symbol}`}
                />
                <p className="mt-1 text-xs text-faint">
                  Phoenix mark candles (30m around CPI releases, 1h otherwise).
                  {ev.moves.some((m) => m.source === "nasdaq_daily_close_to_open") &&
                    ` Hatched bars are Nasdaq daily close-to-open gaps from before Phoenix listed ${d.symbol}; they miss after-hours extremes, so they can understate the move.`}
                </p>
              </div>
            )}
          </div>
        </Panel>
      )}

      <Panel className="overflow-hidden">
        <h2 className="border-b border-border px-4 py-3 text-sm font-semibold">Next 30 days</h2>
        {d.catalysts.length === 0 ? (
          <p className="px-4 py-3 text-sm text-muted">No scheduled catalysts.</p>
        ) : (
          <ul>
            {d.catalysts.map((c) => {
              const o = c.kind === "macro" && odds ? oddsForCatalyst(odds, c.label, c.endsAt) : null;
              return (
                <li key={`${c.label}-${c.startsAt}`} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-t border-border px-4 py-2.5 first:border-t-0">
                  <div className="min-w-0">
                    <p className="text-sm">{c.label}</p>
                    {o && <MacroOddsLine odds={o} />}
                  </div>
                  <p className="text-xs text-muted">
                    {utcDateTime(c.startsAt)}
                    {now !== null && <span className="ml-2">{countdown(c.startsAt, c.endsAt, now)}</span>}
                  </p>
                </li>
              );
            })}
          </ul>
        )}
      </Panel>

      <div className="flex flex-wrap gap-3">
        <Link href="/#check" className={buttonClass.primary}>
          Check my open positions
        </Link>
        <a href={BOT_URL} target="_blank" rel="noreferrer" className={buttonClass.secondary}>
          Get alerts on Telegram
        </a>
      </div>
    </div>
  );
}
