import { describe, expect, it } from "vitest";
import { parseCheck } from "./check";

describe("parseCheck", () => {
  it("reads symbol, leverage and side in any order", () => {
    expect(parseCheck("AVGO 10x short")).toEqual({ symbol: "AVGO", leverage: 10, side: -1 });
    expect(parseCheck("short 5 avgo")).toEqual({ symbol: "AVGO", leverage: 5, side: -1 });
    expect(parseCheck("gold 2.5X")).toEqual({ symbol: "GOLD", leverage: 2.5, side: 1 });
    expect(parseCheck("ORCL")).toEqual({ symbol: "ORCL", leverage: null, side: 1 });
  });

  it("needs a symbol", () => {
    expect(parseCheck("")).toBeNull();
    expect(parseCheck("10x long")).toBeNull();
  });
});
