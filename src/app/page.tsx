import Link from "next/link";
import { CatalystStrip } from "@/components/catalyst-strip";
import { GapHero } from "@/components/gap-hero";
import { CountUp, Reveal, SplitHeadline } from "@/components/motion";
import { Panel, focusRing } from "@/components/ui";
import { WalletEntry } from "@/components/wallet-entry";

const EVIDENCE = [
  { id: "CRDO-2026-12-01", symbol: "CRDO", date: "Dec 1", move: -13.0, note: null, hit: "10x longs" },
  { id: "MRVL-2026-12-01", symbol: "MRVL", date: "Dec 1", move: -8.8, note: null, hit: "10x longs" },
  { id: "SNOW-2026-12-02", symbol: "SNOW", date: "Dec 2", move: 11.3, note: null, hit: "10x shorts" },
  { id: "CRM-2026-12-02", symbol: "CRM", date: "Dec 2", move: -13.0, note: "within one hour", hit: "10x longs" },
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
    <div className="space-y-24 pt-10 sm:space-y-32 sm:pt-20">
      <section className="grid gap-12 lg:grid-cols-[1.05fr_1fr] lg:items-center lg:gap-16">
        <div className="space-y-8">
          <div className="space-y-5">
            <p className="gg-enter font-mono text-xs uppercase tracking-[0.18em] text-faint">
              Gap protection for Phoenix perps, priced with Kalshi odds
            </p>
            <SplitHeadline className="max-w-[21ch] text-4xl font-semibold leading-[1.05] tracking-tighter text-balance sm:text-5xl lg:text-[3.25rem]">
              A stop-loss can&apos;t catch a gap. <span className="text-muted">Gapguard cuts your position before the gap opens.</span>
            </SplitHeadline>
            <p className="gg-enter max-w-[58ch] text-base leading-relaxed text-muted text-pretty" style={{ "--i": 3 } as React.CSSProperties}>
              Phoenix stock perps trade around the clock, but earnings, Fed decisions, CPI prints and the Monday reopen arrive as one jump
              that skips past stops and liquidation prices. Gapguard scores each position against that asset&apos;s own past gaps and live
              Kalshi odds, then fixes it now or on Autopilot.
            </p>
          </div>
          <Panel className="scroll-mt-24 p-4 sm:p-5" id="check" index={4}>
            <WalletEntry />
          </Panel>
          <div className="gg-enter flex flex-wrap items-center gap-x-4 gap-y-1 text-sm" style={{ "--i": 5 } as React.CSSProperties}>
            <Link
              href={`/w/${TRADER_WALLET}`}
              className={`group inline-flex h-10 items-center gap-2 rounded-lg font-medium text-accent ${focusRing}`}
            >
              No Phoenix wallet? Try a live equity &amp; commodity trader
              <span className="transition-transform duration-200 group-hover:translate-x-1">{arrow}</span>
            </Link>
            <Link href={`/w/${MAKER_WALLET}`} className={`text-xs text-muted hover:text-fg hover:underline ${focusRing}`}>
              or a large market maker
            </Link>
          </div>
        </div>
        <div className="gg-enter" style={{ "--i": 2 } as React.CSSProperties}>
          <GapHero />
        </div>
      </section>

      <Reveal as="section" className="space-y-8">
        <div data-reveal className="flex flex-wrap items-end justify-between gap-4">
          <div className="space-y-2">
            <p className="font-mono text-xs uppercase tracking-[0.18em] text-faint">Last week on Phoenix</p>
            <h2 className="max-w-[24ch] text-2xl font-semibold tracking-tight text-balance sm:text-3xl">
              Four reports. Four gaps wider than a 10x liquidation.
            </h2>
          </div>
          <p className="max-w-[44ch] text-sm text-muted text-pretty">
            Worst mark move in the first 20 hours after each earnings close. At 10x with Phoenix&apos;s default maintenance margin, a
            position is liquidated after roughly a 5% adverse move.
          </p>
        </div>
        <dl className="grid grid-cols-2 border-y border-border lg:grid-cols-4">
          {EVIDENCE.map((e, i) => (
            <div
              key={e.symbol}
              data-reveal
              className={`group relative space-y-3 border-border px-2 py-6 transition-colors hover:bg-surface/60 sm:px-6 ${i % 2 === 1 ? "border-l pl-5" : ""} ${i > 1 ? "border-t lg:border-t-0" : ""} ${i === 2 ? "lg:border-l lg:pl-6" : ""}`}
            >
              <dt className="flex items-baseline justify-between gap-2 text-xs text-muted">
                <Link
                  href={`/replay?e=${e.id}`}
                  className={`rounded font-mono text-sm font-semibold text-fg after:absolute after:inset-0 group-hover:text-accent ${focusRing}`}
                >
                  {e.symbol}
                </Link>
                <span>{e.date}, after close</span>
              </dt>
              <dd className={`font-mono text-4xl font-semibold tracking-tight sm:text-5xl ${e.move < 0 ? "text-danger" : "text-safe"}`}>
                <CountUp value={e.move} />
              </dd>
              <dd className="text-xs text-muted">
                Liquidated {e.hit}
                {e.note && `, ${e.note}`}
              </dd>
            </div>
          ))}
        </dl>
        <Link href="/replay" data-reveal className={`group inline-flex items-center gap-2 text-sm font-medium text-accent ${focusRing}`}>
          Watch a 10x CRM long go through it, candle by candle
          <span className="transition-transform duration-200 group-hover:translate-x-1">{arrow}</span>
        </Link>
      </Reveal>

      <section aria-labelledby="how-heading" className="grid gap-10 lg:grid-cols-[0.8fr_1.2fr] lg:gap-16">
        <div className="space-y-3 lg:sticky lg:top-28 lg:self-start">
          <p className="font-mono text-xs uppercase tracking-[0.18em] text-faint">How it works</p>
          <h2 id="how-heading" className="max-w-[18ch] text-2xl font-semibold tracking-tight text-balance sm:text-3xl">
            Check the risk, fix it in one signature, then prove the call.
          </h2>
        </div>
        <Reveal as="ol" className="divide-y divide-border border-y border-border">
          {PILLARS.map((s, i) => (
            <li key={s.title} data-reveal className="group grid gap-x-6 gap-y-2 py-7 sm:grid-cols-[4rem_1fr]">
              <span className="font-mono text-sm text-faint transition-colors duration-300 group-hover:text-accent">0{i + 1}</span>
              <div className="space-y-2">
                <h3 className="text-lg font-semibold tracking-tight">{s.title}</h3>
                <p className="max-w-[60ch] text-sm leading-relaxed text-muted">{s.body}</p>
                <Link href={s.link.href} className={`inline-flex items-center gap-2 pt-1 text-sm font-medium text-accent ${focusRing}`}>
                  {s.link.label}
                  <span className="transition-transform duration-200 group-hover:translate-x-1">{arrow}</span>
                </Link>
              </div>
            </li>
          ))}
        </Reveal>
      </section>

      <CatalystStrip />

      <section className="flex flex-wrap items-center justify-between gap-4 border-t border-border pt-8">
        <p className="max-w-[48ch] text-sm text-muted">
          For Phoenix itself: how much open trader notional faces the next catalysts, across every known wallet.
        </p>
        <Link href="/exchange" className={`group inline-flex items-center gap-2 text-sm font-medium text-accent ${focusRing}`}>
          Exchange-wide exposure
          <span className="transition-transform duration-200 group-hover:translate-x-1">{arrow}</span>
        </Link>
      </section>
    </div>
  );
}
