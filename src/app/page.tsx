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

const TRADER_WALLET = "GJgwbyn1KqzzraMFYWCiXKjC6hoTAnvU2bE2XKWMwD36";
const MAKER_WALLET = "BdHBxJjFrR8Ra6wQfp3P5VyinXm7u2EcJ1CRwtN38BBA";

const PILLARS = [
  {
    title: "Check",
    body: "Each position is tested against its next earnings report, weekend close, CPI print and FOMC decision, using that asset's own past moves: \"3 of the last 4 reports would have liquidated this\".",
    link: { href: "/board", label: "Check a market before you trade" },
  },
  {
    title: "Protect",
    body: "Cut size or add margin in one signed transaction. Or turn on Autopilot: sign a cut now, and Gapguard sends it an hour before the event only if the position is still at risk.",
    link: { href: "https://t.me/Gapguard_SOL_Bot", label: "Get Telegram alerts before each event" },
  },
  {
    title: "Proof",
    body: "Before every event, Gapguard records its call on each known Phoenix trader position. Afterwards it checks each call against what the price did, and publishes the result.",
    link: { href: "/record", label: "See the track record" },
  },
];

const arrow = (
  <svg viewBox="0 0 16 16" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
    <path d="M3 8h10M9 4l4 4-4 4" />
  </svg>
);

export default function Home() {
  return (
    <div className="space-y-10 pt-10 sm:pt-16">
      <section className="grid gap-8 lg:grid-cols-[1.15fr_1fr] lg:items-start">
        <div className="space-y-6">
          <div className="space-y-4">
            <p className="text-sm font-medium text-accent">Gap protection for Phoenix perps, priced with Kalshi odds</p>
            <h1 className="text-3xl font-semibold leading-tight tracking-tight text-balance sm:text-4xl">
              A stop-loss can&apos;t catch a gap. Gapguard cuts your position before the gap opens.
            </h1>
            <p className="max-w-xl text-base text-muted text-pretty">
              Phoenix stock perps trade around the clock, but earnings, Fed decisions, CPI prints and the Monday reopen arrive as one jump
              that skips past stops and liquidation prices. Gapguard scores each position against that asset&apos;s own past gaps and live
              Kalshi odds, then fixes it now or on Autopilot.
            </p>
          </div>
          <Panel className="scroll-mt-20 p-4 sm:p-5" id="check">
            <WalletEntry />
          </Panel>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
            <Link
              href={`/w/${TRADER_WALLET}`}
              className={`inline-flex h-10 items-center gap-2 rounded-lg font-medium text-accent hover:underline ${focusRing}`}
            >
              No Phoenix wallet? Try a live equity &amp; commodity trader
              {arrow}
            </Link>
            <Link href={`/w/${MAKER_WALLET}`} className={`text-xs text-muted hover:text-fg hover:underline ${focusRing}`}>
              or a large market maker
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
            At 10x with Phoenix&apos;s default maintenance margin, a position is liquidated after roughly a 5% adverse move.{" "}
            <Link href="/replay" className="text-accent hover:underline">
              Watch a 10x CRM long go through it
            </Link>
            .
          </p>
        </Panel>
      </section>

      <section aria-labelledby="how-heading" className="space-y-3">
        <h2 id="how-heading" className="text-sm font-semibold">
          How Gapguard works
        </h2>
        <ol className="grid gap-2 sm:grid-cols-3">
          {PILLARS.map((s) => (
            <li key={s.title} className="flex flex-col rounded-lg border border-border bg-surface p-4">
              <p className="font-semibold">{s.title}</p>
              <p className="mt-1 flex-1 text-sm text-muted">{s.body}</p>
              <Link href={s.link.href} className={`mt-3 inline-flex items-center gap-2 text-sm font-medium text-accent hover:underline ${focusRing}`}>
                {s.link.label}
                {arrow}
              </Link>
            </li>
          ))}
        </ol>
      </section>

      <CatalystStrip />

      <p className="text-sm text-muted">
        For Phoenix itself:{" "}
        <Link href="/exchange" className="text-accent hover:underline">
          how much open trader notional faces the next catalysts
        </Link>
        .
      </p>
    </div>
  );
}
