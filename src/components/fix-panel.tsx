"use client";

import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { useEffect, useState } from "react";
import { macroHedgeEstimate, oddsForCatalyst, type MacroHedgeEstimate } from "@/lib/kalshi";
import type { SurpriseEvidence } from "@/lib/kalshi-history";
import type { FixPlan, RiskAssessment } from "@/lib/types";
import type { FixRequest, FixResponse, WebPositionScan } from "@/lib/web/api-types";
import { fixTitle, hitCount, pct, shortAddress, units, usd } from "@/lib/web/format";
import { blinkUrl, solflareUrl } from "@/lib/web/actions";
import { signAndRelay, waitForConfirmation } from "@/lib/web/tx-relay";
import { AutopilotCard } from "./autopilot-card";
import { useMacroOdds } from "./macro-odds";
import { buttonClass, Chevron } from "./ui";

type RunState =
  | { status: "idle" }
  | { status: "simulating" }
  | { status: "simulated"; result: FixResponse }
  | { status: "signing"; result?: FixResponse }
  | { status: "sent"; signature: string; result: FixResponse }
  | { status: "error"; message: string };

async function requestFix(body: FixRequest): Promise<FixResponse> {
  const res = await fetch("/api/fix", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error ?? `Request failed (HTTP ${res.status}).`);
  return json as FixResponse;
}

const PAYS_TEXT: Record<MacroHedgeEstimate["pays"], string> = {
  hawkish: "the Fed comes in more hawkish than the market expects",
  dovish: "the Fed comes in more dovish than the market expects",
  hot: "CPI prints hotter than the market expects",
  cool: "CPI prints cooler than the market expects",
};

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
};

function useSurpriseEvidence(symbol: string, topic: MacroHedgeEstimate["topic"], side: 1 | -1): SurpriseEvidence | null {
  const [evidence, setEvidence] = useState<SurpriseEvidence | null>(null);
  useEffect(() => {
    let cancelled = false;
    fetch(`/api/macro-evidence?symbol=${encodeURIComponent(symbol)}&topic=${topic}&side=${side}`)
      .then((r) => (r.ok ? (r.json() as Promise<SurpriseEvidence>) : null))
      .then((e) => !cancelled && setEvidence(e))
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [symbol, topic, side]);
  return evidence;
}

function evidenceText(e: SurpriseEvidence, symbol: string): string | null {
  const noun = e.topic === "FOMC" ? "Fed decisions" : "CPI prints";
  const word = e.pays;
  const inline =
    e.inline.length > 0
      ? `${e.inline.length} came in as Kalshi priced them, and ${symbol} still moved a median ${pct(median(e.inline))} against this side (worst ${pct(Math.max(...e.inline))})`
      : null;
  if (e.surprise.length > 0) {
    const surprised = `${e.surprise.length} surprised ${word}, moving ${symbol} a median ${pct(median(e.surprise))} against this side`;
    return `Past ${noun} on Phoenix: ${surprised}${inline ? `; ${inline}` : ""}.`;
  }
  if (!inline) return null;
  return `Past ${noun} on Phoenix: none surprised ${word}. ${inline[0].toUpperCase()}${inline.slice(1)}, which this hedge would not have paid on.`;
}

function MacroHedgeCard({ hedge, symbol, side }: { hedge: MacroHedgeEstimate; symbol: string; side: 1 | -1 }) {
  const basket = hedge.contractLabel.includes(" or ");
  const evidence = useSurpriseEvidence(symbol, hedge.topic, side);
  const evidenceLine = evidence ? evidenceText(evidence, symbol) : null;
  return (
    <div className="space-y-2 rounded-lg border border-border bg-bg p-3 sm:p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="font-semibold">Macro surprise hedge (Kalshi {hedge.topic})</p>
        <span className="font-mono text-xs text-muted">{Math.round(hedge.price * 100)}c ask{basket ? " per set" : ""}</span>
      </div>
      <p className="text-sm text-muted">
        Buy <span className="font-mono text-fg">{hedge.contracts.toLocaleString("en-US")} {hedge.side}</span> on{" "}
        <span className="text-fg">{hedge.contractLabel}</span>
        {basket ? " (each)" : ""} for ~${hedge.estimatedCostUsd.toFixed(2)}. It pays ~{usd(hedge.lossCoveredUsd)}, about this
        position&apos;s loss at liquidation, if {PAYS_TEXT[hedge.pays]}, the surprise that hurts this side.
      </p>
      <dl className="grid grid-cols-2 gap-3 text-sm">
        <div>
          <dt className="text-xs text-muted">If it surprises (Kalshi: ~{Math.round(hedge.price * 100)}% chance)</dt>
          <dd className="font-mono text-safe">+{usd(hedge.lossCoveredUsd)}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted">If it prints in line</dt>
          <dd className="font-mono text-danger">-${hedge.estimatedCostUsd.toFixed(2)}, gap risk remains</dd>
        </div>
      </dl>
      {evidenceLine && <p className="text-xs text-muted">{evidenceLine}</p>}
      <div className="flex flex-wrap items-center gap-3 text-xs">
        <a href={hedge.url} target="_blank" rel="noreferrer" className="font-medium text-accent hover:underline">
          View market on Kalshi
        </a>
        <span className="text-faint">Partial cover: a consensus print can still gap the perp. Priced at the ask, excludes fees.</span>
      </div>
    </div>
  );
}

function hitsText(rate: number | null, worst: RiskAssessment): string {
  const hits = hitCount(rate, worst.stats);
  return hits === null ? "n/a" : `${hits} of ${worst.stats.moves.length}`;
}

/** Past moves at least `distance` in either direction, for when the danger comes from the other side's history. */
function eitherWayText(distance: number | null, worst: RiskAssessment): string {
  const n = worst.stats.moves.length;
  if (distance === null) return `0 of ${n}`;
  return `${worst.stats.moves.filter((m) => Math.abs(m) >= distance - 1e-12).length} of ${n}`;
}

function actionText(plan: FixPlan, symbol: string, size: number): string {
  if (plan.kind === "reduce") {
    return `${size > 0 ? "Sell" : "Buy"} ${units(plan.sizeDelta)} ${symbol}, reduce-only market order`;
  }
  if (plan.kind === "add_collateral") return `Deposit ${plan.collateralDelta.toLocaleString("en-US")} USDC as margin`;
  return plan.description;
}

function SimulationResult({ result }: { result: FixResponse }) {
  const { simulation: sim, explanation: ex } = result;
  return (
    <div
      className={`space-y-2 rounded-lg border p-3 text-sm ${sim.ok ? "border-safe/40 bg-safe-bg" : "border-danger/40 bg-danger-bg"}`}
      role="status"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className={`font-semibold ${sim.ok ? "text-safe" : "text-danger"}`}>
          {sim.ok ? "Simulation passed" : `Simulation failed: ${ex.headline}`}
        </p>
        {sim.unitsConsumed !== null && (
          <span className="font-mono text-xs text-muted">{sim.unitsConsumed.toLocaleString("en-US")} compute units</span>
        )}
      </div>
      <p className="text-fg">{ex.detail}</p>
      {ex.keyLog && (
        <p className="break-all font-mono text-xs text-muted">
          <span className="sr-only">Key log line: </span>
          {ex.keyLog}
        </p>
      )}
      <details className="text-xs">
        <summary className="flex cursor-pointer items-center gap-1.5 text-muted hover:text-fg">
          <Chevron />
          All program logs ({sim.logs.length})
        </summary>
        <pre className="mt-2 max-h-56 overflow-auto whitespace-pre-wrap break-all rounded bg-bg p-2 font-mono text-[11px] leading-relaxed text-muted">
          {sim.logs.join("\n") || "No logs returned."}
        </pre>
      </details>
      <p className="text-xs text-muted">
        Built for the live position and simulated on mainnet via {result.rpc} with signature checks off. Nothing was sent.
      </p>
    </div>
  );
}

function FixCard({ plan, scan, wallet, recommended = false }: { plan: FixPlan; scan: WebPositionScan; wallet: string; recommended?: boolean }) {
  const { publicKey, signTransaction, sendTransaction } = useWallet();
  const { connection } = useConnection();
  const [run, setRun] = useState<RunState>({ status: "idle" });
  const worst = scan.worst!;
  const p = scan.position;
  const sideHits = hitCount(worst.historicalHitRate, worst.stats);
  const canSign = publicKey?.toBase58() === wallet;
  const body: FixRequest = {
    wallet,
    symbol: p.symbol,
    subaccountIndex: p.subaccountIndex,
    plan: { kind: plan.kind, sizeDelta: plan.sizeDelta, collateralDelta: plan.collateralDelta },
  };

  const simulate = async () => {
    setRun({ status: "simulating" });
    try {
      setRun({ status: "simulated", result: await requestFix(body) });
    } catch (e) {
      setRun({ status: "error", message: e instanceof Error ? e.message : String(e) });
    }
  };

  const sign = async () => {
    setRun({ status: "signing" });
    try {
      const result = await requestFix(body);
      if (!result.simulation.ok) {
        setRun({ status: "simulated", result });
        return;
      }
      setRun({ status: "signing", result });
      const signature = await signAndRelay(result.base64, { signTransaction, sendTransaction }, connection);
      await waitForConfirmation(signature);
      setRun({ status: "sent", signature, result });
    } catch (e) {
      setRun({ status: "error", message: e instanceof Error ? e.message : String(e) });
    }
  };

  const busy = run.status === "simulating" || run.status === "signing";
  const result = run.status === "simulated" || run.status === "sent" ? run.result : null;

  return (
    <li className={`space-y-3 rounded-lg border bg-bg p-3 sm:p-4 ${recommended ? "border-accent/60" : "border-border"}`}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="font-semibold">{fixTitle(plan.description)}</p>
          <p className="text-xs text-muted">{actionText(plan, p.symbol, p.size)}</p>
        </div>
        {recommended && (
          <span className="rounded-md border border-accent/50 px-2 py-0.5 text-xs font-medium text-accent">Recommended</span>
        )}
      </div>
      <dl className="grid grid-cols-2 gap-3 text-sm">
        <div>
          <dt className="text-xs text-muted">Distance to liquidation</dt>
          <dd className="font-mono">
            {pct(worst.distanceToLiq)} <span className="text-muted" aria-hidden>→</span>
            <span className="sr-only"> becomes </span> <span className="text-fg">{plan.newDistanceToLiq === null ? "none" : pct(plan.newDistanceToLiq)}</span>
          </dd>
        </div>
        {sideHits === 0 ? (
          <div>
            <dt className="text-xs text-muted">Past moves that size, either way</dt>
            <dd className="font-mono">
              {eitherWayText(worst.distanceToLiq, worst)} <span className="text-muted" aria-hidden>→</span>
              <span className="sr-only"> becomes </span> {eitherWayText(plan.newDistanceToLiq, worst)}
            </dd>
          </div>
        ) : (
          <div>
            <dt className="text-xs text-muted">Past moves that reach it</dt>
            <dd className="font-mono">
              {hitsText(worst.historicalHitRate, worst)} <span className="text-muted" aria-hidden>→</span>
              <span className="sr-only"> becomes </span> {hitsText(plan.newHitRate, worst)}
            </dd>
          </div>
        )}
      </dl>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className={buttonClass.secondary} onClick={simulate} disabled={busy}>
          {run.status === "simulating" ? "Simulating..." : result ? "Simulate again" : "Simulate"}
        </button>
        {canSign ? (
          <button type="button" className={buttonClass.primary} onClick={sign} disabled={busy}>
            {run.status === "signing" ? "Waiting for wallet..." : "Sign in wallet"}
          </button>
        ) : (
          <span className="text-xs text-muted">
            {publicKey ? `Connected ${shortAddress(publicKey.toBase58())} is not this wallet.` : "Connect this wallet to sign."}
          </span>
        )}
      </div>
      {run.status === "simulating" && <p className="text-sm text-muted" role="status">Building the transaction and simulating on mainnet...</p>}
      {run.status === "error" && (
        <p className="rounded-lg border border-danger/40 bg-danger-bg p-3 text-sm text-danger" role="alert">
          {run.message}
        </p>
      )}
      {run.status === "sent" && (
        <p className="rounded-lg border border-safe/40 bg-safe-bg p-3 text-sm text-safe" role="status">
          Sent.{" "}
          <a className="underline" href={`https://solscan.io/tx/${run.signature}`} target="_blank" rel="noreferrer">
            View on Solscan
          </a>
        </p>
      )}
      {result && <SimulationResult result={result} />}
    </li>
  );
}

export function FixPanel({ scan, wallet }: { scan: WebPositionScan; wallet: string }) {
  const odds = useMacroOdds();
  if (!scan.worst || scan.worst.distanceToLiq === null) return null;
  const origin = typeof window === "undefined" ? "https://gapguard-vert.vercel.app" : window.location.origin;
  const pageUrl = `${origin}/w/${encodeURIComponent(wallet)}?symbol=${encodeURIComponent(scan.position.symbol)}`;
  const macroRisk = scan.assessments
    .filter((a) => a.catalyst.kind === "macro" && a.level !== "safe" && a.distanceToLiq !== null)
    .sort((a, b) => Date.parse(a.catalyst.startsAt) - Date.parse(b.catalyst.startsAt))[0];
  const macroOdds = macroRisk && odds ? oddsForCatalyst(odds, macroRisk.catalyst.label, macroRisk.catalyst.endsAt) : null;
  const lossAtLiq =
    macroRisk && macroRisk.distanceToLiq !== null
      ? Math.abs(scan.position.size * scan.position.markPrice) * macroRisk.distanceToLiq
      : 0;
  const hedge = macroOdds ? macroHedgeEstimate(macroOdds, lossAtLiq, scan.position.size >= 0 ? 1 : -1) : null;
  return (
    <div className="space-y-3">
      <h4 className="text-xs font-semibold uppercase tracking-wide text-muted">Fixes</h4>
      {scan.worst.level !== "safe" && <AutopilotCard scan={scan} wallet={wallet} />}
      {scan.fixes.length === 0 ? (
        <p className="text-sm text-muted">
          No single cut or deposit changes the risk level for this catalyst. Closing the position is the remaining option.
        </p>
      ) : (
        <>
          <ul className="space-y-2">
            <FixCard plan={scan.fixes[0]} scan={scan} wallet={wallet} recommended />
          </ul>
          {scan.fixes.length > 1 && (
            <details className="group">
              <summary className="flex cursor-pointer items-center gap-1.5 text-sm text-muted hover:text-fg">
                <Chevron />
                More options ({scan.fixes.length - 1})
              </summary>
              <ul className="mt-2 space-y-2">
                {scan.fixes.slice(1).map((plan) => (
                  <FixCard key={`${plan.kind}-${plan.sizeDelta}-${plan.collateralDelta}`} plan={plan} scan={scan} wallet={wallet} />
                ))}
              </ul>
            </details>
          )}
        </>
      )}
      {hedge && <MacroHedgeCard hedge={hedge} symbol={scan.position.symbol} side={scan.position.size >= 0 ? 1 : -1} />}
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
        <a
          href={blinkUrl(origin, wallet, scan.position.symbol, scan.position.subaccountIndex)}
          target="_blank"
          rel="noreferrer"
          className="text-accent hover:underline"
        >
          Open as a Blink
        </a>
        <a href={solflareUrl(pageUrl)} target="_blank" rel="noreferrer" className="text-accent hover:underline">
          Open in Solflare
        </a>
      </div>
    </div>
  );
}
