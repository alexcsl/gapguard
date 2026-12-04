"use client";

import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { VersionedTransaction } from "@solana/web3.js";
import { useCallback, useEffect, useState } from "react";
import type { WebPositionScan } from "@/lib/web/api-types";
import { AUTOPILOT_LEAD_MINUTES, type AutopilotOrder, type PrepareResponse } from "@/lib/web/autopilot-types";
import { shortAddress, utcDateTime } from "@/lib/web/format";
import { buttonClass } from "./ui";

type Phase =
  | { status: "idle" }
  | { status: "working"; message: string }
  | { status: "error"; message: string };

const CUT_OPTIONS = [25, 50, 75, 100];

async function post<T>(url: string, body: unknown): Promise<T> {
  const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error ?? `Request failed (HTTP ${res.status}).`);
  return json as T;
}

const decode = (b64: string) => VersionedTransaction.deserialize(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)));
const encode = (tx: VersionedTransaction) => btoa(String.fromCharCode(...tx.serialize()));

function suggestedCut(scan: WebPositionScan): number {
  const reduce = scan.fixes.find((f) => f.kind === "reduce");
  if (!reduce || scan.position.size === 0) return 50;
  const pct = Math.abs(reduce.sizeDelta / scan.position.size) * 100;
  return CUT_OPTIONS.find((c) => c >= pct - 0.5) ?? 100;
}

const STATUS_TEXT: Record<AutopilotOrder["status"], string> = {
  armed: "Armed",
  sent: "Cut sent",
  stood_down: "Stood down",
  cancelled: "Cancelled",
  failed: "Failed",
  expired: "Expired",
};

export function AutopilotCard({ scan, wallet }: { scan: WebPositionScan; wallet: string }) {
  const { publicKey, sendTransaction, signTransaction } = useWallet();
  const { connection } = useConnection();
  const p = scan.position;
  const [order, setOrder] = useState<AutopilotOrder | null>(null);
  const [cut, setCut] = useState(() => suggestedCut(scan));
  const [phase, setPhase] = useState<Phase>({ status: "idle" });
  const canSign = publicKey?.toBase58() === wallet && !!signTransaction;
  const ident = { wallet, symbol: p.symbol, sub: p.subaccountIndex };

  const refresh = useCallback(async () => {
    const res = await fetch(`/api/autopilot?wallet=${wallet}`);
    const json = (await res.json().catch(() => ({}))) as { orders?: AutopilotOrder[] };
    setOrder(json.orders?.find((o) => o.symbol === p.symbol && o.sub === p.subaccountIndex) ?? null);
  }, [wallet, p.symbol, p.subaccountIndex]);

  useEffect(() => {
    refresh().catch(() => undefined);
  }, [refresh]);

  const turnOn = async () => {
    try {
      setPhase({ status: "working", message: "Building the cut and simulating it on mainnet..." });
      let prep = await post<PrepareResponse>("/api/autopilot", { ...ident, cutPct: cut });
      if (prep.step === "create") {
        setPhase({ status: "working", message: `One-time setup: approve a ${prep.rentSol.toFixed(4)} SOL deposit for this position's Autopilot account.` });
        const sig = await sendTransaction(decode(prep.tx), connection);
        setPhase({ status: "working", message: "Waiting for the setup to confirm..." });
        await connection.confirmTransaction(sig, "confirmed");
        for (let i = 0; i < 5 && prep.step === "create"; i++) {
          await new Promise((r) => setTimeout(r, 1500));
          prep = await post<PrepareResponse>("/api/autopilot", { ...ident, cutPct: cut });
        }
        if (prep.step === "create") throw new Error("The setup has not confirmed yet. Try again in a moment.");
      }
      setPhase({ status: "working", message: "Sign the cut in your wallet. It is stored, not sent." });
      const signed = await signTransaction!(decode(prep.tx));
      const { order: armed } = await post<{ order: AutopilotOrder }>("/api/autopilot/arm", { armId: prep.armId, signedTx: encode(signed) });
      setOrder(armed);
      setPhase({ status: "idle" });
    } catch (e) {
      setPhase({ status: "error", message: e instanceof Error ? e.message : String(e) });
    }
  };

  const cancel = async () => {
    try {
      setPhase({ status: "working", message: "Approve the cancel in your wallet. It makes the signed cut invalid on-chain." });
      const { tx } = await post<{ tx: string }>("/api/autopilot/cancel", { ...ident, step: "build" });
      const sig = await sendTransaction(decode(tx), connection);
      await connection.confirmTransaction(sig, "confirmed");
      const { order: cancelled } = await post<{ order: AutopilotOrder | null }>("/api/autopilot/cancel", { ...ident, step: "confirm" });
      setOrder(cancelled);
      setPhase({ status: "idle" });
    } catch (e) {
      setPhase({ status: "error", message: e instanceof Error ? e.message : String(e) });
    }
  };

  const busy = phase.status === "working";
  const armed = order?.status === "armed";
  const unsentSignature = order?.status === "stood_down" || order?.status === "expired" || order?.status === "failed";

  return (
    <div className="space-y-3 rounded-lg border border-accent/40 bg-bg p-3 sm:p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="font-semibold">Autopilot</p>
        {order && <span className={`text-xs font-medium ${armed ? "text-safe" : "text-muted"}`}>{STATUS_TEXT[order.status]}</span>}
      </div>
      {armed ? (
        <p className="text-sm text-muted">
          About {AUTOPILOT_LEAD_MINUTES} minutes before <span className="text-fg">{order.catalyst.label}</span> ({utcDateTime(order.catalyst.startsAt)}),
          Gapguard re-checks this position. If it is still at risk, it sends your signed {order.cutPct}% cut. If not, it does nothing.
        </p>
      ) : (
        <p className="text-sm text-muted">
          Asleep at the close? Sign a reduce-only cut now. Gapguard sends it about {AUTOPILOT_LEAD_MINUTES} minutes before the next risky
          event, only if the position is still at risk then. You can cancel it any time, and Gapguard never holds your keys.
        </p>
      )}
      {order && !armed && order.note && (
        <p className="text-xs text-muted">
          Last run: {order.note}
          {order.signature && (
            <>
              {" "}
              <a className="text-accent underline" href={`https://solscan.io/tx/${order.signature}`} target="_blank" rel="noreferrer">
                View on Solscan
              </a>
            </>
          )}
        </p>
      )}
      {unsentSignature && canSign && (
        <p className="text-xs text-muted">
          Gapguard deleted its copy of your signed cut, but the signature stays valid until the nonce moves.{" "}
          <button type="button" className="text-accent underline disabled:opacity-50" onClick={cancel} disabled={busy}>
            Invalidate it on-chain
          </button>
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        {armed ? (
          canSign && (
            <button type="button" className={buttonClass.secondary} onClick={cancel} disabled={busy}>
              Cancel Autopilot
            </button>
          )
        ) : canSign ? (
          <>
            <label className="flex items-center gap-2 text-sm">
              <span className="text-muted">Cut</span>
              <select
                className="rounded-md border border-border bg-surface px-2 py-1.5 font-mono text-sm"
                value={cut}
                onChange={(e) => setCut(Number(e.target.value))}
                disabled={busy}
              >
                {CUT_OPTIONS.map((c) => (
                  <option key={c} value={c}>
                    {c === 100 ? "Close" : `${c}%`}
                  </option>
                ))}
              </select>
            </label>
            <button type="button" className={buttonClass.primary} onClick={turnOn} disabled={busy}>
              Turn on Autopilot
            </button>
          </>
        ) : (
          <span className="text-xs text-muted">
            {publicKey ? `Connected ${shortAddress(publicKey.toBase58())} is not this wallet.` : "Connect this wallet to turn on Autopilot."}
          </span>
        )}
      </div>
      {phase.status === "working" && (
        <p className="text-sm text-muted" role="status">
          {phase.message}
        </p>
      )}
      {phase.status === "error" && (
        <p className="rounded-lg border border-danger/40 bg-danger-bg p-3 text-sm text-danger" role="alert">
          {phase.message}
        </p>
      )}
    </div>
  );
}
