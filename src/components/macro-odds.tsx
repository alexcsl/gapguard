"use client";

import { useEffect, useState } from "react";
import { CONTESTED_BELOW, pivotalRungs, type MacroOdds } from "@/lib/kalshi";
import type { MacroOddsResponse } from "@/lib/web/api-types";

let pending: Promise<MacroOdds[]> | null = null;

function fetchOdds(): Promise<MacroOdds[]> {
  if (!pending) {
    const req: Promise<MacroOdds[]> = fetch("/api/macro-odds")
      .then(async (r) => {
        const odds = r.ok ? ((await r.json()) as MacroOddsResponse).odds : null;
        if (!Array.isArray(odds)) throw new Error(`macro odds -> ${r.status}`);
        return odds;
      })
      .catch(() => {
        if (pending === req) pending = null;
        return [];
      });
    pending = req;
  }
  return pending;
}

export function useMacroOdds(): MacroOdds[] | null {
  const [odds, setOdds] = useState<MacroOdds[] | null>(null);
  useEffect(() => {
    let cancelled = false;
    fetchOdds().then((o) => !cancelled && setOdds(o));
    return () => {
      cancelled = true;
    };
  }, []);
  return odds;
}

export function oddsSummary(odds: MacroOdds, count = 2): string {
  return pivotalRungs(odds, count)
    .map((o) => `${o.label} ${Math.round(o.probability * 100)}%`)
    .join(", ");
}

export function MacroOddsLine({ odds, compact = false }: { odds: MacroOdds; compact?: boolean }) {
  const contested = odds.consensus < CONTESTED_BELOW;
  return (
    <p className={compact ? "text-xs" : "text-sm"}>
      <a
        href={odds.url}
        target="_blank"
        rel="noreferrer"
        className="text-accent hover:underline"
        title={`Implied by Kalshi prediction market prices: ${odds.title}`}
      >
        Kalshi
      </a>{" "}
      <span className="text-muted">{oddsSummary(odds, compact ? 1 : 2)}</span>
      {contested && <span className="ml-1 text-warn">{compact ? "contested" : "(contested, surprise risk is higher)"}</span>}
    </p>
  );
}
