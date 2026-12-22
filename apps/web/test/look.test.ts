// look.test.ts — a sheet's looks: what's kept of them, what a section takes from the sheet, colours that can be read, and that the
// workshop and a player's edits lose none of it.
import { describe, expect, it } from "vitest";
import { cleanSectionLook, cleanSheetLook, colour, contrast, hasLook, lookOf } from "../src/shared/sheet/look";
import { cleanSheet } from "../src/shared/sheet/json";
import { withEdits } from "../src/shared/sheet/jsonEdits";
import { fromSheet, movedBefore, shownSections, toRaw, withLookOf } from "../src/workshopSrc/draft";
import { sectionDrawn, sheetDrawn } from "../src/ui/sheets/Looked";

const LOOK = { page: "#f4e8d0", gap: "small", border: false };
const FILE = {
  format: "criticaltable-sheet", name: "Nor", look: LOOK,
  sections: [
    { title: "Attributes", look: { width: 4, rows: 2, background: "#1b2230" }, entries: [{ label: "Strength", value: 16 }] },
    { title: "Skills", entries: [{ label: "Athletics", value: 3 }] },
  ],
};

describe("what's kept", () => {
  it("only choices it knows, in range", () => {
    expect(cleanSectionLook({ width: 40, rows: 0, background: "red", text: "#FFF", size: "huge", margin: "none", border: "#123456", position: "fixed" }))
      .toEqual({ width: 12, rows: 1, text: "#ffffff", margin: "none", border: "#123456" });
    expect(cleanSheetLook({ page: "url(x)", gap: "large", rows: 3 })).toEqual({ gap: "large" });
    for (const bad of [null, [], "x", {}, { width: "6" }]) expect(cleanSectionLook(bad)).toBeUndefined();
  });
  it("a colour is #rgb or #rrggbb", () => {
    expect(colour(" #aBc ")).toBe("#aabbcc");
    for (const bad of ["#abcd", "rgb(0,0,0)", "#12345g", "#fff;color:red", 5]) expect(colour(bad)).toBeUndefined();
  });
});

describe("what a section looks like", () => {
  it("its own, else the sheet's, else the usual", () => {
    const l = lookOf({ background: "#101010", size: "large", border: false }, { size: "small", width: 6, border: true });
    expect(l).toMatchObject({ width: 6, rows: 1, background: "#101010", size: "small", margin: "normal", border: "#444444" });
    expect(lookOf({ border: false }).border).toBeUndefined();
  });
  it("text and titles not chosen can always be read; a poor choice is told", () => {
    for (const background of ["#ffffff", "#f4e8d0", "#000000", "#808080", "#1b2230", "#e0b84c", "#cc2222"]) {
      const l = lookOf(undefined, { background });
      expect(contrast(l.text, background), background).toBeGreaterThanOrEqual(4);
      expect(contrast(l.title, background), background).toBeGreaterThanOrEqual(3);
    }
    expect(lookOf(undefined, { background: "#ffffff", text: "#dddddd" }).faint).toBe(true);
    expect(lookOf(undefined, {}).faint).toBe(false);
  });
});

describe("through the app", () => {
  it("a sheet without looks is drawn as before", () => {
    const plain = cleanSheet({ ...FILE, look: undefined, sections: [FILE.sections[1]] });
    expect(hasLook(plain)).toBe(false);
    expect(sheetDrawn(plain)).toEqual({ className: "json-sheet" });
    expect(sectionDrawn(plain)).toEqual({ className: "json-section" });
  });
  it("reading, a player's edits and the workshop keep them", () => {
    const sheet = cleanSheet(FILE);
    expect(sheet.look).toEqual(LOOK);
    const edited = withEdits(sheet, { "Attributes/Strength|value": "18" });
    expect(edited.look).toEqual(LOOK);
    expect(edited.sections[0]!.look).toEqual(FILE.sections[0]!.look);
    const again = cleanSheet(toRaw(fromSheet(sheet)));
    expect(again.look).toEqual(LOOK);
    expect(again.sections.map(s => s.look)).toEqual([FILE.sections[0]!.look, undefined]);
  });
  it("moving a section keeps players' edits on it", () => {
    const d = fromSheet(cleanSheet(FILE)), moved = cleanSheet(toRaw({ ...d, sections: movedBefore(d.sections, 0, 2) }));
    expect(moved.sections.map(s => s.title)).toEqual(["Skills", "Attributes"]);
    expect(String(withEdits(moved, { "Attributes/Strength|value": "18" }).sections[1]!.entries[0]!.value)).toBe("18");
  });
  it("copied from another sheet, by the sections' titles", () => {
    const d = fromSheet(cleanSheet({ ...FILE, look: { gap: "none" }, sections: [{ title: "skills", look: { width: 3 }, entries: [] }, { title: "ATTRIBUTES", entries: [] }] }));
    const out = withLookOf(d, cleanSheet(FILE));
    expect(out.look).toEqual(LOOK);
    expect(out.sections.map(s => s.look)).toEqual([undefined, FILE.sections[0]!.look]);
  });
});

it("movedBefore, and the sections a sheet shows", () => {
  expect(movedBefore(["a", "b", "c"], 0, 3)).toEqual(["b", "c", "a"]);
  expect(movedBefore(["a", "b", "c"], 2, 0)).toEqual(["c", "a", "b"]);
  expect(movedBefore(["a", "b", "c"], 0, 2)).toEqual(["b", "a", "c"]);
  expect(movedBefore(["a", "b", "c"], 1, 1)).toEqual(["a", "b", "c"]);
  const d = fromSheet(cleanSheet(FILE));
  expect(shownSections({ ...d, sections: [{ ...d.sections[0]!, title: "", entries: [] }, ...d.sections] })).toEqual([1, 2]);
});
