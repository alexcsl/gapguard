import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { closedWindows, type PhoenixCalendar } from "./calendar";
import { iso } from "./time";

const fixture = <T>(name: string): T => JSON.parse(readFileSync(join(process.cwd(), "fixtures", name), "utf8"));
const equities = fixture<PhoenixCalendar>("calendar-us_equities_extended.json");

describe("closedWindows right-edge lookahead", () => {
  it("does not truncate a weekend window whose end falls after toMs", () => {
    const windows = closedWindows(
      equities,
      Date.parse("2026-12-04T00:00:00Z"),
      Date.parse("2026-12-05T02:00:00Z"),
    );
    expect(windows.map((w) => [iso(w.start), iso(w.end), w.includesWeekend])).toEqual([
      ["2026-12-05T01:00:00.000Z", "2026-12-07T01:00:00.000Z", true],
    ]);
  });

  it("keeps the full Thanksgiving half-day weekend when toMs is right after Friday close", () => {
    const windows = closedWindows(
      equities,
      Date.parse("2026-11-27T12:00:00Z"),
      Date.parse("2026-11-27T20:00:00Z"),
    );
    expect(windows.map((w) => [iso(w.start), iso(w.end), w.includesWeekend])).toEqual([
      ["2026-11-27T18:00:00.000Z", "2026-11-30T01:00:00.000Z", true],
    ]);
  });
});
