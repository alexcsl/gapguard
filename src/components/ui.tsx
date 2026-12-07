import type { RiskLevel } from "@/lib/types";

export const focusRing = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

export const buttonClass = {
  primary: `inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-accent px-4 text-sm font-medium text-accent-fg hover:opacity-90 enabled:active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50 ${focusRing}`,
  secondary: `inline-flex h-10 items-center justify-center gap-2 rounded-lg border border-border-control bg-surface-2 px-4 text-sm font-medium text-fg hover:bg-border enabled:active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50 ${focusRing}`,
  ghost: `inline-flex h-10 items-center justify-center gap-2 rounded-lg px-3 text-sm text-muted hover:bg-surface-2 hover:text-fg ${focusRing}`,
};

const LEVEL: Record<RiskLevel, { label: string; cls: string; glyph: React.ReactNode }> = {
  danger: {
    label: "Danger",
    cls: "bg-danger-bg text-danger border-danger/40",
    glyph: <path d="M6 1.5L11 10.5H1z" fill="currentColor" />,
  },
  watch: {
    label: "Watch",
    cls: "bg-warn-bg text-warn border-warn/40",
    glyph: <circle cx="6" cy="6" r="4" fill="none" stroke="currentColor" strokeWidth="2" />,
  },
  safe: {
    label: "Safe",
    cls: "bg-safe-bg text-safe border-safe/40",
    glyph: <path d="M2 6.5l2.5 2.5L10 3.5" fill="none" stroke="currentColor" strokeWidth="2" />,
  },
};

export function LevelBadge({ level, className = "" }: { level: RiskLevel; className?: string }) {
  const l = LEVEL[level];
  return (
    <span
      className={`inline-flex h-6 shrink-0 items-center gap-1.5 rounded-md border px-2 text-xs font-semibold uppercase tracking-wide ${l.cls} ${className}`}
    >
      <svg viewBox="0 0 12 12" className="h-3 w-3" aria-hidden>
        {l.glyph}
      </svg>
      {l.label}
    </span>
  );
}

export const levelText: Record<RiskLevel, string> = {
  danger: "text-danger",
  watch: "text-warn",
  safe: "text-safe",
};

export function Skeleton({ className = "" }: { className?: string }) {
  return <span className={`gg-shimmer block rounded ${className}`} aria-hidden />;
}

/** Rotates when its parent <details> opens. */
export function Chevron({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 16 16" className={`gg-chevron h-3.5 w-3.5 shrink-0 ${className}`} fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
      <path d="M6 4l4 4-4 4" />
    </svg>
  );
}

export function Panel({
  children,
  className = "",
  id,
  index = 0,
}: {
  children: React.ReactNode;
  className?: string;
  id?: string;
  /** Position in a list of panels, for the staggered entrance. */
  index?: number;
}) {
  return (
    <section id={id} className={`gg-enter rounded-xl border border-border bg-surface ${className}`} style={{ "--i": index } as React.CSSProperties}>
      {children}
    </section>
  );
}
