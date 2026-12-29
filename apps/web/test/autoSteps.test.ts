// The guide of a sheet nobody wrote steps for, and a sheet's own steps (shared/sheet/creation.ts).
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import type { LibraryAction } from "@criticaltable/shared";
import { autoSteps, stepsOf } from "../src/shared/sheet/creation";
import { emptySheet } from "../src/shared/sheet/emptySheet";
import { cleanSheet, SHEET_FORMAT } from "../src/shared/sheet/json";
import { withEdits } from "../src/shared/sheet/jsonEdits";
import { fromSheet, toRaw } from "../src/workshopSrc/draft";

const own = [{ title: "Who", fill: ["Hero"] }];
const homebrew = (extra = {}) => cleanSheet({ format: SHEET_FORMAT, name: "Homebrew", ...extra, sections: [
  { title: "Hero", entries: [{ label: "Name" }, { label: "Might", value: 0 }] },
  { title: "Worked out", entries: [{ label: "Guard", value: "=10+%Might" }, { label: "Swing", kind: "attack", roll: "+%Might", damage: "1d6" }] },
  { title: "Skills", entries: [{ label: "Stealth", roll: "+0" }] },
  { title: "Gear", addable: true, entries: [] },
  { title: "Powers", addable: true, kind: "Power", tab: "Magic", entries: [] },
  { title: "Rites", addable: true, kind: "Power", tab: "Magic", entries: [] },
] });

describe("the steps of a sheet", () => {
  it("come from the sheet alone, with no system", () => {
    expect(autoSteps(withEdits(homebrew(), {}), [])).toEqual([
      { title: "Hero", fill: ["Hero"] }, { title: "Skills", fill: ["Skills"] }, { title: "Gear", to: ["Gear"] }, { title: "Magic", to: ["Powers", "Rites"] }]);
  });
  it("don't share a name", () => {
    const sheet = cleanSheet({ format: SHEET_FORMAT, name: "Twice", sections: [
      { title: "Magic", tab: "Magic", entries: [{ label: "Focus", value: 0 }] },
      { title: "Powers", tab: "Magic", addable: true, entries: [] }, { title: "Rites", tab: "Magic", addable: true, entries: [] }] });
    expect(autoSteps(withEdits(sheet, {}), []).map(s => s.title)).toEqual(["Magic", "Powers, Rites"]);
  });
  it("stay the same as the sheet is written", () => {
    const written = withEdits(homebrew(), { "Gear/+1|new": "", "Gear/+1|label": "Rope", "Gear/+1|value": "1" });
    expect(written.sections[3]!.entries).toHaveLength(1);
    expect(autoSteps(written, [])).toEqual(autoSteps(withEdits(homebrew(), {}), []));
  });
  it("are the sheet's own, then the system's, then automatic", () => {
    const rules = { library: [] as LibraryAction[], creation: [{ title: "System", fill: ["Hero"] }] };
    const mine = withEdits(homebrew({ creation: own }), {}), none = withEdits(homebrew(), {});
    expect(stepsOf(mine, rules)).toEqual({ steps: own, from: "sheet" });
    expect(stepsOf(none, rules).from).toBe("system");
    expect(stepsOf(none, rules, false).steps).toEqual([]);              // a finished sheet of a system that has steps
    expect(stepsOf(none, undefined).from).toBe("auto");
  });
  it("go with the sheet through the workshop and into an empty copy", () => {
    const sheet = homebrew({ creation: own });
    expect(cleanSheet(toRaw(fromSheet(sheet))).creation).toEqual(own);
    expect(emptySheet(sheet, "Empty", new Set([0])).creation).toEqual(own);
  });
  it("are twenty at most, whatever the size of the sheet", () => {
    const sections = Array.from({ length: 45 }, (_, i) => ({ title: `S${i}`, entries: [{ label: `E${i}`, value: 0 }] }));
    const steps = autoSteps(withEdits(cleanSheet({ format: SHEET_FORMAT, name: "Big", sections }), {}), []);
    expect(steps).toHaveLength(20);
    expect(steps.flatMap(s => s.fill)).toHaveLength(45);
  });
  it("fit a system's sheet", () => {
    const file = JSON.parse(readFileSync(new URL("../../../docs/examples/dnd5e-system.json", import.meta.url), "utf8"));
    const steps = autoSteps(withEdits(cleanSheet(file.models[0].sheet), {}), file.actions.library);
    if (process.env.SHOW) console.log(steps.map(s => `${s.title}: ${[...(s.to ?? []), ...(s.fill ?? [])]}`).join("\n"));
    expect(steps.map(s => s.title)).toEqual(expect.arrayContaining(["Ability scores", "Skills", "Spells", "Features"]));
  });
});
