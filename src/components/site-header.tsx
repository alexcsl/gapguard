import Link from "next/link";
import { ThemeToggle } from "./theme-toggle";
import { WalletButton } from "./wallet-button";

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-20 border-b border-border bg-bg/90 backdrop-blur">
      <div className="mx-auto flex h-14 max-w-6xl items-center gap-3 px-4">
        <Link
          href="/"
          className="flex items-center gap-2 rounded-md font-semibold tracking-tight focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          <svg viewBox="0 0 20 20" className="h-5 w-5 text-accent" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
            <path d="M2 13h5l2-6 2 9 2-4h5" />
          </svg>
          Gapguard
        </Link>
        <nav className="flex items-center text-sm text-muted sm:ml-2">
          <Link
            href="/board"
            className="inline-flex h-10 items-center rounded-md px-2 hover:text-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            Board
          </Link>
          <Link
            href="/exchange"
            className="inline-flex h-10 items-center rounded-md px-2 hover:text-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            Exposure
          </Link>
          <Link
            href="/replay"
            className="hidden h-10 items-center rounded-md px-2 sm:inline-flex hover:text-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            Replay
          </Link>
        </nav>
        <div className="ml-auto flex items-center gap-2">
          <ThemeToggle />
          <WalletButton />
        </div>
      </div>
    </header>
  );
}
