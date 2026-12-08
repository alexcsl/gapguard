"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { MIN_SAMPLES_FOR_HIT_RATE } from "@/lib/types";
import type { BoardMarket, BoardResponse } from "@/lib/web/api-types";
import type { EventRisk, MarketRisk } from "@/lib/web/market";
import { countdown, shortDate, signedPct, usd } from "@/lib/web/format";
import { useNow } from "@/lib/web/use-now";
import { Panel, Skeleton, buttonClass, focusRing } from "./ui";

const CONCURRENCY = 3;
const EARNINGS_SOON_MS = 14 * 86_400_000;

type Filter = "soon" | "equities" | "commodities";
type Risk = Pick<MarketRisk, "events"> | "error";

function priority(m: BoardMarket): number {
  return m.nextEarnings ? Date.parse(m.nextEarnings) : Number.MAX_SAFE_INTEGER - (m.openInterestUsd ?? 0);
}

function headline(risk: Risk | undefined, m: BoardMarket): EventRisk | null {
  if (!risk || risk === "error") return null;
  if (m.assetClass === "commodities") {
    return risk.events.find((e) => e.kind === "weekend") ?? null;
  }
  const earnings = risk.events.find((e) => e.kind === "earnings") ?? null;
  if (m.nextEarnings && earnings && earnings.samples > 0) return earnings;
  return risk.events.find((e) => e.kind === "weekend") ?? earnings;
}

function worstSignedMove(ev: EventRisk): number {
  let worst = 0;
  for (const m of ev.moves) {
    if (Math.abs(m.move) > Math.abs(worst)) worst = m.move;
  }
  return worst;
}

function safeCell(lev: number | null, max: number, samples: number) {
  if (lev === null) return <span className="font-mono text-danger">none</span>;
  const tone = samples < MIN_SAMPLES_FOR_HIT_RATE ? "text-faint" : lev >= max ? "text-safe" : lev <= max / 3 ? "text-danger" : "text-warn";
  return <span className={`font-mono ${tone}`}>{lev.toFixed(1)}x</span>;
}

export function BoardView() {
  const [markets, setMarkets] = useState<BoardMarket[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [risks, setRisks] = useState<Record<string, Risk>>({});
  const [filter, setFilter] = useState<Filter>("equities");
  const now = useNow();

  useEffect(() => {
    let cancelled = false;
    fetch("/api/board")
      .then(async (r) => {
        const body = await r.json();
        if (!r.ok) throw new Error(body.error ?? "Could not load markets.");
        return body as BoardResponse;
      })
      .then((b) => !cancelled && setMarkets([...b.markets].sort((x, y) => priority(x) - priority(y))))
      .catch((e: Error) => !cancelled && setError(e.message));
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!markets) return;
    let cancelled = false;
    const queue = [...markets];
    const worker = async () => {
      while (!cancelled && queue.length > 0) {
        const m = queue.shift()!;
        const risk: Risk = await fetch(`/api/market/${m.symbol}`)
          .then(async (r): Promise<Risk> => (r.ok ? ((await r.json()) as MarketRisk) : "error"))
          .catch(() => "error" as const);
        if (!cancelled) setRisks((prev) => ({ ...prev, [m.symbol]: risk }));
      }
    };
    Array.from({ length: CONCURRENCY }, worker);
    return () => {
      cancelled = true;
    };
  }, [markets]);

  const rows = useMemo(() => {
    if (!markets) return [];
    const t = now ?? Date.now();
    if (filter === "commodities") return markets.filter((m) => m.assetClass === "commodities");
    if (filter === "equities") return markets.filter((m) => m.assetClass !== "commodities");
    return markets.filter((m) => m.nextEarnings && Date.parse(m.nextEarnings) - t < EARNINGS_SOON_MS);
  }, [markets, filter, now]);

  const loaded = Object.keys(risks).length;
  const tabs: [Filter, string][] = [
    ["equities", "Equities"],
    ["soon", "Earnings in 14d"],
    ["commodities", "Commodities"],
  ];

  return (
    <div className="space-y-5 pt-8">
      <div className="space-y-2">
        <h1 className="text-3xl font-semibold tracking-tighter sm:text-4xl">Markets</h1>
        <p className="max-w-2xl text-sm text-muted text-pretty">
          Every Phoenix equity and commodity perp, measured against its own past earnings and weekend closes. &quot;Safe leverage&quot; is
          the highest leverage at which no past event would have liquidated a fresh position. No wallet needed.
        </p>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex max-w-full overflow-x-auto rounded-lg bg-surface-2 p-1" role="group" aria-label="Filter">
          {tabs.map(([key, label]) => (
            <button
              key={key}
              type="button"
              aria-pressed={filter === key}
              onClick={() => setFilter(key)}
              className={`h-9 shrink-0 whitespace-nowrap rounded-md px-2.5 text-sm sm:px-3 font-medium ${filter === key ? "bg-surface text-fg shadow-sm" : "text-muted hover:text-fg"} ${focusRing}`}
            >
              {label}
            </button>
          ))}
        </div>
        {markets && loaded < markets.length && (
          <span className="text-xs text-muted" aria-live="polite">
            Measuring history: {loaded} of {markets.length} markets
          </span>
        )}
      </div>

      {error && (
        <Panel className="p-4 text-sm">
          <span className="text-muted">{error}</span>
        </Panel>
      )}

      <Panel className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="text-left text-xs text-muted">
            <tr>
              <th scope="col" className="px-3 py-2 font-medium sm:px-4">Market</th>
              <th scope="col" className="hidden px-4 py-2 font-medium sm:table-cell">Next catalyst</th>
              <th scope="col" className="px-2.5 py-2 text-right font-medium sm:px-4">Worst move</th>
              <th scope="col" className="px-2.5 py-2 text-right font-medium sm:px-4">Safe long</th>
              <th scope="col" className="px-2.5 py-2 text-right font-medium sm:px-4">Safe short</th>
              <th scope="col" className="hidden px-4 py-2 text-right font-medium md:table-cell">Open interest</th>
            </tr>
          </thead>
          <tbody>
            {!markets &&
              !error &&
              Array.from({ length: 8 }, (_, i) => (
                <tr key={i} className="border-t border-border">
                  <td colSpan={6} className="px-4 py-3">
                    <Skeleton className="h-4 w-full" />
                  </td>
                </tr>
              ))}
            {rows.map((m, i) => {
              const risk = risks[m.symbol];
              const ev = headline(risk, m);
              return (
                <tr
                  key={m.symbol}
                  className="gg-enter relative border-t border-border transition-colors duration-150 hover:bg-surface-2 focus-within:bg-surface-2"
                  style={{ "--i": i } as React.CSSProperties}
                >
                  <td className="px-3 py-2.5 sm:px-4">
                    <Link href={`/m/${m.symbol}`} className={`block rounded after:absolute after:inset-0 after:z-[1] ${focusRing}`}>
                      <span className="font-mono font-semibold">{m.symbol}</span>
                      <span className="block max-w-28 truncate text-xs text-muted sm:max-w-48">{m.name}</span>
                      {m.nextEarnings && (
                        <span className="block text-xs text-muted sm:hidden">Earnings {shortDate(m.nextEarnings)}</span>
                      )}
                    </Link>
                  </td>
                  <td className="hidden px-4 py-2.5 sm:table-cell">
                    {m.nextEarnings ? (
                      <>
                        <span>Earnings {shortDate(m.nextEarnings)}</span>
                        {now !== null && (
                          <span className="block text-xs text-muted">{countdown(m.nextEarnings, m.nextEarningsEnd ?? m.nextEarnings, now)}</span>
                        )}
                      </>
                    ) : (
                      <span className="text-muted">Weekend close</span>
                    )}
                  </td>
                  <td className="px-2.5 py-2.5 text-right sm:px-4">
                    {risk === undefined ? (
                      <Skeleton className="ml-auto h-4 w-14" />
                    ) : ev && ev.samples > 0 ? (
                      <span className="gg-reveal block">
                        <span className="font-mono">{signedPct(worstSignedMove(ev))}</span>
                        <span className="block text-xs text-muted">
                          {ev.samples} {ev.kind === "earnings" ? "reports" : "weekends"}
                        </span>
                      </span>
                    ) : (
                      <span className="text-muted">n/a</span>
                    )}
                  </td>
                  <td className="px-2.5 py-2.5 text-right sm:px-4">
                    {risk === undefined ? <Skeleton className="ml-auto h-4 w-10" /> : <span className="gg-reveal">{ev && ev.samples > 0 ? safeCell(ev.safeLong, m.maxLeverage, ev.samples) : "n/a"}</span>}
                  </td>
                  <td className="px-2.5 py-2.5 text-right sm:px-4">
                    {risk === undefined ? <Skeleton className="ml-auto h-4 w-10" /> : <span className="gg-reveal">{ev && ev.samples > 0 ? safeCell(ev.safeShort, m.maxLeverage, ev.samples) : "n/a"}</span>}
                  </td>
                  <td className="hidden px-4 py-2.5 text-right font-mono text-muted md:table-cell">
                    {m.openInterestUsd !== null ? usd(m.openInterestUsd, true) : "n/a"}
                  </td>
                </tr>
              );
            })}
            {markets && rows.length === 0 && (
              <tr className="border-t border-border">
                <td colSpan={6} className="px-4 py-3 text-muted">
                  No earnings in the next 14 days.{" "}
                  <button type="button" className="text-accent hover:underline" onClick={() => setFilter("equities")}>
                    Show all equities
                  </button>
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </Panel>
      <p className="max-w-3xl text-xs text-faint text-pretty">
        Worst past move is the largest mark move from the last price before the event to the extreme within two hours after it.
        Earnings use Phoenix candles where Phoenix was listed and Nasdaq daily gaps before that. Grey leverage means fewer than three
        past events, too few to rely on.
      </p>
      <Link href="/#check" className={buttonClass.secondary}>
        Check my open positions
      </Link>
    </div>
  );
}
