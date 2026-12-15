import { describe, expect, it } from "vitest";
import { cleanActionRules } from "@criticaltable/shared";
import { actionOf, castFacts, castable, cleanAction, entryOfAction, rolledSteps, stepAim } from "../src/shared/sheet/action";
import { actionLines } from "../src/sessionSrc/panels/master/ActionsSection";
import { cleanSheet } from "../src/shared/sheet/json";

describe("actions", () => {
  it("reads a use as an action of one step", () => {
    expect(actionOf({ use: "/r heal 2d8+3 Cura" })).toEqual({ steps: [{ do: "heal", dice: "2d8+3", label: "Cura" }] });
    expect(actionOf({ use: "/r save Vontade" })).toEqual({ steps: [{ do: "save", label: "Vontade" }] });
    expect(stepAim(actionOf({ use: "/r atk 1d8+2" })!.steps[0]!)).toEqual({ way: "hurt", dice: "1d8+2", label: "" });
  });

  it("an action wins over a use", () => {
    expect(actionOf({ use: "/r heal 1d4", action: { steps: [{ do: "save", label: "Reflexos" }] } })!.steps[0]!.do).toBe("save");
  });

  it("cleans what doesn't fit", () => {
    const a = cleanAction({ kind: "spell", circle: 2, range: "medium", resist: { save: "Reflexos", onSuccess: "half", x: 1 },
      steps: [{ do: "save" }, { do: "atk", dice: "6d6", label: "fogo" }, { do: "fly" }, { do: "say" }, { do: "heal", dice: "bad!" }] });
    expect(a).toEqual({ kind: "spell", fields: { Circle: 2, Range: "medium" }, resist: { save: "Reflexos", onSuccess: "half" },
      steps: [{ do: "save" }, { do: "atk", dice: "6d6", label: "fogo" }, { do: "heal" }] });
    expect(rolledSteps(a!).length).toBe(3);
    expect(cleanAction({ steps: [] })).toBeUndefined();
  });

  it("a sheet keeps an entry's action and works out its formulas", () => {
    const sheet = cleanSheet({ name: "Mago", sections: [{ title: "", entries: [
      { label: "Sabedoria", value: 3 },
      { label: "Curar", action: { kind: "spell", steps: [{ do: "heal", dice: "2d8+%Sabedoria" }] } },
      { label: "Errada", action: { steps: [{ do: "heal", dice: "1d4+%Nada" }] } },
    ] }] });
    const [, cure, wrong] = sheet.sections[0]!.entries;
    expect(cure!.action!.steps[0]).toMatchObject({ formula: "2d8+%Sabedoria", dice: "2d8+3" });
    expect(wrong!.action!.steps[0]!.wrong).toMatchObject({ why: "name", ref: "Nada" });
    expect(wrong!.action!.steps[0]!.dice).toBeUndefined();
  });

  it("works out costs from the kind's fields and the sheet, and makes a sheet entry", () => {
    const rules = cleanActionRules({
      lists: [{ name: "Alcance", options: [{ name: "Médio", value: 30 }] }],
      kinds: [{ name: "Magia", fields: [
        { name: "Círculo", type: "number", default: "1" }, { name: "Alcance", type: "choice", list: "Alcance", role: "range" },
        { name: "CD", type: "formula", default: "10+%Sab", role: "dc" },
      ], costs: [{ resource: "PM", formula: "pick(%Círculo, 1, 3, 6)", most: "%Nível" }] }],
    });
    const a = { kind: "Magia", fields: { "Círculo": 2, "Alcance": "Médio" }, resist: { save: "Reflexos", onSuccess: "half" as const },
                steps: [{ do: "atk" as const, dice: "%Círculo d6", label: "fogo" }] };
    const e = entryOfAction(" Bola de Fogo ", a, rules);
    expect(e).toMatchObject({ label: "Bola de Fogo", action: { kind: "Magia", fields: { "Círculo": 2 }, resist: { dc: "%{CD}" },
                                                                 cost: [{ resource: "PM", formula: "pick(%Círculo, 1, 3, 6)" }] } });
    const sheet = cleanSheet({ format: "criticaltable-sheet", name: "Mago", sections: [{ title: "Atributos", entries: [{ label: "Sab", value: 4 }, { label: "Nível", value: 5 }] },
                                                                                   { title: "Magias", entries: [e] }] });
    const got = sheet.sections[1]!.entries[0]!;
    expect(got.cost).toEqual([{ resource: "PM", value: 3 }]);
    expect(got.action!.cost![0]).toMatchObject({ value: 3, max: 5 });
    const lines = actionLines("Bola de Fogo", a, rules, "m").join("\n");
    expect(lines).toContain("Alcance: Médio (30 m)");
    expect(lines).toContain("3 PM");
    expect(lines).toContain("10+%Sab");
    // the cast panel: the DC and formula fields worked out on the sheet; neither is kept when saved
    expect(got.action!.resist).toMatchObject({ dc: "%{CD}", n: 14 });
    expect(castable(got.action!)).toBe(true);
    const facts = castFacts(got.action!);
    expect(facts.fields).toContainEqual({ name: "CD", value: "14" });
    expect(facts.costs).toEqual([{ resource: "PM", value: 3, max: 5, over: false }]);
    expect(facts.resist).toEqual({ save: "Reflexos", dc: "14", onSuccess: "half" });
    expect(cleanAction(JSON.parse(JSON.stringify(got.action)))).not.toHaveProperty("worked");
    expect(cleanAction(JSON.parse(JSON.stringify(got.action)))!.resist).not.toHaveProperty("n");
  });

  it("marks a cost over its limit, and leaves one roll alone", () => {
    expect(castFacts({ cost: [{ resource: "PM", formula: "6", value: 6, max: 5 }], steps: [] }).costs[0]!.over).toBe(true);
    expect(castable({ steps: [{ do: "heal", dice: "2d8" }] })).toBe(false);
    expect(castable({ steps: [{ do: "say", label: "Chamas!" }, { do: "atk", dice: "6d6" }] })).toBe(true);
  });

  it("reads an action's older header keys as fields", () => {
    expect(cleanAction({ kind: "Magia", circle: 2, range: "Curto", tags: ["Fogo", "Evocação"], steps: [] })?.fields)
      .toEqual({ Circle: 2, Range: "Curto", Tags: "Fogo, Evocação" });
  });
});

describe("passives", () => {
  const sheet = (on: boolean) => cleanSheet({ name: "Bardo", sections: [{ title: "", entries: [
    { label: "Nível", value: 6 },
    { label: "Arte mágica", check: true, on, passive: { kind: "Magia", dc: "+2" } },
    { label: "Médico", passive: { kind: "Magia", step: "heal", dice: "2+%Círculo", say: "cura extra" } },
    { label: "Econômico", passive: { field: "Escola", is: "Encantamento", cost: "-1" } },
    { label: "Curar", action: { kind: "Magia", fields: { Círculo: 2, Escola: "Evocação" }, resist: { save: "Vontade", dc: "10+%Nível" },
      cost: [{ resource: "PM", formula: "3" }], steps: [{ do: "heal", dice: "2d8" }] } },
    { label: "Enfeitiçar", action: { kind: "Magia", fields: { Escola: "Encantamento" }, cost: [{ resource: "PM", formula: "3" }], steps: [{ do: "save", label: "Vontade" }] } },
  ] }] });
  const entry = (s: ReturnType<typeof cleanSheet>, label: string) => s.sections[0]!.entries.find(e => e.label === label)!;

  it("change the actions they fit, while their box is ticked", () => {
    const s = sheet(true), cure = entry(s, "Curar").action!;
    expect(cure.resist!.n).toBe(18);                                                    // 10+6, +2
    expect(stepAim(cure.steps[0]!)!.dice).toBe("2d8+4");                                 // 2+%Círculo
    expect(cure.passives).toEqual([{ label: "Arte mágica" }, { label: "Médico", say: "cura extra" }]);
    expect(castFacts(cure).passives).toEqual(["Arte mágica", "Médico"]);
    expect(entry(s, "Curar").cost).toEqual([{ resource: "PM", value: 3 }]);
    expect(entry(s, "Enfeitiçar").cost).toEqual([{ resource: "PM", value: 2 }]);         // only enchantments
    expect(entry(sheet(false), "Curar").action!.resist!.n).toBe(16);                     // unticked: off
  });

  it("worked out again, they don't add twice; one that changes nothing is nothing", () => {
    const again = cleanSheet(sheet(true));
    expect(entry(again, "Curar").action!.resist!.n).toBe(18);
    expect(stepAim(entry(again, "Curar").action!.steps[0]!)!.dice).toBe("2d8+4");
    expect(cleanSheet({ name: "x", sections: [{ title: "", entries: [{ label: "a", passive: { kind: "Magia" } }] }] }).sections[0]!.entries[0]!.passive).toBeUndefined();
  });
});
