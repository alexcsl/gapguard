import Link from "next/link";
import { NavLinks } from "./nav-links";
import { ThemeToggle } from "./theme-toggle";
import { WalletButton } from "./wallet-button";

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-20 border-b border-border bg-bg/55 backdrop-blur-xl backdrop-saturate-150">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-2 px-4 sm:h-14 sm:flex-nowrap sm:gap-3">
        <Link
          href="/"
          className="flex h-12 items-center gap-2 rounded-md font-semibold tracking-tight focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring sm:h-auto"
        >
          <svg viewBox="0 0 20 20" className="h-5 w-5 text-accent" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
            <path d="M2 13h5l2-6 2 9 2-4h5" />
          </svg>
          <span>Gapguard</span>
        </Link>
        <div className="ml-auto flex shrink-0 items-center gap-2 sm:order-3">
          <ThemeToggle />
          <WalletButton />
        </div>
        <NavLinks />
      </div>
    </header>
  );
}
