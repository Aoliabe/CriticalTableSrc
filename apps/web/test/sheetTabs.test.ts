// A sheet's tabs, where its entries come from, and the box that finds one.
import { describe, expect, it } from "vitest";
import { parseSheetJson } from "../src/shared/sheet/json";
import { withEdits } from "../src/shared/sheet/jsonEdits";
import { foundIn, tabsOf } from "../src/ui/sheets/SheetTabs";
import { fromSheet, toRaw } from "../src/workshopSrc/draft";

const sheet = parseSheetJson(JSON.stringify({ format: "criticaltable-sheet", name: "X", notes: "Owes the baker.", sections: [
  { title: "Basics", entries: [{ label: "HP", value: 10 }] },
  { title: "Swords", tab: "Combat", entries: [{ label: "Longsword", source: "PHB p. 149", text: "A blade." }, { label: "Dagger" }] },
  { title: "Magic", tab: " Spells ", entries: [{ label: "Fire Bolt", source: "x".repeat(100) }] },
  { title: "Bows", tab: "combat", fields: [{ name: "Ammo", type: "text" }], entries: [{ label: "Longbow", cells: { Ammo: "Silver arrows" } }] }] }));

describe("sheet tabs", () => {
  it("are read with the sheet, survive edits and the workshop", () => {
    expect(sheet.sections.map(s => s.tab)).toEqual([undefined, "Combat", "Spells", "combat"]);
    expect(sheet.sections[2]!.entries[0]!.source).toHaveLength(80);
    expect(withEdits(sheet, {}).sections.map(s => s.tab)).toEqual([undefined, "Combat", "Spells", "combat"]);
    const back = parseSheetJson(JSON.stringify(toRaw(fromSheet(sheet))));
    expect(back.sections.map(s => [s.tab, s.entries.map(e => e.source)])).toEqual(sheet.sections.map(s => [s.tab, s.entries.map(e => e.source)]));
  });
  it("come in the order they're named, one for each name, the notes last", () => {
    expect(tabsOf(sheet)).toEqual(["Combat", "Spells"]);
    expect(tabsOf(sheet, "Notes")).toEqual(["Combat", "Spells", "Notes"]);
    expect(tabsOf({ ...sheet, sections: [...sheet.sections, { title: "Story", tab: "NOTES", entries: [] }] }, "Notes")).toEqual(["Combat", "Spells", "NOTES"]);
    expect(tabsOf({ ...sheet, sections: sheet.sections.slice(0, 1) }, "Notes")).toEqual([]);
  });
  it("an entry is found by its name, source, words or cells; a section by its title", () => {
    const found = (typed: string) => sheet.sections.flatMap(s => foundIn(s, typed).map(e => e.label));
    expect(found("long")).toEqual(["Longsword", "Longbow"]);
    expect(found("phb")).toEqual(["Longsword"]);
    expect(found("blade")).toEqual(["Longsword"]);
    expect(found("silver")).toEqual(["Longbow"]);
    expect(found("swords")).toEqual(["Longsword", "Dagger"]);
    expect(found("nothing like it")).toEqual([]);
  });
  it("a source can be typed at the table", () => {
    const e = withEdits(sheet, {}).sections[1]!.entries[1]!;
    expect(withEdits(sheet, { [`${e.id}|source`]: "Found in a tomb" }).sections[1]!.entries[1]!.source).toBe("Found in a tomb");
  });
});
