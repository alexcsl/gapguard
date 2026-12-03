import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { closedWindows, type PhoenixCalendar } from "./calendar";
import { earningsWindow } from "./catalysts";
import { fixtureFetch } from "./fixtureFetch";
import { createPhoenixData } from "./index";
import { iso, zonedToUtc } from "./time";

const fixture = <T>(name: string): T => JSON.parse(readFileSync(join(process.cwd(), "fixtures", name), "utf8"));
const equities = fixture<PhoenixCalendar>("calendar-us_equities_extended.json");
const cme = fixture<PhoenixCalendar>("calendar-cme_commodities.json");

const window = (date: string, time: "amc" | "bmo" | null) => {
  const w = earningsWindow(equities, date, time);
  return [iso(w.start), iso(w.end)];
};

describe("zonedToUtc", () => {
  it("follows New York DST", () => {
    expect(iso(zonedToUtc("2026-07-01", "09:30"))).toBe("2026-07-01T13:30:00.000Z");
    expect(iso(zonedToUtc("2026-12-01", "09:30"))).toBe("2026-12-01T14:30:00.000Z");
    expect(iso(zonedToUtc("2026-03-08", "03:00"))).toBe("2026-03-08T07:00:00.000Z");
    expect(iso(zonedToUtc("2026-11-01", "00:00"))).toBe("2026-11-01T04:00:00.000Z");
    expect(iso(zonedToUtc("2026-11-02", "00:00"))).toBe("2026-11-02T05:00:00.000Z");
  });
});

describe("earningsWindow", () => {
  it("amc in winter runs from the close to the next open plus an hour", () => {
    expect(window("2026-12-02", "amc")).toEqual(["2026-12-02T21:00:00.000Z", "2026-12-03T15:30:00.000Z"]);
  });

  it("amc in summer uses EDT", () => {
    expect(window("2026-08-26", "amc")).toEqual(["2026-08-26T20:00:00.000Z", "2026-08-27T14:30:00.000Z"]);
  });

  it("amc on the Friday before DST starts spans the weekend and the clock change", () => {
    expect(window("2026-03-06", "amc")).toEqual(["2026-03-06T21:00:00.000Z", "2026-03-09T14:30:00.000Z"]);
  });

  it("bmo on the Monday after DST ends starts at the previous Friday close", () => {
    expect(window("2026-11-02", "bmo")).toEqual(["2026-10-30T20:00:00.000Z", "2026-11-02T15:30:00.000Z"]);
  });

  it("skips calendar holidays when finding the next trading day", () => {
    expect(window("2026-11-25", "amc")).toEqual(["2026-11-25T21:00:00.000Z", "2026-11-27T15:30:00.000Z"]);
  });

  it("unknown time covers both the prior close and the next open", () => {
    expect(window("2027-02-24", null)).toEqual(["2027-02-23T21:00:00.000Z", "2027-02-25T15:30:00.000Z"]);
  });
});

describe("closedWindows", () => {
  it("finds the equities weekend INTERNAL window in EST and EDT", () => {
    const dec = closedWindows(equities, Date.parse("2026-12-03T00:00:00Z"), Date.parse("2026-12-08T00:00:00Z"));
    expect(dec.map((w) => [iso(w.start), iso(w.end), w.includesWeekend])).toEqual([
      ["2026-12-05T01:00:00.000Z", "2026-12-07T01:00:00.000Z", true],
    ]);
    const jun = closedWindows(equities, Date.parse("2026-06-10T00:00:00Z"), Date.parse("2026-06-15T00:00:00Z"));
    expect(jun.map((w) => [iso(w.start), iso(w.end)])).toEqual([["2026-06-13T00:00:00.000Z", "2026-06-15T00:00:00.000Z"]]);
  });

  it("returns Thanksgiving and the half-day weekend as separate windows", () => {
    const w = closedWindows(equities, Date.parse("2026-11-24T00:00:00Z"), Date.parse("2026-11-30T00:00:00Z"));
    expect(w.map((x) => [iso(x.start), iso(x.end), x.includesWeekend])).toEqual([
      ["2026-11-26T01:00:00.000Z", "2026-11-27T01:00:00.000Z", false],
      ["2026-11-27T18:00:00.000Z", "2026-11-30T01:00:00.000Z", true],
    ]);
  });

  it("uses inactive hours for CME commodities and ignores the daily 1h break", () => {
    const w = closedWindows(cme, Date.parse("2026-12-03T00:00:00Z"), Date.parse("2026-12-08T00:00:00Z"));
    expect(w.map((x) => [iso(x.start), iso(x.end)])).toEqual([["2026-12-04T22:00:00.000Z", "2026-12-06T23:00:00.000Z"]]);
  });
});

describe("loadCatalysts", () => {
  const data = createPhoenixData({ fetch: fixtureFetch() });
  const now = new Date("2026-12-03T06:00:00Z");

  it("returns the ongoing earnings window, weekends and macro for CRM, sorted", async () => {
    const c = await data.loadCatalysts("CRM", 10, now);
    expect(c.map((x) => [x.kind, x.startsAt])).toEqual([
      ["earnings", "2026-12-02T21:00:00.000Z"],
      ["weekend", "2026-12-05T01:00:00.000Z"],
      ["macro", "2026-12-09T19:00:00.000Z"],
      ["macro", "2026-12-10T13:30:00.000Z"],
      ["weekend", "2026-12-12T01:00:00.000Z"],
    ]);
    expect(c[1]).toMatchObject({ symbol: "CRM", source: "phoenix_calendar", endsAt: "2026-12-07T01:00:00.000Z" });
  });

  it("includes earnings from metadata", async () => {
    const c = await data.loadCatalysts("AVGO", 7, now);
    const e = c.find((x) => x.kind === "earnings")!;
    expect(e).toMatchObject({
      startsAt: "2026-12-09T21:00:00.000Z",
      endsAt: "2026-12-10T15:30:00.000Z",
      source: "phoenix_metadata",
    });
    expect(e.label).toContain("after close");
  });

  it("gives crypto markets only macro catalysts", async () => {
    const c = await data.loadCatalysts("BTC", 60, now);
    expect(c.length).toBeGreaterThan(0);
    expect(c.every((x) => x.kind === "macro")).toBe(true);
  });

  it("uses the CME calendar for commodities", async () => {
    const c = await data.loadCatalysts("GOLD", 4, now);
    expect(c.filter((x) => x.kind === "weekend").map((x) => x.startsAt)).toEqual(["2026-12-04T22:00:00.000Z"]);
  });
});
