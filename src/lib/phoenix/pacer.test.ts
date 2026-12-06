import { describe, expect, it } from "vitest";
import { Pacer } from "./client";

describe("Pacer", () => {
  it("spaces concurrent callers by the gap instead of letting them burst", async () => {
    const pacer = new Pacer(40);
    const started = Date.now();
    const times: number[] = [];
    await Promise.all(Array.from({ length: 4 }, async () => {
      await pacer.wait();
      times.push(Date.now() - started);
    }));
    times.sort((a, b) => a - b);
    expect(times[0]).toBeLessThan(20);
    expect(times[3]).toBeGreaterThanOrEqual(110);
  });

  it("lets a burst through at once, then paces the rest", async () => {
    const pacer = new Pacer(40, 3);
    const started = Date.now();
    const times: number[] = [];
    await Promise.all(Array.from({ length: 5 }, async () => {
      await pacer.wait();
      times.push(Date.now() - started);
    }));
    times.sort((a, b) => a - b);
    expect(times[2]).toBeLessThan(20);
    expect(times[4]).toBeGreaterThanOrEqual(70);
  });
});
