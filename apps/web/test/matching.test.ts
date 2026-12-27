import { describe, expect, it } from "vitest";
import { cleanActionRules, type LibraryAction } from "@criticaltable/shared";
import { cleanSheet } from "../src/shared/sheet/json";
import { withEdits } from "../src/shared/sheet/jsonEdits";
import { guesses, matchChange, matchDiff, undoOf, unmatchChange, unmatched } from "../src/shared/sheet/matching";

const library: LibraryAction[] = [
  { label: "Fireball", text: "A bright streak.", action: { kind: "Spell", fields: { Range: "150 ft" } } },
  { label: "Fire Bolt", action: { kind: "Spell", fields: { Range: "120 ft" } } },
  { label: "Shield", action: { kind: "Spell", fields: { Range: "Self" } } },
  { label: "Shield Master", action: { kind: "Feat", fields: {} } },
  { label: "Bear Strength", text: "Strong.", action: { kind: "Feat", fields: {} }, passive: { changes: [{ to: "Strength", add: "+2" }] } },
];
const rules = cleanActionRules({ library, kinds: [{ name: "Spell", fields: [{ name: "Range", type: "text" }] }, { name: "Feat", fields: [{ name: "Class", type: "text" }] }] })!;
const file = cleanSheet({ name: "Ana", sections: [
  { title: "Attributes", entries: [{ label: "Strength", value: "18" }] },
  { title: "Spells", kind: "Spell", entries: [{ label: "Fire ball", text: "typed", cells: { Range: "far" } }, { label: "Zzyx" }, { label: "Shield" }] },
  { title: "Feats", kind: "Feat", entries: [{ label: "Bear's strength" }] },
] }, rules as any);
const at = (values: Record<string, any>, label: string) => withEdits(file, values, rules as any).sections.flatMap(s => s.entries).find(e => e.label === label)!;
const kept = (c: Record<string, any>) => Object.fromEntries(Object.entries(c).filter(([, v]) => v !== null));

describe("entries matched to the system's saved actions", () => {
  it("guesses by name, of the section's kind only, and says nothing when none is close", () => {
    expect(guesses(library, "Fire ball", "Spell")[0]).toEqual({ label: "Fireball", sure: true });
    expect(guesses(library, "Shield", "Spell").map(g => g.label)).not.toContain("Shield Master");
    expect(guesses(library, "Zzyx", "Spell").some(g => g.sure)).toBe(false);
    expect(unmatched(withEdits(file, {}, rules as any), library).map(u => [u.entry.label, u.guess])).toEqual([
      ["Fire ball", "Fireball"], ["Zzyx", undefined], ["Shield", "Shield"], ["Bear's strength", "Bear Strength"]]);
  });
  it("takes the system's fields and text, and says so before", () => {
    const e = at({}, "Fire ball"), change = matchChange(library, e, "Spell", "Fireball"), now = at(kept(change), "Fire ball");
    expect(now.text).toBe("A bright streak.");
    expect(matchDiff(e, now)).toEqual({ cells: [{ name: "Range", was: "far", now: "150 ft" }], text: true, gives: "" });
    expect(unmatched(withEdits(file, kept(change), rules as any), library).map(u => u.entry.label)).not.toContain("Fire ball");
  });
  it("brings a bonus turned off, and goes back as it was", () => {
    const e = at({}, "Bear's strength"), change = matchChange(library, e, "Feat", "Bear Strength"), now = at(kept(change), "Bear's strength");
    expect([now.check, now.on]).toEqual([true, false]);
    expect(matchDiff(e, now).gives).toBe("Strength +2");
    expect(undoOf({}, change)).toEqual({ [`${e.id}|from`]: null, [`${e.id}|on`]: null });
    expect(at(kept({ ...change, ...unmatchChange(now) }), "Bear's strength").passive).toBeUndefined();
  });
});
