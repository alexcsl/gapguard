"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { ExchangeSnapshot } from "@/lib/exchange";
import { countdown, duration, usd, utcDateTime } from "@/lib/web/format";
import { useNow } from "@/lib/web/use-now";
import { Panel, Skeleton, buttonClass } from "./ui";

type ExchangeCatalyst = ExchangeSnapshot["catalysts"][number] & { endsAt?: string };
type SnapshotData = Omit<ExchangeSnapshot, "catalysts"> & { catalysts: ExchangeCatalyst[] };

interface ExchangeResponse {
  snapshot: SnapshotData | null;
  usage: Record<string, number> | null;
  watching: { wallets: number; chats: number };
}

type State = { status: "loading" } | { status: "error"; message: string } | { status: "ready"; data: ExchangeResponse };

function Stat({ label, value, tone = "" }: { label: string; value: string; tone?: string }) {
  return (
    <div className="rounded-lg border border-border bg-surface p-4">
      <p className="text-xs text-muted">{label}</p>
      <p className={`mt-1 font-mono text-2xl font-semibold ${tone}`}>{value}</p>
    </div>
  );
}

const USAGE_LABELS: [string, string][] = [
  ["scans", "wallet scans"],
  ["market_views", "market checks"],
  ["fix_simulations", "fix simulations"],
  ["blink_builds", "Blink transactions built"],
  ["autopilot_armed", "Autopilot cuts armed"],
];

const share = (part: number, whole: number) => (whole > 0 ? `${Math.round((part / whole) * 100)}%` : "0%");

export function ExchangeView() {
  const [state, setState] = useState<State>({ status: "loading" });
  const now = useNow();

  useEffect(() => {
    let cancelled = false;
    fetch("/api/exchange")
      .then(async (r) => {
        const body = await r.json();
        if (!r.ok) throw new Error(body.error ?? "Could not load exchange risk.");
        return body as ExchangeResponse;
      })
      .then((data) => !cancelled && setState({ status: "ready", data }))
      .catch((e: Error) => !cancelled && setState({ status: "error", message: e.message }));
    return () => {
      cancelled = true;
    };
  }, []);

  const header = (
    <div className="space-y-2">
      <h1 className="text-3xl font-semibold tracking-tighter sm:text-4xl">Phoenix gap exposure</h1>
      <p className="max-w-2xl text-sm text-muted text-pretty">
        Open positions of the Phoenix traders scanned in this snapshot, checked against the catalysts in the next 7 days. Traders are found from
        public fills on Solana. Only totals are shown, never wallet addresses.
      </p>
    </div>
  );

  if (state.status !== "ready") {
    return (
      <div className="space-y-5 pt-8">
        {header}
        {state.status === "loading" ? (
          <div className="grid gap-2 sm:grid-cols-4" aria-busy="true">
            {Array.from({ length: 4 }, (_, i) => (
              <Skeleton key={i} className="h-20 w-full" />
            ))}
          </div>
        ) : (
          <Panel className="p-4 text-sm text-muted">{state.message}</Panel>
        )}
      </div>
    );
  }

  const { snapshot: snap, usage, watching } = state.data;
  if (!snap) {
    return (
      <div className="space-y-5 pt-8">
        {header}
        <Panel className="p-4 text-sm text-muted">The first exchange scan has not finished yet. Check back in a few minutes.</Panel>
      </div>
    );
  }
  const t = snap.classes.trader;
  const m = snap.classes.maker;
  const atRisk = t.levels.danger.notional + t.levels.watch.notional;
  const showUsage = (usage?.fix_simulations ?? 0) + (usage?.autopilot_armed ?? 0) > 0;

  return (
    <div className="space-y-6 pt-8">
      {header}

      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        <Stat label="Trader positions checked" value={String(t.positions)} />
        <Stat label="Their open notional" value={usd(t.notional, true)} />
        <Stat label="Notional rated danger" value={usd(t.levels.danger.notional, true)} tone="text-danger" />
        <Stat label="Share rated danger or watch" value={share(atRisk, t.notional)} tone="text-warn" />
      </div>

      <Panel className="overflow-hidden">
        <div className="border-b border-border px-4 py-3">
          <h2 className="text-sm font-semibold">Trader exposure by catalyst</h2>
          <p className="text-xs text-muted">Trader positions and open notional held into each event, broken down by danger and watch risk.</p>
        </div>
        {snap.catalysts.length === 0 ? (
          <p className="px-4 py-3 text-sm text-muted">No trader positions face a catalyst in the next 7 days.</p>
        ) : (
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-muted">
              <tr>
                <th scope="col" className="px-4 py-2 font-medium">Catalyst</th>
                <th scope="col" className="hidden px-4 py-2 text-right font-medium sm:table-cell">Positions</th>
                <th scope="col" className="px-3 py-2 text-right font-medium sm:px-4">Notional</th>
                <th scope="col" className="px-3 py-2 text-right font-medium sm:px-4">Danger</th>
                <th scope="col" className="hidden px-4 py-2 text-right font-medium sm:table-cell">Watch</th>
              </tr>
            </thead>
            <tbody>
              {snap.catalysts.map((c, i) => (
                <tr key={c.key} className="gg-enter border-t border-border align-top" style={{ "--i": i } as React.CSSProperties}>
                  <td className="px-4 py-2.5">
                    <span>{c.label}</span>
                    <span className="block text-xs text-muted sm:hidden">
                      {c.positions} {c.positions === 1 ? "position" : "positions"}
                    </span>
                    <span className="block text-xs text-muted">
                      {utcDateTime(c.startsAt)}
                      {now !== null && ` · ${countdown(c.startsAt, c.endsAt ?? c.startsAt, now)}`}
                    </span>
                    {c.kind !== "earnings" && (
                      <span className="block max-w-xs truncate text-xs text-faint">
                        {c.symbols.slice(0, 8).map((s, i) => (
                          <span key={s}>
                            {i > 0 && ", "}
                            <Link href={`/m/${s}`} className="hover:text-fg hover:underline">
                              {s}
                            </Link>
                          </span>
                        ))}
                        {c.symbols.length > 8 && ` +${c.symbols.length - 8}`}
                      </span>
                    )}
                  </td>
                  <td className="hidden px-4 py-2.5 text-right font-mono sm:table-cell">{c.positions}</td>
                  <td className="px-3 py-2.5 text-right font-mono sm:px-4">{usd(c.notional, true)}</td>
                  <td className="px-3 py-2.5 text-right font-mono text-danger sm:px-4">
                    {c.danger.positions > 0 ? `${c.danger.positions} · ${usd(c.danger.notional, true)}` : "0"}
                  </td>
                  <td className="hidden px-4 py-2.5 text-right font-mono text-warn sm:table-cell">
                    {c.watch.positions > 0 ? `${c.watch.positions} · ${usd(c.watch.notional, true)}` : "0"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Panel>

      <div className={showUsage ? "grid gap-2 sm:grid-cols-2" : ""}>
        <Panel className="p-4 text-sm">
          <h2 className="font-semibold">Market makers, shown separately</h2>
          {m.wallets === 0 && snap.positionsSkipped > 0 ? (
            <p className="mt-1 text-muted">
              Wallets with more than 50 positions are scanned last and were not reached in this round&apos;s time limit. They hold
              little notional.
            </p>
          ) : m.wallets === 0 ? (
            <p className="mt-1 text-muted">No market-maker wallets (more than 50 positions) in this snapshot.</p>
          ) : (
            <p className="mt-1 text-muted">
              {m.wallets} {m.wallets === 1 ? "wallet" : "wallets"} with more than 50 positions: {m.positions} positions, {usd(m.notional, true)} notional,{" "}
              <span className="text-danger">{m.levels.danger.positions} at danger</span>.
            </p>
          )}
        </Panel>
        {showUsage && (
          <Panel className="p-4 text-sm">
            <h2 className="font-semibold">Gapguard usage</h2>
            <p className="mt-1 text-muted">
              {[
                `${watching.wallets} ${watching.wallets === 1 ? "wallet" : "wallets"} watched on Telegram`,
                ...USAGE_LABELS.filter(([key]) => (usage?.[key] ?? 0) > 0).map(([key, label]) => `${usage![key]} ${label}`),
              ].join(", ")}
              . Counted since Dec 4.
            </p>
          </Panel>
        )}
      </div>

      <p className="text-xs text-faint">
        Snapshot {now !== null ? `${duration(now - Date.parse(snap.generatedAt))} old` : utcDateTime(snap.generatedAt)}, refreshed hourly.{" "}
        {snap.walletsScanned} of {snap.walletsKnown} known wallets scanned
        {snap.positionsSkipped > 0 &&
          `, ${snap.positionsSkipped} ${snap.positionsSkipped === 1 ? "position" : "positions"} skipped (time limit or missing history)`}.
      </p>
      <div className="flex flex-wrap gap-3">
        <Link href="/#check" className={buttonClass.primary}>
          Check my positions
        </Link>
        <Link href="/board" className={buttonClass.secondary}>
          Markets
        </Link>
      </div>
    </div>
  );
}
