import { describe, expect, it } from "vitest";
import { duration, signedPct, usd } from "./format";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

describe("signedPct", () => {
  it("omits the sign when the rounded value is zero", () => {
    expect(signedPct(0)).toBe("0.0%");
    expect(signedPct(-0)).toBe("0.0%");
    expect(signedPct(0.0004)).toBe("0.0%");
    expect(signedPct(-0.0004)).toBe("0.0%");
    expect(signedPct(0, 0)).toBe("0%");
  });

  it("prefixes non-zero positive and negative moves", () => {
    expect(signedPct(0.113)).toBe("+11.3%");
    expect(signedPct(-0.088)).toBe("-8.8%");
    expect(signedPct(0.0006)).toBe("+0.1%");
    expect(signedPct(-0.0006)).toBe("-0.1%");
  });
});

describe("usd", () => {
  it("places the minus sign before the dollar symbol", () => {
    expect(usd(-50)).toBe("-$50");
    expect(usd(-50.25)).toBe("-$50.25");
    expect(usd(-1234)).toBe("-$1,234");
    expect(usd(-25000, true)).toBe("-$25K");
  });

  it("formats positive, zero, and non-finite amounts", () => {
    expect(usd(50)).toBe("$50");
    expect(usd(0)).toBe("$0");
    expect(usd(-0.001)).toBe("$0");
    expect(usd(25000, true)).toBe("$25K");
    expect(usd(Number.NaN)).toBe("n/a");
  });
});

describe("duration", () => {
  it("carries rounded minutes and hours instead of printing 60m or 24h", () => {
    expect(duration(59 * MINUTE + 45_000)).toBe("1h");
    expect(duration(HOUR + 59 * MINUTE + 45_000)).toBe("2h");
    expect(duration(23 * HOUR + 59 * MINUTE + 45_000)).toBe("1d");
    expect(duration(DAY + 23 * HOUR + 45 * MINUTE)).toBe("2d");
  });

  it("formats standard minute, hour, and day durations", () => {
    expect(duration(15_000)).toBe("1m");
    expect(duration(42 * MINUTE)).toBe("42m");
    expect(duration(HOUR + 30 * MINUTE)).toBe("1h 30m");
    expect(duration(DAY + 5 * HOUR)).toBe("1d 5h");
    expect(duration(3 * DAY)).toBe("3d");
  });
});
