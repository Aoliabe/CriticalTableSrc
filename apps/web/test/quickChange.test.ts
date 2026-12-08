import { describe, expect, it } from "vitest";
import { quickChange } from "../src/sessionSrc/panels/tokens/quickChange";

describe("+x and -x on a token's resource", () => {
  const hp = { v: 10, m: 20 };
  it("adds, takes away and sets", () => {
    expect(quickChange(hp, "-7", true)).toEqual({ v: 3, m: 20 });
    expect(quickChange(hp, "+ 3", true)).toEqual({ v: 13, m: 20 });
    expect(quickChange(hp, "15", true)).toEqual({ v: 15, m: 20 });
    expect(quickChange(hp, "−4", true)).toEqual({ v: 6, m: 20 });
  });
  it("stops a bar's + at its maximum, not below where it is", () => {
    expect(quickChange(hp, "+50", true)).toEqual({ v: 20, m: 20 });
    expect(quickChange({ v: 25, m: 20 }, "+1", true)).toEqual({ v: 25, m: 20 });
    expect(quickChange(hp, "-30", true)).toEqual({ v: -20, m: 20 });
  });
  it("counts from nothing, and has no maximum on a single value", () => {
    expect(quickChange({ v: null, m: null }, "+2", false)).toEqual({ v: 2, m: null });
    expect(quickChange({ v: 5, m: 3 }, "+5", false)).toEqual({ v: 10, m: null });
  });
  it("refuses what isn't a number", () => {
    for (const typed of ["", "abc", "+-2", "1.5", "+123456"]) expect(quickChange(hp, typed, true)).toBeNull();
  });
});
