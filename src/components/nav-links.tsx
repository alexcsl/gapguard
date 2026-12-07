"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const LINKS = [
  { href: "/board", label: "Markets", match: ["/board", "/m/"] },
  { href: "/replay", label: "Replay", match: ["/replay"] },
  { href: "/record", label: "Record", match: ["/record"] },
  { href: "/exchange", label: "Exchange", match: ["/exchange"] },
];

export function NavLinks() {
  const path = usePathname();
  return (
    <nav
      aria-label="Primary"
      className="order-3 -mx-4 flex w-[calc(100%+2rem)] items-center gap-1 overflow-x-auto border-t border-border/60 px-2 text-xs text-muted sm:order-2 sm:mx-0 sm:ml-2 sm:w-auto sm:gap-0 sm:overflow-visible sm:border-t-0 sm:px-0 sm:text-sm"
    >
      {LINKS.map((l) => {
        const active = l.match.some((m) => path.startsWith(m));
        return (
          <Link
            key={l.href}
            href={l.href}
            aria-current={active ? "page" : undefined}
            className={`gg-nav relative inline-flex h-10 shrink-0 items-center whitespace-nowrap rounded-md px-2 hover:text-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring ${active ? "text-fg" : ""}`}
          >
            {l.label}
          </Link>
        );
      })}
    </nav>
  );
}
