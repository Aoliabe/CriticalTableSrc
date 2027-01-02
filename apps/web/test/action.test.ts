import { describe, expect, it } from "vitest";
import { cleanActionRules } from "@criticaltable/shared";
import { actionDc, actionNumbers, actionOf, castFacts, castable, cleanAction, entryOfAction, optionText, rolledSteps, stepAim, withOptions } from "../src/shared/sheet/action";
import { actionLines } from "../src/sessionSrc/panels/master/ActionsSection";
import { cleanSheet, reworkAction } from "../src/shared/sheet/json";

describe("actions", () => {
  it("reads a use as an action of one step", () => {
    expect(actionOf({ use: "/r heal 2d8+3 Cura" })).toEqual({ steps: [{ do: "heal", dice: "2d8+3", label: "Cura" }] });
    expect(actionOf({ use: "/r save Vontade" })).toEqual({ steps: [{ do: "save", label: "Vontade" }] });
    expect(stepAim(actionOf({ use: "/r atk 1d8+2" })!.steps[0]!)).toEqual({ way: "hurt", dice: "1d8+2", label: "" });
  });

  it("an action wins over a use", () => {
    expect(actionOf({ use: "/r heal 1d4", action: { steps: [{ do: "save", label: "Reflexos" }] } })!.steps[0]!.do).toBe("save");
  });

  it("a reaction to being hit: what it does, how much (a formula worked out on the sheet); halving takes no amount", () => {
    expect(cleanAction({ whenHit: { does: "half", by: "5" }, steps: [] })).toEqual({ whenHit: { does: "half" }, steps: [] });
    expect(cleanAction({ whenHit: { does: "dodge" }, steps: [] })).toBeUndefined();
    const e = { label: "Durão", action: { whenHit: { does: "cut" as const, by: "2+%Con" }, cost: [{ resource: "PM", formula: "2" }], steps: [] } };
    const sheet = cleanSheet({ format: "criticaltable-sheet", name: "Guerreiro", sections: [{ title: "Atributos", entries: [{ label: "Con", value: 3 }] }, { title: "Poderes", entries: [e] }] });
    expect(sheet.sections[1]!.entries[0]!.action!.whenHit).toEqual({ does: "cut", by: "2+%Con", n: 5 });
    expect(actionLines("Durão", cleanAction(e.action)!, cleanActionRules({}), "m").join(" ")).toContain("2+%Con");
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

  it("options: kept as written, worked out on the sheet, and added when cast", () => {
    const raw = { cost: [{ resource: "PM", formula: "1" }], resist: { save: "Reflexos", dc: "10+%Sab" }, steps: [{ do: "atk", dice: "2d6" }, { do: "heal", dice: "1d4" }],
      options: [{ name: "Aumentar dano", cost: "1", dice: "1d6", step: "atk", max: 30 }, { name: "Ampliar", fields: { Alcance: "Longo" } },
                { name: "Penetrar", dc: "%Sab/2", n: { cost: 9, dc: 9, dice: "" } }, { name: "Nada" }, { name: "Ampliar", cost: "2" }] };
    const a = cleanAction(raw)!;
    expect(a.options).toEqual([{ name: "Aumentar dano", cost: "1", dice: "1d6", step: "atk", max: 9 }, { name: "Ampliar", fields: { Alcance: "Longo" } },
                               { name: "Penetrar", dc: "%Sab/2" }]);
    expect(castable(cleanAction({ steps: [{ do: "atk", dice: "1d6" }], options: [{ name: "x", cost: "1" }] })!)).toBe(true);
    const sheet = cleanSheet({ name: "Mago", sections: [{ title: "", entries: [{ label: "Sab", value: 4 }, { label: "Raio", action: raw }] }] });
    const got = sheet.sections[0]!.entries[1]!.action!;
    expect(got.options!.map(o => o.n)).toEqual([{ cost: 1, dc: 0, dice: "1d6" }, { cost: 0, dc: 0, dice: "" }, { cost: 0, dc: 2, dice: "" }]);
    const cast = withOptions(got, [2, 1, 1]);
    expect(cast.chosen).toEqual(["Aumentar dano x2", "Ampliar", "Penetrar"]);
    expect(cast.extra).toEqual({ "": 2 });
    expect(cast.action.cost![0]!.value).toBe(3);
    expect(cast.action.resist!.n).toBe(16);
    expect(cast.action.steps.map(s => s.boost)).toEqual(["+1d6+1d6", undefined]);
    expect(cast.action.fields).toEqual({ Alcance: "Longo" });
    expect(got.cost![0]!.value).toBe(1);                       // the sheet's own is left as is
    expect(withOptions(got, [99]).chosen).toEqual(["Aumentar dano x9"]);
  });

  it("option rows: a cost row adds to its own line, a dice row is written after the field", () => {
    const raw = { fields: { Dano: "6d6" }, cost: [{ resource: "PM", formula: "3" }, { resource: "PV", formula: "1" }], steps: [{ do: "atk", dice: "%{Dano}" }],
      options: [{ name: "Mais", costs: { PV: "2" }, fields: { Dano: "+1d6" }, max: 3 }] };
    const sheet = cleanSheet({ name: "x", sections: [{ title: "", entries: [{ label: "Bola", action: raw }] }] });
    const got = sheet.sections[0]!.entries[0]!.action!;
    expect(got.options![0]!.n).toEqual({ cost: 2, dc: 0, dice: "", costs: { PV: 2 } });
    const cast = withOptions(got, [2]);
    expect(cast.extra).toEqual({ PV: 4 });
    expect(cast.action.cost!.map(c => c.value)).toEqual([3, 5]);
    expect(cast.action.fields!.Dano).toBe("6d6+1d6+1d6");
    expect(optionText(got.options![0]!, "PM")).toBe("+2 PV · Dano: +1d6");
  });
});

describe("so much for each damage die", () => {
  const made = (action: object, passive: object) => cleanSheet({ name: "x", sections: [{ title: "", entries: [
    { label: "Mod", value: 2 }, { label: "Pólvora", passive }, { label: "Bomba", action }] }] }).sections[0]!.entries[2]!.action!;
  const bomb = { kind: "Item", fields: { Dano: "6d6" }, steps: [{ do: "atk", dice: "%Dano" }, { do: "heal", dice: "1d8+1d6+3" }, { do: "atk", dice: "5" }] };

  it("a power adds it to the step's own dice: a number or a formula, beside its flat dice", () => {
    expect(made(bomb, { kind: "Item", perDie: "1" }).steps.map(s => s.boost)).toEqual(["+6", "+2", undefined]);
    expect(made(bomb, { kind: "Item", step: "atk", perDie: "%Mod", dice: "1d4" }).steps.map(s => s.boost)).toEqual(["+1d4+12", undefined, "+1d4"]);
    expect(made(bomb, { kind: "Magia", perDie: "1" }).passives).toBeUndefined();
  });

  it("an option counts the dice its own fields leave, once per time taken", () => {
    const sheet = cleanSheet({ name: "x", sections: [{ title: "", entries: [{ label: "Falchion", action: { fields: { Dice: 2 }, steps: [{ do: "atk", dice: "1d10*%Dice+4" }],
      options: [{ name: "2nd", perDie: "1" }, { name: "3rd", perDie: "2", max: 2 }, { name: "Rune", fields: { Dice: "+1" } }] } }] }] });
    const e = sheet.sections[0]!.entries[0]!, a = e.action!, rework = (x: typeof a) => reworkAction(sheet, [], e, x);
    expect(a.options![0]!.n).toEqual({ cost: 0, dc: 0, dice: "", perDie: 1 });
    expect(stepAim(withOptions(a, [1]).action.steps[0]!)!.dice).toBe("2d10+4+2");
    expect(stepAim(withOptions(a, [0, 2]).action.steps[0]!)!.dice).toBe("2d10+4+8");
    expect(stepAim(withOptions(a, [1, 0, 1], { rework }).action.steps[0]!)!.dice).toBe("3d10+4+3");
    expect(optionText(a.options![1]!, "PM", "CD", "Se resistir", "por dado")).toBe("+2 por dado");
  });
});

describe("options adding and taken by formula", () => {
  it("a signed field adds per time; max may be a formula", () => {
    const raw = { fields: { Bônus: 1, Alcance: "Curto" }, steps: [{ do: "effect", effect: "Bênção" }],
      options: [{ name: "Mais", cost: "1", fields: { Bônus: "+1" }, max: "floor(%Nível/4)" }, { name: "Longe", fields: { Alcance: "Médio" } }] };
    const sheet = cleanSheet({ name: "Clériga", sections: [{ title: "", entries: [{ label: "Nível", value: 9 }, { label: "Abençoar", action: raw }] }] });
    const got = sheet.sections[0]!.entries[1]!.action!;
    expect(got.options![0]!.n!.max).toBe(2);
    const cast = withOptions(got, [5, 1]);
    expect(cast.chosen).toEqual(["Mais x2", "Longe"]);
    expect(cast.action.fields).toEqual({ Bônus: 3, Alcance: "Médio" });
    expect(actionNumbers(cast.action)).toEqual({ Bônus: 3 });
  });
});

describe("a kind's cost on a field the action leaves empty", () => {
  it("is left out of the summary (no Custo PV, no PV)", () => {
    const rules = cleanActionRules({ kinds: [{ name: "Poder", fields: [{ name: "Custo PM", type: "number" }, { name: "Custo PV", type: "number" }],
      costs: [{ resource: "PM", formula: "%{Custo PM}", most: "%Nível" }, { resource: "PV", formula: "%{Custo PV}", most: "%Nível" }] }] });
    const line = actionLines("Inspiração", { kind: "Poder", fields: { "Custo PM": 2 }, steps: [] }, rules, "m").find(l => l.startsWith("Cost"))!;
    expect(line).toContain("2 PM");
    expect(line).not.toContain("PV");
  });
});

describe("options that put effects on", () => {
  const cast = (steps: object[], options: object[], times: number[], more: object = {}) =>
    withOptions(cleanSheet({ name: "x", sections: [{ title: "", entries: [{ label: "A", action: { steps, options, ...more } }] }] }).sections[0]!.entries[0]!.action!, times).action;
  const flash = { name: "Clarão", cost: "2", effects: ["Clarão"] }, rings = { name: "Rings", effects: "Rings, clarão" };
  it("go along with the effect the action puts on, each once", () => {
    const a = cast([{ do: "effect", effect: "Imagem Espelhada" }], [flash, rings], [1, 1]);
    expect(stepAim(a.steps[0]!, a)).toMatchObject({ way: "effect", with: ["Clarão", "Rings"], setup: { effects: [{ name: "Imagem Espelhada" }] } });
    expect(cast([{ do: "effect", effect: "Imagem Espelhada" }], [flash], [0]).steps[0]!.with).toBeUndefined();
    expect(optionText(a.options![0]!, "PM")).toBe("+2 PM · + Clarão");
  });
  it("change what stays on a target that resists; the last one taken wins", () => {
    // Tormenta20's Desespero (+2 PM), and a 5e upcast
    const fear = { name: "+2 PM", cost: "2", fields: { Efeito: "Apavorado" }, resisted: "Abalado" }, worse = { name: "Upcast", resisted: "Prone" };
    const base = { fields: { Efeito: "Abalado" }, resisted: "Tonto" }, step = [{ do: "effect", effect: "%Efeito" }];
    expect(cast(step, [fear, worse], [0, 0], base).resisted).toBe("Tonto");
    const a = cast(step, [fear, worse], [1, 0], base);
    expect(a).toMatchObject({ resisted: "Abalado", fields: { Efeito: "Apavorado" } });
    expect(cast(step, [fear, worse], [1, 1], base).resisted).toBe("Prone");
    expect(optionText(a.options![0]!, "PM", "CD", "Se resistir")).toContain("Se resistir: Abalado");
  });
  it("change the effect a kind's steps put on, on a sheet, even one the action had none of", () => {
    const rules = cleanActionRules({ kinds: [{ name: "Magia", fields: [{ name: "Efeito", type: "text" }, { name: "Dano", type: "formula" }], costs: [],
      steps: [{ do: "atk", dice: "%Dano" }, { do: "effect", label: "%{Efeito}" }] }] });
    const stepsOf = (fields: object, taken: number) => {
      const sheet = cleanSheet({ name: "x", sections: [{ title: "Magias", kind: "Magia", entries: [{ label: "Desespero", action: { steps: [], resisted: "Abalado", fields,
        options: [{ name: "+2 PM", fields: { Efeito: "Apavorado" }, resisted: "Tonto" }] } }] }] }, rules), e = sheet.sections[0]!.entries[0]!;
      const a = withOptions(e.action!, [taken], { rules, rework: x => reworkAction(sheet, [], e, x) }).action;
      return [a.steps.map(s => s.label || s.dice), a.resisted];
    };
    expect(stepsOf({ Efeito: "Abalado" }, 0)).toEqual([["Abalado"], "Abalado"]);
    expect(stepsOf({ Efeito: "Abalado" }, 1)).toEqual([["Apavorado"], "Tonto"]);
    expect(stepsOf({ Dano: "2d6" }, 1)).toEqual([["2d6", "Apavorado"], "Tonto"]);
  });
  it("with no effect of its own, go on whom its attack hits, or in a step of their own", () => {
    const hit = cast([{ do: "say", label: "x" }, { do: "atk", dice: "1d8" }], [flash], [1]);
    expect(stepAim(hit.steps[1]!, hit)).toMatchObject({ way: "hurt", setup: { effects: [{ name: "Clarão" }] } });
    expect(cast([{ do: "say", label: "x" }], [rings], [1]).steps.at(-1)).toEqual({ do: "effect", effect: "Rings", with: ["clarão"] });
  });
  it("keep the action's DC: its resistance's, else its kind's field", () => {
    const rules = cleanActionRules({ kinds: [{ name: "Magia", fields: [{ name: "CD", type: "number", role: "dc" }] }] });
    const a = cleanAction({ kind: "Magia", fields: { CD: "25" }, steps: [{ do: "effect", effect: "x" }] })!;
    expect(actionDc(rules, a)).toBe(25);
    expect(actionDc(rules, { ...a, resist: { save: "Fort", n: 18 } as any })).toBe(18);
    expect(actionDc(rules, { ...a, kind: undefined })).toBeUndefined();
  });
});

describe("options on a reaction when hit", () => {
  it("an option raising the field the reduction names adds to it per time", () => {
    const raw = { fields: { Redução: 10 }, steps: [{ do: "say", label: "Pedra" }], whenHit: { does: "cut", by: "%{Redução}" },
      cost: [{ resource: "PM", formula: "1" }], options: [{ name: "Mais PM", cost: "1", fields: { Redução: "+10" }, max: "%Sabedoria-1" }] };
    const sheet = cleanSheet({ name: "Druida", sections: [{ title: "", entries: [{ label: "Sabedoria", value: 4 }, { label: "Força dos Penhascos", action: raw }] }] });
    const got = sheet.sections[0]!.entries[1]!.action!;
    expect(got.whenHit!.n).toBe(10);
    expect(got.options![0]!.n).toMatchObject({ cost: 1, max: 3, hit: 10 });
  });
});

describe("what the pop-up starts without", () => {
  const aimed = (raw: object) => { const a = cleanAction(raw)!; return stepAim(a.steps[0]!, a); };
  it("no test for damage that only a save is made against", () => {
    const resist = { save: "Reflexos", dc: "15" };
    expect(aimed({ resist, steps: [{ do: "atk", dice: "6d6" }] })).toMatchObject({ setup: { test: false } });
    expect(aimed({ resist, steps: [{ do: "atk", hit: "1d20+5", dice: "2d6" }] })!.setup).toBeUndefined();
    expect(aimed({ steps: [{ do: "atk", dice: "2d6" }] })!.setup).toBeUndefined();
  });
  it("no damage for an opposed test with no dice", () => {
    expect(aimed({ steps: [{ do: "atk", hit: "1d20+5", vs: "Luta" }] })!.setup).toEqual({ hurts: false });
    expect(aimed({ steps: [{ do: "atk", hit: "1d20+5", vs: "Luta", dice: "1d6" }] })!.setup).toBeUndefined();
  });
  it("no damage for a hit that only puts an effect on", () => {
    expect(aimed({ steps: [{ do: "atk", hit: "1d20+5", effect: "Restrained" }] })!.setup).toEqual({ hurts: false, effects: [{ name: "Restrained" }] });
    expect(aimed({ steps: [{ do: "atk", hit: "1d20+5", dice: "1d6", effect: "Restrained" }] })!.setup).toEqual({ effects: [{ name: "Restrained" }] });
  });
});
