// What's typed in a sheet, and the plain formulas worked out over it.
import { describe, expect, it } from "vitest";
import type { SheetField, SheetInput } from "../src/shared/sheet/types";
import { decimalsOf, numberOf, recalculated, simpleFormula, valuesNow, withTyped } from "../src/shared/sheet/form";

const input = (name: string, value: string | boolean, more: Partial<SheetInput> = {}): SheetInput =>
  ({ id: name, name, page: 0, rect: [0, 0, 20, 10], type: "text", value, align: "left", size: 0, color: "#000000", ...more });

describe("Acrobat's plain formulas", () => {
  it.each([
    [`AFSimple_Calculate("SUM", new Array ("a", "b"));`, { op: "SUM", of: ["a", "b"] }],
    [`AFSimple_Calculate("PRD", ["x"])`, { op: "PRD", of: ["x"] }],
    [`AFSimple_Calculate("MAX", "a, b , c")`, { op: "MAX", of: ["a", "b", "c"] }],
  ])("%s", (script, formula) => expect(simpleFormula(script)).toEqual(formula));
  it("others aren't worked out", () => {
    expect(simpleFormula(`event.value = this.getField("a").value * 2`)).toBeNull();
    expect(simpleFormula(`AFSimple_Calculate("POW", new Array("a"))`)).toBeNull();
    expect(simpleFormula("")).toBeNull();
  });
  it("decimals", () => {
    expect(decimalsOf(`AFNumber_Format(2, 0, 0, 0, "", true);`)).toBe(2);
    expect(decimalsOf("")).toBeUndefined();
  });
  it("numbers, as they're written", () => {
    expect([numberOf("+3"), numberOf("1,5"), numberOf("12 ft"), numberOf(""), numberOf(true), numberOf(undefined)]).toEqual([3, 1.5, 12, 0, 0, 0]);
  });
});

describe("values", () => {
  const inputs = [input("a", "2"), input("b", "3"), input("total", "5", { formula: { op: "SUM", of: ["a", "b"] } }),
                  input("twice", "10", { formula: { op: "SUM", of: ["total", "total"] } }), input("half", "", { formula: { op: "AVG", of: ["a", "b"] }, decimals: 1 })];
  it("what's typed, over what the PDF says", () => {
    expect(valuesNow(inputs, { a: "7" })).toMatchObject({ a: "7", b: "3", total: "5" });
  });
  it("formulas of formulas, only where they change", () => {
    expect(recalculated(inputs, valuesNow(inputs, { a: "7" }))).toEqual({ total: "10", twice: "20", half: "5.0" });
    expect(recalculated(inputs, valuesNow(inputs, { half: "2.5" }))).toEqual({});
  });
  it("the rules read what's typed, not over what's printed", () => {
    const fields: SheetField[] = [{ name: "a", page: 0, rect: [0, 0, 1, 1], text: "2", uses: [] }, { name: "x", page: 0, rect: [0, 0, 1, 1], text: "x", uses: [], printed: true }];
    expect(withTyped(fields, { a: "  9\n1 ", x: "y" }).map(f => f.text)).toEqual(["9 1", "x"]);
  });
});
