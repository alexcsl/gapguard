"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { PublicCall, PublicRecord } from "@/lib/record";
import type { RiskLevel } from "@/lib/types";
import { leverage, pct, shortDate, signedPct, usd, utcDateTime } from "@/lib/web/format";
import { LevelBadge, Panel, Skeleton, buttonClass } from "./ui";

type State = { status: "loading" } | { status: "error"; message: string } | { status: "ready"; events: PublicRecord[] };

function statusText(e: PublicRecord): string {
  if (e.status === "resolved") return "Checked against Phoenix marks";
  const due = `results ${utcDateTime(e.resultsAt)}`;
  return e.status === "upcoming" ? `Calls locked in before the event, ${due}` : `Event under way, ${due}`;
}

function exitText(c: PublicCall, status: PublicRecord["status"]): string {
  if (!c.exit) return status === "upcoming" ? "Still open" : "Held into it";
  if (c.exit.kind === "closed") return "Closed before";
  return `Cut to ${Math.round(c.exit.kept * 100)}% before`;
}

function outcomeText(c: PublicCall, e: PublicRecord): { text: string; cls: string } {
  if (!c.outcome) return { text: `Checked ${shortDate(e.resultsAt)}`, cls: "text-muted" };
  const move = signedPct(c.outcome.adverseMove);
  if (!c.outcome.reached) return { text: `Held (worst ${move})`, cls: "text-safe" };
  return { text: c.exit ? `Would have hit liquidation (${move})` : `Hit liquidation (${move})`, cls: "text-danger" };
}

function Headline({ e }: { e: PublicRecord }) {
  const d = e.tally.danger;
  const w = e.tally.watch;
  const s = e.tally.safe;
  if (e.status !== "resolved") {
    return (
      <p className="text-sm text-muted">
        {d.calls} {d.calls === 1 ? "position" : "positions"} called danger, {w.calls} watch, {s.calls} safe.
        {d.exited + w.exited > 0 && ` ${d.exited + w.exited} of the flagged positions were cut or closed before the event.`}
      </p>
    );
  }
  return (
    <p className="text-sm">
      <span className="text-danger">
        {d.reached} of {d.resolved} danger calls
      </span>{" "}
      saw the price go through their liquidation level.{" "}
      <span className="text-warn">
        {w.reached} of {w.resolved} watch
      </span>
      , and <span className="text-safe">{s.reached} of {s.resolved} safe</span> did.
      {d.reached + w.reached > d.liquidated + w.liquidated && (
        <span className="text-muted">
          {" "}
          {d.reached + w.reached - d.liquidated - w.liquidated} of those flagged positions were cut or closed first, so only{" "}
          {d.liquidated + w.liquidated} held into the event at full size.
        </span>
      )}
    </p>
  );
}

/** Two events can share a label (equity and commodity weekends close at different times), so name their markets. */
function titleOf(e: PublicRecord, all: PublicRecord[]): string {
  if (all.filter((x) => x.label === e.label).length < 2) return e.label;
  const symbols = [...new Set(e.calls.map((c) => c.symbol))];
  const shown = symbols.slice(0, 3).join(", ");
  return `${e.label}: ${shown}${symbols.length > 3 ? ` and ${symbols.length - 3} more` : ""}`;
}

function CallsTable({ calls, e }: { calls: PublicCall[]; e: PublicRecord }) {
  return (
    <table className="w-full text-sm">
      <thead className="text-left text-xs text-muted">
        <tr>
          <th scope="col" className="px-4 py-2 font-medium">Position</th>
          <th scope="col" className="px-3 py-2 font-medium">Call</th>
          <th scope="col" className="hidden px-3 py-2 text-right font-medium sm:table-cell">Liq. distance</th>
          <th scope="col" className="hidden px-3 py-2 font-medium md:table-cell">Before</th>
          <th scope="col" className="px-4 py-2 font-medium">After</th>
        </tr>
      </thead>
      <tbody>
        {calls.map((c, i) => {
          const o = outcomeText(c, e);
          return (
            <tr key={i} className="border-t border-border align-top">
              <td className="px-4 py-2.5">
                <Link href={`/m/${c.symbol}`} className="font-mono font-semibold hover:underline">
                  {c.symbol}
                </Link>
                <span className="block text-xs text-muted">
                  {c.side} {leverage(c.leverage ?? Number.NaN)}, {usd(c.notional, true)}
                </span>
              </td>
              <td className="px-3 py-2.5">
                <LevelBadge level={c.level as RiskLevel} />
              </td>
              <td className="hidden px-3 py-2.5 text-right font-mono sm:table-cell">
                {c.distance !== null && c.distance < 0 ? <span className="font-sans text-muted">Past it before</span> : pct(c.distance)}
              </td>
              <td className="hidden px-3 py-2.5 text-muted md:table-cell">{exitText(c, e.status)}</td>
              <td className={`px-4 py-2.5 ${o.cls}`}>{o.text}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

function EventCard({ e, title, index }: { e: PublicRecord; title: string; index: number }) {
  const flagged = e.calls.filter((c) => c.level !== "safe");
  const wrongSafe = e.calls.filter((c) => c.level === "safe" && c.outcome?.reached);
  const safeCount = e.calls.length - flagged.length;
  return (
    <Panel className="overflow-hidden" index={index}>
      <div className="space-y-1 border-b border-border px-4 py-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-semibold">{title}</h2>
          <span className="text-xs text-muted">{utcDateTime(e.startsAt)}</span>
        </div>
        <p className="text-xs text-muted">{statusText(e)}</p>
        <Headline e={e} />
      </div>
      {flagged.length > 0 && <CallsTable calls={flagged} e={e} />}
      {wrongSafe.length > 0 && (
        <details className="border-t border-border">
          <summary className="cursor-pointer px-4 py-2.5 text-xs font-medium text-muted hover:text-fg">
            Safe calls that were wrong ({wrongSafe.length})
          </summary>
          <CallsTable calls={wrongSafe} e={e} />
        </details>
      )}
      {safeCount > 0 && (
        <p className="border-t border-border px-4 py-3 text-xs text-muted">
          {safeCount} {safeCount === 1 ? "position" : "positions"} called safe {safeCount === 1 ? "is" : "are"} tracked too, so misses show up in the count above.
        </p>
      )}
    </Panel>
  );
}

export function RecordView() {
  const [state, setState] = useState<State>({ status: "loading" });

  useEffect(() => {
    let cancelled = false;
    fetch("/api/record")
      .then(async (r) => {
        const body = await r.json();
        if (!r.ok) throw new Error(body.error ?? "Could not load the record.");
        return body.events as PublicRecord[];
      })
      .then((events) => !cancelled && setState({ status: "ready", events }))
      .catch((e: Error) => !cancelled && setState({ status: "error", message: e.message }));
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div className="space-y-6 pt-8">
      <div className="space-y-2">
        <h1 className="text-3xl font-semibold tracking-tighter sm:text-4xl">Track record</h1>
        <p className="max-w-2xl text-sm text-muted text-pretty">
          Before each event, Gapguard records its verdict on every known Phoenix trader position that faces it. Once the event is over, it
          compares the worst Phoenix mark with the liquidation price recorded beforehand. Calls are never edited afterwards, and wallets are
          never shown.
        </p>
      </div>
      {state.status === "loading" && (
        <div className="space-y-2" aria-busy="true">
          <Skeleton className="h-28 w-full" />
          <Skeleton className="h-28 w-full" />
        </div>
      )}
      {state.status === "error" && <Panel className="p-4 text-sm text-muted">{state.message}</Panel>}
      {state.status === "ready" &&
        (state.events.length === 0 ? (
          <Panel className="p-4 text-sm text-muted">The first calls are recorded 48 hours before the next event.</Panel>
        ) : (
          state.events.map((e, i) => <EventCard key={e.key} e={e} title={titleOf(e, state.events)} index={i} />)
        ))}
      <div className="flex flex-wrap gap-3">
        <Link href="/#check" className={buttonClass.primary}>
          Check my positions
        </Link>
        <Link href="/exchange" className={buttonClass.secondary}>
          Exchange-wide exposure
        </Link>
      </div>
    </div>
  );
}
