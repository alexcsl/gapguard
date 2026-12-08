"use client";

import { useWallet } from "@solana/wallet-adapter-react";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import type { WebPositionScan } from "@/lib/web/api-types";
import {
  countdown,
  duration,
  hitRateText,
  isAtRisk,
  leverage,
  pct,
  positionKey,
  shortAddress,
  sideOf,
  units,
  usd,
  utcTime,
} from "@/lib/web/format";
import { useNow } from "@/lib/web/use-now";
import { useScan, type ScanState } from "@/lib/web/use-scan";
import { PositionDetail } from "./position-detail";
import { buttonClass, Chevron, focusRing, LevelBadge, levelText, Panel, Skeleton } from "./ui";

const GRID =
  "md:grid md:grid-cols-[5.5rem_minmax(6.5rem,1fr)_minmax(6rem,0.9fr)_3.5rem_6rem_minmax(11rem,1.7fr)_minmax(8.5rem,1fr)_1.25rem] md:items-center md:gap-3";

function Header() {
  return (
    <div className={`hidden border-b border-border px-4 py-2 text-xs font-medium text-muted ${GRID}`} aria-hidden>
      <span>Risk</span>
      <span>Market</span>
      <span className="text-right">Size</span>
      <span className="text-right">Lev</span>
      <span className="text-right">To liq.</span>
      <span>Worst catalyst</span>
      <span>History</span>
      <span />
    </div>
  );
}

function Row({
  index,
  scan,
  wallet,
  open,
  onToggle,
  now,
  onFixed,
}: {
  index: number;
  scan: WebPositionScan;
  wallet: string;
  open: boolean;
  onToggle: () => void;
  now: number | null;
  onFixed: () => void;
}) {
  const p = scan.position;
  const w = scan.worst!;
  const id = `pos-${positionKey(p).replace(/[^a-zA-Z0-9-]/g, "-")}`;
  return (
    <li id={id} className="gg-enter scroll-mt-20 border-b border-border last:border-b-0" style={{ "--i": index } as React.CSSProperties}>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={`${id}-detail`}
        onClick={onToggle}
        className={`grid w-full cursor-pointer grid-cols-[1fr_auto] gap-x-3 gap-y-1.5 px-4 py-3 text-left hover:bg-surface-2/60 ${GRID} ${focusRing} focus-visible:-outline-offset-2`}
      >
        <span className="order-2 inline-flex items-center gap-2 justify-self-end md:order-none md:justify-self-start">
          <LevelBadge level={w.level} />
          <svg
            viewBox="0 0 16 16"
            className={`h-4 w-4 text-muted transition-transform duration-200 md:hidden ${open ? "rotate-180" : ""}`}
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            aria-hidden
          >
            <path d="M4 6l4 4 4-4" />
          </svg>
        </span>
        <span className="order-1 min-w-0 md:order-none">
          <span className="font-mono font-semibold">{p.symbol}</span>{" "}
          <span className={`text-xs ${p.size > 0 ? "text-safe" : "text-danger"}`}>{sideOf(p.size)}</span>
          {p.subaccountIndex > 0 && <span className="ml-1 text-xs text-muted">iso #{p.subaccountIndex}</span>}
        </span>
        <span className="order-3 text-sm md:order-none md:text-right">
          <span className="font-mono">{units(p.size)}</span>
          <span className="block text-xs text-muted">{usd(Math.abs(p.size) * p.markPrice, true)}</span>
        </span>
        <span className="order-4 justify-self-end font-mono text-sm md:order-none">
          <span className="text-xs text-muted md:hidden">Lev </span>
          {leverage(p.leverage)}
        </span>
        <span className={`order-6 font-mono text-sm md:order-none md:text-right ${levelText[w.level]}`}>
          <span className="text-xs text-muted md:hidden">To liquidation </span>
          {pct(w.distanceToLiq)}
        </span>
        <span className="order-5 col-span-2 min-w-0 text-sm md:order-none md:col-span-1">
          <span className="block truncate">{w.catalyst.label}</span>
          <span className="block text-xs text-muted">{now === null ? " " : countdown(w.catalyst.startsAt, w.catalyst.endsAt, now)}</span>
        </span>
        <span className="order-7 col-span-2 text-xs text-muted md:order-none md:col-span-1 md:text-sm md:text-fg">
          {hitRateText(w.historicalHitRate, w.stats, w.distanceToLiq)}
        </span>
        <svg
          viewBox="0 0 16 16"
          className={`hidden h-4 w-4 text-muted transition-transform duration-200 md:block ${open ? "rotate-180" : ""}`}
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          aria-hidden
        >
          <path d="M4 6l4 4 4-4" />
        </svg>
      </button>
      {open && (
        <div id={`${id}-detail`} className="gg-reveal">
          <PositionDetail scan={scan} wallet={wallet} now={now} onFixed={onFixed} />
        </div>
      )}
    </li>
  );
}

function quietReason(s: WebPositionScan): string {
  if (s.error) return `Scan failed: ${s.error}`;
  if (!s.worst) return "No catalyst in the horizon";
  if (s.worst.distanceToLiq === null) return "No liquidation price at this size";
  return `Safe through ${s.worst.catalyst.label.replace(`${s.position.symbol} `, "")}`;
}

function QuietList({ scans }: { scans: WebPositionScan[] }) {
  if (scans.length === 0) return null;
  return (
    <Panel>
      <details>
        <summary className={`flex min-h-12 cursor-pointer flex-wrap items-center justify-between gap-x-4 gap-y-1 rounded-xl px-4 py-2.5 text-sm ${focusRing}`}>
          <span className="flex items-center gap-2 font-semibold">
            <Chevron className="text-muted" />
            Not at risk ({scans.length})
          </span>
          <span className="text-xs text-muted">Safe, no liquidation price, or no catalyst</span>
        </summary>
        <ul className="divide-y divide-border border-t border-border text-sm">
          {scans.map((s) => (
            <li key={positionKey(s.position)} className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 px-4 py-2">
              <span className="w-20 font-mono font-semibold">{s.position.symbol}</span>
              <span className="w-12 text-xs text-muted">{sideOf(s.position.size)}</span>
              <span className="w-24 font-mono text-xs">{usd(Math.abs(s.position.size) * s.position.markPrice, true)}</span>
              <span className="w-14 font-mono text-xs text-muted">{leverage(s.position.leverage)}</span>
              <span className={`min-w-0 flex-1 text-xs ${s.error ? "text-warn" : "text-muted"}`}>{quietReason(s)}</span>
            </li>
          ))}
        </ul>
      </details>
    </Panel>
  );
}

function Progress({ state }: { state: Extract<ScanState, { status: "loading" | "streaming" }> }) {
  const now = useNow(1000);
  const done = state.status === "streaming" ? state.positions.length : 0;
  const total = state.status === "streaming" ? state.total : 0;
  const elapsed = now === null ? 0 : now - state.startedAt;
  return (
    <div className="space-y-2" role="status" aria-live="polite">
      <div className="flex items-baseline justify-between text-sm">
        <span>
          {state.status === "loading"
            ? "Loading positions from Phoenix..."
            : `Checking ${done} of ${total} positions against upcoming catalysts`}
        </span>
        <span className="font-mono text-xs text-muted">{elapsed < 60_000 ? `${Math.floor(elapsed / 1000)}s` : duration(elapsed)}</span>
      </div>
      <div className="h-1 overflow-hidden rounded-full bg-surface-2">
        <div
          className="h-full rounded-full bg-accent motion-safe:transition-[width] motion-safe:duration-300"
          style={{ width: total ? `${Math.max(4, (done / total) * 100)}%` : "4%" }}
        />
      </div>
      <p className="text-xs text-muted">Each market needs its price history and earnings record, so large wallets take a while. Results appear as they arrive.</p>
    </div>
  );
}

function SkeletonRows() {
  return (
    <ul aria-hidden>
      {Array.from({ length: 4 }, (_, i) => (
        <li key={i} className="flex items-center gap-4 border-b border-border px-4 py-4 last:border-b-0">
          <Skeleton className="h-6 w-20" />
          <Skeleton className="h-4 w-16" />
          <Skeleton className="hidden h-4 w-24 md:block" />
          <Skeleton className="h-4 w-40" />
        </li>
      ))}
    </ul>
  );
}

export function Dashboard({ wallet, initialSymbol }: { wallet: string; initialSymbol: string | null }) {
  const { state, retry } = useScan(wallet);
  const { publicKey } = useWallet();
  const now = useNow();
  const [openKeys, setOpenKeys] = useState<Set<string>>(new Set());
  const preselected = useRef(false);

  const positions = useMemo(
    () => (state.status === "done" ? state.scan.positions : state.status === "streaming" ? state.positions : state.status === "error" ? state.partial : []),
    [state],
  );
  const atRisk = positions.filter((s) => isAtRisk(s.worst));
  const quiet = positions.filter((s) => !isAtRisk(s.worst));
  const counts = { danger: atRisk.filter((s) => s.worst!.level === "danger").length, watch: atRisk.filter((s) => s.worst!.level === "watch").length };

  useEffect(() => {
    if (preselected.current || !initialSymbol) return;
    const match = positions.find((s) => s.position.symbol === initialSymbol.toUpperCase() && isAtRisk(s.worst));
    if (!match) return;
    preselected.current = true;
    const key = positionKey(match.position);
    setOpenKeys((prev) => new Set(prev).add(key));
    requestAnimationFrame(() => document.getElementById(`pos-${key.replace(/[^a-zA-Z0-9-]/g, "-")}`)?.scrollIntoView({ block: "start" }));
  }, [positions, initialSymbol]);

  const toggle = (key: string) =>
    setOpenKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  const isOwn = publicKey?.toBase58() === wallet;
  const loading = state.status === "loading" || state.status === "streaming";

  return (
    <div className="space-y-5 pt-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0 space-y-1">
          <p className="text-xs text-muted">{isOwn ? "Your connected wallet" : "Watching wallet"}</p>
          <h1 className="flex items-center gap-2 font-mono text-xl font-semibold tracking-tight sm:text-2xl">
            <span className="sm:hidden">{shortAddress(wallet)}</span>
            <span className="hidden truncate sm:inline">{wallet}</span>
          </h1>
          <p className="text-xs text-muted">
            {state.status === "done"
              ? `Scanned ${state.scan.positions.length} positions at ${utcTime(state.scan.scannedAt)} in ${duration(state.scan.durationMs)}, next ${state.scan.horizonDays} days of catalysts`
              : state.status === "error"
                ? "Scan incomplete"
                : "Scanning"}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <a className={buttonClass.primary} href={`https://t.me/Gapguard_SOL_Bot?start=${wallet}`} target="_blank" rel="noreferrer">
            Get Telegram alerts
          </a>
          <button type="button" className={buttonClass.secondary} onClick={retry} disabled={loading}>
            {loading ? "Scanning..." : "Rescan"}
          </button>
        </div>
      </div>

      {positions.length > 0 && (
        <div className="flex flex-wrap gap-2 text-sm" aria-live="polite">
          <span className="inline-flex items-center gap-2 rounded-lg border border-border bg-surface px-3 py-1.5">
            <LevelBadge level="danger" /> <span className="font-mono">{counts.danger}</span>
          </span>
          <span className="inline-flex items-center gap-2 rounded-lg border border-border bg-surface px-3 py-1.5">
            <LevelBadge level="watch" /> <span className="font-mono">{counts.watch}</span>
          </span>
          <span className="inline-flex items-center gap-2 rounded-lg border border-border bg-surface px-3 py-1.5 text-muted">
            Not at risk <span className="font-mono text-fg">{quiet.length}</span>
          </span>
        </div>
      )}

      {loading && (
        <Panel className="p-4">
          <Progress state={state} />
        </Panel>
      )}

      {state.status === "error" && (
        <Panel className="space-y-3 border-danger/40 p-4" >
          <div role="alert" className="space-y-1">
            <h2 className="font-semibold text-danger">
              {state.code === "no_account" ? "No Phoenix account" : state.code === "rate_limited" ? "Rate limited by Phoenix" : "Scan failed"}
            </h2>
            <p className="text-sm">{state.message}</p>
            {state.partial.length > 0 && <p className="text-sm text-muted">Showing the {state.partial.length} positions checked before the error.</p>}
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={buttonClass.secondary} onClick={retry}>
              Try again
            </button>
            <Link className={buttonClass.ghost} href="/">
              Check another wallet
            </Link>
          </div>
        </Panel>
      )}

      {state.status === "done" && positions.length === 0 && (
        <Panel className="space-y-2 p-6 text-center">
          <h2 className="font-semibold">No open positions</h2>
          <p className="text-sm text-muted">This wallet has a Phoenix account but no open perp positions right now.</p>
          <div className="flex justify-center gap-2 pt-2">
            <Link className={buttonClass.secondary} href="/replay">
              See a replay
            </Link>
            <Link className={buttonClass.ghost} href="/">
              Check another wallet
            </Link>
          </div>
        </Panel>
      )}

      {(atRisk.length > 0 || (loading && positions.length === 0)) && (
        <Panel className="overflow-hidden">
          <h2 className="sr-only">At-risk positions</h2>
          <Header />
          {atRisk.length === 0 ? (
            <SkeletonRows />
          ) : (
            <ul>
              {atRisk.map((s, i) => {
                const key = positionKey(s.position);
                return <Row key={key} index={i} scan={s} wallet={wallet} open={openKeys.has(key)} onToggle={() => toggle(key)} now={now} onFixed={retry} />;
              })}
            </ul>
          )}
        </Panel>
      )}

      {state.status === "done" && positions.length > 0 && atRisk.length === 0 && (
        <Panel className="space-y-1 p-6 text-center">
          <h2 className="font-semibold">Nothing at risk in the next {state.scan.horizonDays} days</h2>
          <p className="text-sm text-muted">
            No position is close enough to liquidation for a scheduled catalyst to reach it, based on each market&apos;s history.
          </p>
        </Panel>
      )}

      <QuietList scans={quiet} />

      <p className="max-w-3xl text-xs text-muted text-pretty">
        Liquidation prices come from Phoenix when it reports one, otherwise Gapguard estimates them. History uses Phoenix mark
        candles (30m around CPI releases) and Nasdaq daily bars for older earnings. Not financial advice.
      </p>
    </div>
  );
}
