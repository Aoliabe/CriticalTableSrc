import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { jsonRollables, jsonValues, parseSheetJson, resourceEntry, resourceOnSheet } from "../src/shared/sheet/json";

const example = readFileSync(join(__dirname, "../../../docs/examples/character-sheet.json"), "utf8");

describe("JSON character sheets", () => {
  it("keeps an entry's costs, and drops the ones that aren't", () => {
    const s = parseSheetJson(JSON.stringify({ format: "criticaltable-sheet", name: "X", sections: [{ title: "Ataques", entries: [
      { label: "Ataque Preciso", kind: "attack", roll: "3d6+5", cost: [{ resource: "PM", value: 10 }, { resource: "", value: 2 }, "PM"] },
      { label: "Soco", kind: "attack", roll: "3d6", cost: [] }] }] }));
    const [precise, punch] = s.sections[0]!.entries;
    expect(precise!.cost).toEqual([{ resource: "PM", value: 10 }]);
    expect(punch!.cost).toBeUndefined();
  });
  it("reads the example in the docs", () => {
    const s = parseSheetJson(example);
    expect(s.name).toBe("Aria Windrunner");
    const r = jsonRollables(s, "1d20");
    expect(r.find(x => x.kind === "initiative")?.roll).toBe("1d20+3");
    expect(r.filter(x => x.kind === "attack").map(x => x.roll)).toEqual(["1d20+5", "1d20+5"]);
    expect(r.find(x => x.kind === "damage" && x.of === "Longbow")?.roll).toBe("1d8+3");
  });
  it("gives an entry the short name its parts call it by", () => {
    const s = parseSheetJson(JSON.stringify({ format: "criticaltable-sheet", name: "X", sections: [
      { title: "Atributos", entries: [{ label: "Força", roll: "-1" }, { label: "Destreza", roll: "+3" }] },
      { title: "Perícias", entries: [{ label: "Luta", roll: "+5", parts: [{ label: "FOR", of: "Força" }, { label: "outros", value: 6 }] }] }] }));
    const r = jsonRollables(s);
    expect(r.find(x => x.label === "Força")?.aka).toEqual(["FOR"]);
    expect(r.find(x => x.label === "Destreza")?.aka).toBeUndefined();
  });
  it("fills the table's resources by name", () => {
    const s = parseSheetJson(example);
    expect(jsonValues(s, [{ id: 1, name: "hp", color: "", kind: "bar" }, { id: 2, name: "AC", color: "", kind: "value" }]))
      .toEqual({ 1: { v: 27, m: 27 }, 2: { v: 15, m: null } });
  });
  it("finds a resource's entry, with no maximum made up", () => {
    const s = parseSheetJson(JSON.stringify({ format: "criticaltable-sheet", name: "X", sections: [{ title: "A", entries: [
      { label: "PV", value: 20, max: 30 }, { label: "PM", value: 4 }, { label: "Defesa", value: "=10+%PM" }] }] }));
    const bar = (id: number, name: string) => ({ id, name, color: "", kind: "bar" as const });
    expect(resourceOnSheet(s, bar(1, "pv"))).toEqual({ v: 20, m: 30 });
    expect(resourceOnSheet(s, bar(2, "PM"))).toEqual({ v: 4, m: null });
    expect(resourceOnSheet(s, { id: 3, name: "Defesa", color: "", kind: "value" })).toEqual({ v: 14, m: null });
    expect(resourceEntry(s, bar(4, "Mana"))).toBeUndefined();
  });
  it("refuses what isn't a sheet and drops bad rolls", () => {
    expect(() => parseSheetJson("{}")).toThrow();
    expect(() => parseSheetJson("nope")).toThrow();
    const s = parseSheetJson(JSON.stringify({ format: "criticaltable-sheet", name: "X", sections: [{ title: "A", entries: [{ label: "Init", roll: "alert(1)" }] }] }));
    expect(s.sections[0]!.entries[0]!.roll).toBeUndefined();
  });
  it("keeps what's written about an entry, cut to its limit", () => {
    const s = parseSheetJson(JSON.stringify({ format: "criticaltable-sheet", name: "X", sections: [{ title: "Poderes", entries: [
      { label: "Sortudo", text: "  3 PM:\nrolar de novo  " }, { label: "Longo", text: "a".repeat(5000) }, { label: "Nada", text: 7 } ] }] }));
    const [a, b, c] = s.sections[0]!.entries;
    expect(a!.text).toBe("3 PM:\nrolar de novo");
    expect(b!.text).toHaveLength(4000);
    expect(c!.text).toBe("7");
  });
});
