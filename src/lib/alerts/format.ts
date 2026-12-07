import type { WalletScan } from "../scan";
import type { FixPlan, Position, RiskAssessment, RiskLevel } from "../types";
import { blinkUrl, solflareUrl } from "../web/actions";

export interface Button {
  text: string;
  url?: string;
  callbackData?: string;
}

export interface AlertMessage {
  text: string;
  buttons: Button[];
}

export type AlertReason = "catalyst" | "near_liq";

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MINUTE = 60_000;

export function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

export function formatDuration(ms: number): string {
  const total = Math.max(0, Math.round(ms / MINUTE));
  const d = Math.floor(total / 1440);
  const h = Math.floor((total % 1440) / 60);
  const m = total % 60;
  if (d > 0) return h > 0 ? `${d}d ${h}h` : `${d}d`;
  if (h > 0) return m > 0 ? `${h}h ${m}m` : `${h}h`;
  return `${m}m`;
}

export function formatRelative(at: Date, now: Date): string {
  const diff = at.getTime() - now.getTime();
  if (Math.abs(diff) < MINUTE) return "now";
  return diff > 0 ? `in ${formatDuration(diff)}` : `${formatDuration(-diff)} ago`;
}

export function formatUtc(at: Date): string {
  const hh = String(at.getUTCHours()).padStart(2, "0");
  const mm = String(at.getUTCMinutes()).padStart(2, "0");
  return `${WEEKDAYS[at.getUTCDay()]} ${at.getUTCDate()} ${MONTHS[at.getUTCMonth()]} ${hh}:${mm} UTC`;
}

export function formatWhen(iso: string, now: Date): string {
  const at = new Date(iso);
  return `${formatRelative(at, now)} (${formatUtc(at)})`;
}

export function shortWallet(wallet: string): string {
  return wallet.length > 10 ? `${wallet.slice(0, 4)}...${wallet.slice(-4)}` : wallet;
}

export function pct(x: number): string {
  return `${(x * 100).toFixed(1)}%`;
}

export function sideOf(p: Position): string {
  return p.size >= 0 ? "long" : "short";
}

function positionLine(p: Position): string {
  return `${escapeHtml(p.symbol)} ${sideOf(p)} ${p.leverage.toFixed(1)}x`;
}

export function fixLink(appUrl: string, wallet: string, symbol: string): string {
  return `${appUrl.replace(/\/+$/, "")}/w/${encodeURIComponent(wallet)}?symbol=${encodeURIComponent(symbol)}`;
}

export function bestFix(plans: FixPlan[]): FixPlan | null {
  return plans[0] ?? null;
}

export function formatAlert(
  a: RiskAssessment,
  opts: { now: Date; appUrl: string; fix: FixPlan | null; reason?: AlertReason; muteData: string },
): AlertMessage {
  const reason = opts.reason ?? "catalyst";
  const level: RiskLevel = reason === "near_liq" ? "danger" : a.level;
  const p = a.position;
  const lines: string[] = [];
  const tag = reason === "near_liq" ? "DANGER NOW" : level.toUpperCase();
  lines.push(`<b>${tag}: ${positionLine(p)}</b>`);
  if (reason === "near_liq" && a.distanceToLiq !== null) {
    lines.push(`Liquidation is ${pct(a.distanceToLiq)} away from mark.`);
    if (a.catalyst.label && a.catalyst.startsAt) {
      lines.push(`Next: ${escapeHtml(a.catalyst.label)}, ${formatWhen(a.catalyst.startsAt, opts.now)}`);
    }
  } else {
    lines.push(`${escapeHtml(a.catalyst.label)}`);
    lines.push(formatWhen(a.catalyst.startsAt, opts.now));
  }
  const reasons = a.catalyst.label ? a.reasons.filter((r) => !r.startsWith(a.catalyst.label)) : a.reasons;
  if (reasons.length) {
    lines.push("");
    for (const r of reasons) lines.push(`- ${escapeHtml(r)}`);
  }
  if (opts.fix) {
    lines.push("");
    lines.push(`<b>Fix:</b> ${escapeHtml(opts.fix.description)}`);
  }
  lines.push("");
  lines.push(`Wallet ${shortWallet(p.wallet)}`);
  const reviewUrl = fixLink(opts.appUrl, p.wallet, p.symbol);
  const publicHttps = /^https:\/\//.test(opts.appUrl);
  return {
    text: lines.join("\n"),
    buttons: [
      { text: "Review fix", url: reviewUrl },
      { text: "Mute this event", callbackData: opts.muteData },
      ...(publicHttps ? [{ text: "Open in Solflare", url: solflareUrl(reviewUrl) }] : []),
      ...(opts.fix?.kind === "reduce" && publicHttps
        ? [{ text: "Sign cut in wallet", url: blinkUrl(opts.appUrl, p.wallet, p.symbol, p.subaccountIndex) }]
        : []),
    ],
  };
}

export function nextAssessment(assessments: RiskAssessment[], now: Date): RiskAssessment | null {
  const sorted = [...assessments].sort((a, b) => Date.parse(a.catalyst.startsAt) - Date.parse(b.catalyst.startsAt));
  return sorted.find((a) => Date.parse(a.catalyst.startsAt) >= now.getTime()) ?? sorted[0] ?? null;
}

export function formatSummary(scan: WalletScan, now: Date): string {
  const lines = [`<b>${shortWallet(scan.wallet)}</b>: ${scan.positions.length} open position${scan.positions.length === 1 ? "" : "s"}`];
  const top = scan.positions[0];
  if (!top) {
    lines.push("No open Phoenix positions right now. I will alert once you hold one.");
    return lines.join("\n");
  }
  const dist = top.worst?.distanceToLiq ?? null;
  const level = top.worst ? top.worst.level.toUpperCase() : "SAFE";
  lines.push(`Riskiest: ${positionLine(top.position)}, ${level}, liquidation ${dist === null ? "none" : `${pct(dist)} away`}`);
  const next = nextAssessment(top.assessments, now);
  lines.push(
    next
      ? `Next catalyst: ${escapeHtml(next.catalyst.label)}, ${formatWhen(next.catalyst.startsAt, now)}`
      : "Next catalyst: none in the next 14 days",
  );
  const flagged = scan.positions.filter((s) => s.worst && s.worst.level !== "safe").length;
  if (flagged > 1) lines.push(`${flagged} positions at watch or danger.`);
  return lines.join("\n");
}
