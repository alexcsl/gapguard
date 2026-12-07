import { describe, expect, it } from "vitest";
import type { FixPlan } from "../types";
import { toTelegram } from "./bot";
import { NOW, WALLET, fixtureAssessment, fixtureCatalyst, fixtureScan } from "./fixtures";
import { escapeHtml, fixLink, formatAlert, formatDuration, formatRelative, formatSummary, formatUtc } from "./format";
import { renderPlain } from "./runner";
import { isWalletAddress } from "./wallet";

const fix: FixPlan = {
  kind: "reduce",
  description: "Cut size 50%: liquidation moves from 6.0% to 12.0% away, 1 of 4 past moves reach it",
  sizeDelta: -5,
  collateralDelta: 0,
  newDistanceToLiq: 0.12,
  newHitRate: 0.25,
};

describe("time formatting", () => {
  it("formats durations compactly", () => {
    expect(formatDuration(115 * 60_000)).toBe("1h 55m");
    expect(formatDuration(45 * 60_000)).toBe("45m");
    expect(formatDuration(120 * 60_000)).toBe("2h");
    expect(formatDuration((2 * 1440 + 3 * 60) * 60_000)).toBe("2d 3h");
  });

  it("formats relative and UTC times", () => {
    expect(formatRelative(new Date("2026-12-03T21:00:00Z"), NOW)).toBe("in 1h 55m");
    expect(formatRelative(new Date("2026-12-03T18:55:00Z"), NOW)).toBe("10m ago");
    expect(formatUtc(new Date("2026-12-03T21:00:00Z"))).toBe("Thu 3 Dec 21:00 UTC");
  });
});

describe("formatAlert", () => {
  it("renders header, catalyst, reasons, fix and buttons", () => {
    const msg = formatAlert(fixtureAssessment(), { now: NOW, appUrl: "https://gapguard.app/", fix, muteData: "mute:7" });
    expect(msg.text).toBe(
      [
        "<b>DANGER: AVGO long 10.0x</b>",
        "AVGO earnings, after close",
        "in 1h 55m (Thu 3 Dec 21:00 UTC)",
        "",
        "- Liquidation is 6.0% away",
        "- 2 of 4 past earnings reports moved further against a long",
        "",
        `<b>Fix:</b> ${fix.description}`,
        "",
        "Wallet BdHB...8BBA",
      ].join("\n"),
    );
    expect(msg.buttons).toEqual([
      { text: "Review fix", url: `https://gapguard.app/w/${WALLET}?symbol=AVGO` },
      { text: "Mute this event", callbackData: "mute:7" },
      {
        text: "Open in Solflare",
        url: `https://solflare.com/ul/v1/browse/${encodeURIComponent(`https://gapguard.app/w/${WALLET}?symbol=AVGO`)}?ref=${encodeURIComponent("https://gapguard.app")}`,
      },
      {
        text: "Sign cut in wallet",
        url: `https://dial.to/?action=${encodeURIComponent(`solana-action:https://gapguard.app/api/actions/fix?wallet=${WALLET}&symbol=AVGO&sub=0`)}&cluster=mainnet`,
      },
    ]);
    expect(msg.text).not.toMatch(/—/);
  });

  it("escapes HTML in labels and reasons and omits a missing fix", () => {
    const a = fixtureAssessment({ level: "watch", reasons: ["move <10% & rising"] });
    const msg = formatAlert(a, { now: NOW, appUrl: "http://localhost:3000", fix: null, muteData: "mute:1" });
    expect(msg.text).toContain("<b>WATCH: AVGO long 10.0x</b>");
    expect(msg.text).toContain("- move &lt;10% &amp; rising");
    expect(msg.text).not.toContain("Fix:");
  });

  it("renders a danger-now alert", () => {
    const a = fixtureAssessment({ level: "watch", distanceToLiq: 0.015, position: fixtureAssessment().position });
    const msg = formatAlert(a, { now: NOW, appUrl: "https://x.y", fix: null, reason: "near_liq", muteData: "mute:2" });
    expect(msg.text.split("\n").slice(0, 3)).toEqual([
      "<b>DANGER NOW: AVGO long 10.0x</b>",
      "Liquidation is 1.5% away from mark.",
      "Next: AVGO earnings, after close, in 1h 55m (Thu 3 Dec 21:00 UTC)",
    ]);
  });

  it("renders a danger-now alert without a catalyst cleanly", () => {
    const a = fixtureAssessment({
      level: "danger",
      distanceToLiq: 0.01,
      catalyst: fixtureCatalyst({ label: "", startsAt: "", endsAt: "" }),
      reasons: [],
    });
    const msg = formatAlert(a, { now: NOW, appUrl: "https://x.y", fix: null, reason: "near_liq", muteData: "mute:3" });
    expect(msg.text).toBe(
      ["<b>DANGER NOW: AVGO long 10.0x</b>", "Liquidation is 1.0% away from mark.", "", "Wallet BdHB...8BBA"].join("\n"),
    );
  });

  it("moves localhost links into the text for Telegram", () => {
    const msg = formatAlert(fixtureAssessment(), { now: NOW, appUrl: "http://localhost:3000", fix, muteData: "mute:7" });
    const tg = toTelegram(msg);
    expect(tg.text).toContain(`Review fix: http://localhost:3000/w/${WALLET}?symbol=AVGO`);
    expect(tg.keyboard.inline_keyboard.flat()).toEqual([{ text: "Mute this event", callback_data: "mute:7" }]);
    const pub = toTelegram(formatAlert(fixtureAssessment(), { now: NOW, appUrl: "https://gapguard.app", fix, muteData: "mute:7" }));
    expect(pub.keyboard.inline_keyboard.flat()).toHaveLength(4);
  });

  it("renders plain text for dry runs", () => {
    const plain = renderPlain(formatAlert(fixtureAssessment(), { now: NOW, appUrl: "https://g.app", fix: null, muteData: "mute:0" }));
    expect(plain.startsWith("DANGER: AVGO long 10.0x\n")).toBe(true);
    expect(plain).toContain(`[Review fix -> https://g.app/w/${WALLET}?symbol=AVGO] [Mute this event]`);
  });
});

describe("formatSummary", () => {
  it("names the riskiest position and its next catalyst", () => {
    const past = fixtureAssessment({ catalyst: fixtureCatalyst({ kind: "macro", label: "CPI", startsAt: "2026-12-03T13:30:00Z" }) });
    const text = formatSummary(fixtureScan([past, fixtureAssessment()]), NOW);
    expect(text).toBe(
      [
        "<b>BdHB...8BBA</b>: 1 open position",
        "Riskiest: AVGO long 10.0x, DANGER, liquidation 6.0% away",
        "Next catalyst: AVGO earnings, after close, in 1h 55m (Thu 3 Dec 21:00 UTC)",
      ].join("\n"),
    );
  });

  it("handles a wallet with no positions", () => {
    const text = formatSummary({ wallet: WALLET, scannedAt: NOW.toISOString(), horizonDays: 14, positions: [] }, NOW);
    expect(text).toContain("0 open positions");
    expect(text).toContain("No open Phoenix positions");
  });
});

describe("helpers", () => {
  it("validates wallet addresses", () => {
    expect(isWalletAddress(WALLET)).toBe(true);
    expect(isWalletAddress("11111111111111111111111111111111")).toBe(true);
    expect(isWalletAddress("abc")).toBe(false);
    expect(isWalletAddress("BdHBxJjFrR8Ra6wQfp3P5VyinXm7u2EcJ1CRwtN38BB0")).toBe(false);
    expect(isWalletAddress("z".repeat(44))).toBe(false);
  });

  it("escapes and builds links", () => {
    expect(escapeHtml("a<b>&c")).toBe("a&lt;b&gt;&amp;c");
    expect(fixLink("https://a.b//", "W", "S&P")).toBe("https://a.b/w/W?symbol=S%26P");
  });
});
