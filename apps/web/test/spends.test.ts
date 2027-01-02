// What an action takes from the sheet's own number columns (a kind's `spends`), with the D&D example system: arrows, a wand, potions.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { cleanActionRules, gameLists, readSystemFile, withGame } from "@criticaltable/shared";
import { liveSheet, parseSheetJson } from "../src/shared/sheet/json";
import { cellKey, fromLibraryChange, withEdits } from "../src/shared/sheet/jsonEdits";
import { cellSpends } from "../src/shared/sheet/spends";

const system = readSystemFile(readFileSync(new URL("../../../docs/examples/dnd5e-system.json", import.meta.url), "utf8"))!;
const rules = withGame(system.actions!, gameLists(system.targets!, system.resources!, system.effects!));
const model = system.models!.find(m => m.for?.includes("pc")) ?? system.models![0]!;

/** The example's sheet with these of its library, and cells typed by label. */
function made(add: [string, string][], cells: Record<string, Record<string, string>> = {}, also = rules) {
  const sheet = parseSheetJson(JSON.stringify(model.sheet)), changes: Record<string, unknown> = {};
  for (const [section, label] of add) {
    const c = fromLibraryChange(section, label), id = Object.keys(c)[0]!.split("|")[0]!;
    Object.assign(changes, c);
    for (const [name, v] of Object.entries(cells[label] ?? {})) changes[cellKey(id, name)] = v;
  }
  const live = liveSheet(withEdits(sheet, changes as never, also as never), [], undefined as never, also as never).sheet;
  const entry = (label: string) => live.sections.flatMap(s => s.entries).find(e => e.label === label)!;
  return { live, entry, spends: (label: string) => cellSpends(live as never, entry(label) as never, entry(label).action, 7, also.library) };
}

describe("a cost in the sheet's own columns", () => {
  it("a bow takes an arrow from the row its Ammunition names, its charges before its quantity", () => {
    const s = made([["Weapons", "Longbow"], ["Equipment", "Arrows (20)"]], { Longbow: { Ammunition: "Arrows (20)" } });
    expect(s.entry("Arrows (20)").cells).toMatchObject({ Charges: 20 });
    expect(s.spends("Longbow")).toMatchObject([{ file: 7, name: "Arrows (20)", n: 1, had: 20, key: expect.stringMatching(/\|c:Charges$/) }]);
  });
  it("one with none picked takes nothing; one whose row is gone says so", () => {
    expect(made([["Weapons", "Longbow"]]).spends("Longbow")).toEqual([]);
    expect(made([["Weapons", "Longbow"]], { Longbow: { Ammunition: "Arrows (20)" } }).spends("Longbow")).toEqual([{ file: 7, key: "", name: "Arrows (20)", n: 1, had: 0 }]);
  });
  it("the sheet offers only ammunition to pick", () => {
    const s = made([["Weapons", "Longbow"], ["Equipment", "Arrows (20)"], ["Equipment", "Backpack"]]);
    expect(s.live.sections.find(x => x.title === "Weapons")!.fields!.find(f => f.name === "Ammunition")!.options).toEqual(["Arrows (20)"]);
  });
  it("a wand pays with charges, a potion with its quantity (an empty one counts as 1), a rope with nothing", () => {
    const potion = system.actions!.library!.find(x => x.action?.fields?.Type === "Potion")!.label;
    const s = made([["Equipment", "Wand of Magic Missiles"], ["Equipment", potion], ["Equipment", "Backpack"]]);
    expect(s.spends("Wand of Magic Missiles")).toMatchObject([{ n: 1, had: 7, key: expect.stringMatching(/\|c:Charges$/) }]);
    expect(s.spends(potion)).toMatchObject([{ n: 1, had: 1, key: expect.stringMatching(/\|c:Quantity$/) }]);
    expect(s.spends("Backpack")).toEqual([]);
  });
  it("what is left over: a row of its own, or the one the sheet has", () => {
    const potion = system.actions!.library!.find(x => x.action?.fields?.Type === "Potion")!.label;
    const flask = { ...rules, kinds: rules.kinds.map(k => (k.name === "Item" ? { ...k, spends: [{ ...k.spends![0]!, leaves: "Flask (empty)" }] } : k)) };
    const [x] = made([["Equipment", potion]], {}, flask).spends(potion);
    expect(x!.leaves).toMatchObject({ name: "Flask (empty)", had: 0, key: expect.stringMatching(/\|c:Quantity$/), row: expect.any(Object) });
  });
  it("the system's cleaning keeps the rule and the mode, and drops nonsense", () => {
    const clean = cleanActionRules({ spending: "block", lists: [], library: [], kinds: [{ name: "Shot", fields: [{ name: "Ammo", type: "row", of: { kind: "Item" } }], costs: [], steps: [],
      spends: [{ column: "Charges", formula: "1", row: "Ammo" }, { column: "", formula: "1" }] }] } as never)!;
    expect(clean.spending).toBe("block");
    expect(clean.kinds[0]!.spends).toEqual([{ column: "Charges", formula: "1", row: "Ammo" }]);
    expect(clean.kinds[0]!.fields[0]).toMatchObject({ type: "row", of: { kind: "Item" } });
  });
});
