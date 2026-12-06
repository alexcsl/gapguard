"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const LINKS = [
  { href: "/board", label: "Markets", match: ["/board", "/m/"] },
  { href: "/record", label: "Record", match: ["/record"] },
  { href: "/exchange", label: "Exchange", match: ["/exchange"] },
];

export function NavLinks() {
  const path = usePathname();
  return (
    <nav className="flex items-center text-sm text-muted sm:ml-2">
      {LINKS.map((l) => {
        const active = l.match.some((m) => path.startsWith(m));
        return (
          <Link
            key={l.href}
            href={l.href}
            aria-current={active ? "page" : undefined}
            className={`gg-nav relative h-10 items-center rounded-md px-2 hover:text-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring ${active ? "text-fg" : ""} ${l.href === "/exchange" ? "hidden sm:inline-flex" : "inline-flex"}`}
          >
            {l.label}
          </Link>
        );
      })}
    </nav>
  );
}
