import Link from "next/link";
import { CatalystStrip } from "@/components/catalyst-strip";
import { Panel, focusRing } from "@/components/ui";
import { WalletEntry } from "@/components/wallet-entry";

const EVIDENCE = [
  { symbol: "CRDO", date: "Dec 1", move: "-13.0%", note: null, hit: "10x longs" },
  { symbol: "MRVL", date: "Dec 1", move: "-9.4%", note: null, hit: "10x longs" },
  { symbol: "SNOW", date: "Dec 2", move: "+13.0%", note: null, hit: "10x shorts" },
  { symbol: "CRM", date: "Dec 2", move: "-13.0%", note: "within one hour", hit: "10x longs" },
];

const EXAMPLE_WALLET = "BdHBxJjFrR8Ra6wQfp3P5VyinXm7u2EcJ1CRwtN38BBA";

const STEPS = [
  { title: "Warn", body: "Every position is checked against the next earnings report, weekend close, CPI print and FOMC decision." },
  { title: "Odds", body: "Liquidation distance is compared with that asset's own past moves, counted as plainly as \"3 of 48 past weekends\". Macro releases show Kalshi's implied odds." },
  { title: "Fix", body: "Cut size or add collateral in one transaction, simulated on mainnet before you sign, or signed from a Telegram alert as a Blink." },
];

export default function Home() {
  return (
    <div className="space-y-10 pt-10 sm:pt-16">
      <section className="grid gap-8 lg:grid-cols-[1.15fr_1fr] lg:items-start">
        <div className="space-y-6">
          <div className="space-y-4">
            <p className="text-sm font-medium text-accent">Gap risk for Phoenix perps</p>
            <h1 className="text-3xl font-semibold leading-tight tracking-tight text-balance sm:text-4xl">
              Phoenix equity perps trade while the stock market sleeps. Earnings land and the price gaps through your liquidation.
            </h1>
            <p className="max-w-xl text-base text-muted text-pretty">
              On Dec 1 and 2, CRDO, MRVL, SNOW and CRM moved 9 to 13% on Phoenix within hours of reporting. Gapguard warns you
              before the catalyst, shows how often that asset has moved far enough to liquidate you, and builds the fix.
            </p>
          </div>
          <Panel className="scroll-mt-20 p-4 sm:p-5" id="check">
            <WalletEntry />
          </Panel>
          <div className="flex flex-wrap gap-x-6">
          <Link
            href="/replay"
            className={`inline-flex h-10 items-center gap-2 rounded-lg text-sm font-medium text-accent hover:underline ${focusRing}`}
          >
            See a replay: a 10x CRM long through Dec 2 earnings
            <svg viewBox="0 0 16 16" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
              <path d="M3 8h10M9 4l4 4-4 4" />
            </svg>
          </Link>
          <Link
            href="/board"
            className={`inline-flex h-10 items-center gap-2 rounded-lg text-sm font-medium text-accent hover:underline ${focusRing}`}
          >
            Gap board: the leverage that survived every past gap, per market
            <svg viewBox="0 0 16 16" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
              <path d="M3 8h10M9 4l4 4-4 4" />
            </svg>
          </Link>
          <Link
            href="/exchange"
            className={`inline-flex h-10 items-center gap-2 rounded-lg text-sm font-medium text-accent hover:underline ${focusRing}`}
          >
            Exchange-wide: how much Phoenix trader notional faces the next catalysts
            <svg viewBox="0 0 16 16" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
              <path d="M3 8h10M9 4l4 4-4 4" />
            </svg>
          </Link>
          <Link
            href={`/w/${EXAMPLE_WALLET}`}
            className={`inline-flex h-10 items-center gap-2 rounded-lg text-sm font-medium text-accent hover:underline ${focusRing}`}
          >
            Scan a live Phoenix wallet with 100+ positions
            <svg viewBox="0 0 16 16" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
              <path d="M3 8h10M9 4l4 4-4 4" />
            </svg>
          </Link>
          </div>
        </div>

        <Panel className="overflow-hidden">
          <div className="border-b border-border px-4 py-3">
            <h2 className="text-sm font-semibold">This week on Phoenix</h2>
            <p className="text-xs text-muted">Worst mark move in the first 20 hours after the earnings close</p>
          </div>
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-muted">
              <tr>
                <th scope="col" className="px-4 py-2 font-medium">Market</th>
                <th scope="col" className="px-4 py-2 font-medium">Report</th>
                <th scope="col" className="px-4 py-2 text-right font-medium">Move</th>
                <th scope="col" className="hidden px-4 py-2 font-medium sm:table-cell">Liquidated</th>
              </tr>
            </thead>
            <tbody>
              {EVIDENCE.map((e) => (
                <tr key={e.symbol} className="border-t border-border align-top">
                  <td className="px-4 py-2.5 font-mono font-semibold">{e.symbol}</td>
                  <td className="px-4 py-2.5 text-muted">{e.date}, after close</td>
                  <td className="px-4 py-2.5 text-right">
                    <span className={`font-mono ${e.move.startsWith("-") ? "text-danger" : "text-safe"}`}>{e.move}</span>
                    {e.note && <span className="block text-xs text-muted">{e.note}</span>}
                  </td>
                  <td className="hidden px-4 py-2.5 text-muted sm:table-cell">{e.hit}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="border-t border-border px-4 py-3 text-xs text-muted">
            At 10x with Phoenix&apos;s default maintenance margin, a position is liquidated after roughly a 5% adverse move.
          </p>
        </Panel>
      </section>

      <CatalystStrip />

      <section aria-labelledby="how-heading" className="space-y-3">
        <h2 id="how-heading" className="text-sm font-semibold">
          How it works
        </h2>
        <ol className="grid gap-2 sm:grid-cols-3">
          {STEPS.map((s, i) => (
            <li key={s.title} className="rounded-lg border border-border bg-surface p-4">
              <p className="text-xs font-medium text-muted">Step {i + 1}</p>
              <p className="mt-1 font-semibold">{s.title}</p>
              <p className="mt-1 text-sm text-muted">{s.body}</p>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
