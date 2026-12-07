"use client";

import { oddsForCatalyst } from "@/lib/kalshi";
import { currentLiquidationPrice } from "@/lib/risk/liquidation";
import type { WebPositionScan } from "@/lib/web/api-types";
import { countdown, hitRateText, pct, price, usd, utcDateTime } from "@/lib/web/format";
import { FixPanel } from "./fix-panel";
import { MacroOddsLine, useMacroOdds } from "./macro-odds";
import { LevelBadge, levelText } from "./ui";

export function PositionDetail({
  scan,
  wallet,
  now,
  onFixed,
}: {
  scan: WebPositionScan;
  wallet: string;
  now: number | null;
  onFixed?: () => void;
}) {
  const p = scan.position;
  const timeline = [...scan.assessments].sort((a, b) => Date.parse(a.catalyst.startsAt) - Date.parse(b.catalyst.startsAt));
  const worst = scan.worst;
  const odds = useMacroOdds();

  return (
    <div className="grid gap-5 border-t border-border bg-surface-2/40 p-3 sm:p-4 lg:grid-cols-[1fr_1.1fr]">
      <div className="space-y-5">
        <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
          <div>
            <dt className="text-xs text-muted">Entry</dt>
            <dd className="font-mono">{price(p.entryPrice)}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted">Mark</dt>
            <dd className="font-mono">{price(p.markPrice)}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted">Liquidation</dt>
            <dd className="font-mono">{price(currentLiquidationPrice(p))}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted">Collateral</dt>
            <dd className="font-mono">{usd(p.collateral)}</dd>
          </div>
        </dl>

        {worst && (
          <div className="space-y-2">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-muted">Why</h3>
            <ul className="space-y-1 text-sm">
              {worst.reasons.map((r) => (
                <li key={r} className="flex gap-2">
                  <span className={`mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-current ${levelText[worst.level]}`} aria-hidden />
                  <span>{r}</span>
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className="space-y-2">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-muted">Catalyst timeline</h3>
          {timeline.length === 0 ? (
            <p className="text-sm text-muted">No scheduled catalyst for {p.symbol} in the scan horizon.</p>
          ) : (
            <ol className="relative space-y-3 border-l border-border pl-4">
              {timeline.map((a) => {
                const isWorst = a === worst || (worst && a.catalyst.startsAt === worst.catalyst.startsAt && a.catalyst.kind === worst.catalyst.kind);
                const macroOdds = a.catalyst.kind === "macro" && odds ? oddsForCatalyst(odds, a.catalyst.label, a.catalyst.endsAt) : null;
                return (
                  <li key={`${a.catalyst.kind}-${a.catalyst.startsAt}`} className="relative">
                    <span
                      className={`absolute -left-[21px] top-1.5 h-2.5 w-2.5 rounded-full border-2 border-surface bg-current ${levelText[a.level]}`}
                      aria-hidden
                    />
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span className="text-sm font-medium">{a.catalyst.label}</span>
                      <LevelBadge level={a.level} />
                      {isWorst && <span className="text-xs text-muted">worst</span>}
                    </div>
                    <p className="text-xs text-muted">
                      {utcDateTime(a.catalyst.startsAt)}
                      {now !== null && <> · {countdown(a.catalyst.startsAt, a.catalyst.endsAt, now)}</>}
                    </p>
                    {macroOdds && <MacroOddsLine odds={macroOdds} compact />}
                    <p className="text-xs">
                      {a.historicalHitRate === null
                        ? hitRateText(null, a.stats)
                        : `${hitRateText(a.historicalHitRate, a.stats, a.distanceToLiq)} reached ${pct(a.distanceToLiq)}`}
                      {a.stats.moves.length > 0 && (
                        <span className="text-muted">
                          {" "}
                          · typical {pct(Math.abs(a.stats.p50))}, largest {pct(Math.max(...a.stats.moves.map(Math.abs)))}
                        </span>
                      )}
                    </p>
                  </li>
                );
              })}
            </ol>
          )}
        </div>
      </div>

      <FixPanel scan={scan} wallet={wallet} onFixed={onFixed} />
    </div>
  );
}
