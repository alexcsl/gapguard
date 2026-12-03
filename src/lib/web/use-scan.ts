"use client";

import { useCallback, useEffect, useState } from "react";
import type { ScanEvent, WebPositionScan, WebWalletScan } from "./api-types";
import { sortScans } from "./sort";

export type ScanState =
  | { status: "loading"; startedAt: number }
  | { status: "streaming"; startedAt: number; total: number; positions: WebPositionScan[] }
  | { status: "done"; scan: WebWalletScan }
  | { status: "error"; message: string; code: string; partial: WebPositionScan[] };

export function useScan(wallet: string, horizonDays = 14) {
  const [state, setState] = useState<ScanState>({ status: "loading", startedAt: Date.now() });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    const startedAt = Date.now();
    let partial: WebPositionScan[] = [];
    let total = 0;
    setState({ status: "loading", startedAt });

    const apply = (event: ScanEvent) => {
      switch (event.type) {
        case "start":
          total = event.total;
          setState({ status: "streaming", startedAt, total, positions: [] });
          break;
        case "position":
          partial = sortScans([...partial, event.scan]);
          setState({ status: "streaming", startedAt, total: event.total, positions: partial });
          break;
        case "done":
          setState({ status: "done", scan: event.scan });
          break;
        case "error":
          setState({ status: "error", message: event.error, code: event.code, partial });
          break;
      }
    };

    (async () => {
      try {
        const res = await fetch(`/api/scan?wallet=${encodeURIComponent(wallet)}&horizon=${horizonDays}&stream=1`, {
          signal: controller.signal,
          cache: "no-store",
        });
        if (!res.ok || !res.body) {
          const body = await res.json().catch(() => ({}));
          apply({ type: "error", error: body.error ?? `Scan failed (HTTP ${res.status}).`, code: body.code ?? "http" });
          return;
        }
        const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
        let buffer = "";
        let finished = false;
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += value;
          let nl: number;
          while ((nl = buffer.indexOf("\n")) >= 0) {
            const line = buffer.slice(0, nl).trim();
            buffer = buffer.slice(nl + 1);
            if (!line) continue;
            const event = JSON.parse(line) as ScanEvent;
            if (event.type === "done" || event.type === "error") finished = true;
            apply(event);
          }
        }
        if (!finished) apply({ type: "error", error: "The scan stopped before it finished. Try again.", code: "interrupted" });
      } catch (e) {
        if (controller.signal.aborted) return;
        apply({ type: "error", error: e instanceof Error ? e.message : "Network error.", code: "network" });
      }
    })();

    return () => controller.abort();
  }, [wallet, horizonDays, attempt]);

  const retry = useCallback(() => setAttempt((a) => a + 1), []);
  return { state, retry };
}
