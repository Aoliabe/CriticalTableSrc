import { describe, expect, it } from "vitest";
import { cleanActionRules, gameLists, withGame } from "@criticaltable/shared";
import { cleanSheet, jsonRollables } from "../src/shared/sheet/json";
import { attacksWith, stepAim } from "../src/shared/sheet/action";

const rules = withGame(cleanActionRules({
  lists: [{ name: "Alcance", options: [{ name: "Curto", value: 9 }, { name: "Médio", value: 30 }] }],
  kinds: [{ name: "Ataque", fields: [
    { name: "Bônus", type: "formula", default: "%Luta+2" },
    { name: "Dano", type: "text", default: "1d8+%Força" },
    { name: "Margem", type: "number", default: "19", role: "threat" },
    { name: "Multiplicador", type: "number", default: "3", role: "times" },
    { name: "Tipo", type: "choice", list: "@damage", role: "type" },
    { name: "Alcance", type: "choice", list: "Alcance", default: "Curto" },
    { name: "Metros", type: "formula", default: "%Alcance*2" },
  ], costs: [], steps: [{ do: "atk", hit: "%{Bônus}", dice: "%{Dano}" }] }],
}), gameLists({ types: ["Corte", "Perfuração"], elements: ["Fogo"], saveFrom: ["Fortitude"], attackFrom: ["Luta"] }, [{ name: "PV" }, { name: "PM" }]));

const raw = {
  name: "Ayla",
  sections: [
    { title: "Atributos", entries: [{ label: "Luta", value: 5 }, { label: "Força", value: 3 }] },
    { title: "Ataques", kind: "Ataque", entries: [{ label: "Espada", cells: { Tipo: "Corte" } }] },
    { title: "Equipamento", fields: [
      { name: "Quantidade", type: "number", blank: 1 }, { name: "Espaços", type: "number" },
      { name: "Total", type: "number", formula: "=%Quantidade*%Espaços", total: true }],
      entries: [{ label: "Corda", cells: { Espaços: 1 } }, { label: "Flechas", cells: { Quantidade: 20, Espaços: 0.05 } }] },
    { title: "Carga", entries: [{ label: "Peso", value: "=%{Equipamento.Total}" }] },
  ],
};

describe("kind steps, roles and game lists", () => {
  const s = cleanSheet(raw, rules), espada = s.sections[1]!.entries[0]!;

  it("rolls the kind's steps from its fields", () => {
    expect(espada.action?.steps[0]).toMatchObject({ do: "atk", hit: "+7", dice: "1d8+3", type: "Corte" });
  });

  it("gives the extra damage a type of its own", () => {
    const r = withGame(cleanActionRules({ kinds: [{ name: "Bite", fields: [{ name: "Type", type: "choice", list: "@damage", role: "type" }, { name: "Extra", type: "formula" }, { name: "Extra type", type: "choice", list: "@damage" }],
      costs: [], steps: [{ do: "atk", hit: "+3", dice: "1d6", extra: "%Extra", extraType: "%{Extra type}" }] }] }), gameLists({ types: ["Corte"], elements: ["Fogo"], saveFrom: [], attackFrom: [] }, []));
    const [hot, plain] = cleanSheet({ name: "T", sections: [{ title: "Bites", kind: "Bite", entries: [
      { label: "Hot", cells: { Type: "Corte", Extra: "2d6", "Extra type": "Fogo" } }, { label: "Plain", cells: { Type: "Corte", Extra: "2d6" } }] }] }, r).sections[0]!.entries;
    expect(stepAim(hot!.action!.steps[0]!, hot!.action)).toMatchObject({ setup: { type: "Corte" }, extraType: "Fogo" });
    expect(stepAim(plain!.action!.steps[0]!, plain!.action)?.extraType).toBeUndefined();
  });

  it("gives the threat and multiplier to the roll, and its damage type", () => {
    expect(stepAim(espada.action!.steps[0]!, espada.action)).toMatchObject({ threat: 19, times: 3, setup: { type: "Corte" } });
  });

  it("puts what a critical does in the roll, from the kind's fields; an empty field: nothing", () => {
    const own = withGame(cleanActionRules({ kinds: [{ name: "Ataque", fields: [{ name: "Crítico", type: "text" }, { name: "Tipo no crítico", type: "text" }], costs: [],
      steps: [{ do: "atk", hit: "+5", dice: "1d8", effect: "Caído", critEffect: "%{Crítico}", critType: "%{Tipo no crítico}" }] }] }), gameLists({ types: ["Corte"], elements: ["Fogo"], saveFrom: [], attackFrom: [] }, []));
    const e = cleanSheet({ name: "Ayla", sections: [{ title: "Ataques", kind: "Ataque", entries: [{ label: "Espada", cells: { "Crítico": "Sangrando", "Tipo no crítico": "Fogo" } }, { label: "Faca" }] }] }, own).sections[0]!.entries;
    const setup = (i: number) => stepAim(e[i]!.action!.steps[0]!, e[i]!.action)!.setup;
    expect(setup(0)).toMatchObject({ critType: "Fogo", effects: [{ name: "Caído" }, { name: "Sangrando", crit: true }] });
    expect(setup(1)).toMatchObject({ effects: [{ name: "Caído" }] });
    expect(setup(1)!.critType).toBeUndefined();
  });

  it("gives a critical its own damage, in place of the table's or added to it", () => {
    const own = withGame(cleanActionRules({ kinds: [{ name: "Ataque", fields: [{ name: "Mortal", type: "formula" }], costs: [], steps: [{ do: "atk", hit: "+5", dice: "1d8", critDamage: "+%{Mortal}" }] }] }), gameLists({ types: [], elements: [], saveFrom: [], attackFrom: [] }, []));
    const e = cleanSheet({ name: "Ayla", sections: [{ title: "Ataques", kind: "Ataque", entries: [{ label: "Rapieira", cells: { Mortal: "1d8" } }, { label: "Faca" }] }] }, own).sections[0]!.entries;
    expect(stepAim(e[0]!.action!.steps[0]!, e[0]!.action)!.setup?.critDamage).toBe("+1d8");
    expect(stepAim(e[1]!.action!.steps[0]!, e[1]!.action)).toMatchObject({ dice: "1d8" });
    expect(stepAim(e[1]!.action!.steps[0]!, e[1]!.action)!.setup?.critDamage).toBeUndefined();
    const sheet = cleanSheet({ name: "Ayla", sections: [{ title: "A", entries: [{ label: "Força", value: 4 }, { label: "Mirar", value: 1 },
      ...["=2*(1d10+%Força)+1d10", "+1d10", "+%Força", "2*(1d6+1)", "bug"].map((critDamage, i) => ({ label: `a${i}`, kind: "attack", roll: "+5", damage: "1d8", critDamage, threat: "=19-%Mirar" }))] }] });
    const hits = jsonRollables(sheet).filter(r => r.kind === "attack");
    expect(hits.map(r => r.setup?.critDamage)).toEqual(["3d10+8", "+1d10", "+4", "2d6+2", undefined]);
    expect(hits.map(r => r.threat)).toEqual([18, 18, 18, 18, 18]);
  });

  it("an attack's tags and what it ignores of reductions, and the resource a step lands on", () => {
    const own = withGame(cleanActionRules({ kinds: [{ name: "Ataque", fields: [{ name: "Traços", type: "text" }, { name: "Fura", type: "formula" }, { name: "Onde", type: "text" }], costs: [],
      steps: [{ do: "atk", hit: "+5", dice: "1d8", tags: "%{Traços}", pierce: "%{Fura}", resource: "%{Onde}" }] }] }), gameLists({ types: [], elements: [], saveFrom: [], attackFrom: [] }, []));
    const e = cleanSheet({ name: "Ayla", sections: [{ title: "Ataques", kind: "Ataque", entries: [{ label: "Bala", cells: { "Traços": "prata, mágico", Fura: "5", Onde: "Sanidade" } }, { label: "Faca" }] }] }, own).sections[0]!.entries;
    expect(stepAim(e[0]!.action!.steps[0]!, e[0]!.action)!.setup).toMatchObject({ tags: ["prata", "mágico"], pierce: 5, resource: "Sanidade" });
    const none = stepAim(e[1]!.action!.steps[0]!, e[1]!.action)!;
    expect(none.dice).toBe("1d8");
    for (const k of ["tags", "pierce", "resource"]) expect(none.setup ?? {}).not.toHaveProperty(k);
    const sheet = cleanSheet({ name: "Ayla", sections: [{ title: "A", entries: [{ label: "Mirar", value: 3 },
      { label: "a", kind: "attack", roll: "+5", damage: "1d8", tags: ["silver", "magic"], pierce: "=2*%Mirar" }, { label: "b", kind: "attack", roll: "+5", damage: "1d8", tags: "silver, magic", pierce: 999 },
      { label: "c", kind: "attack", roll: "+5", damage: "1d8", pierce: "bug" }] }] });
    const hits = jsonRollables(sheet).filter(r => r.kind === "attack");
    expect(hits.map(r => r.setup?.pierce)).toEqual([6, 999, undefined]);
    expect(hits.map(r => r.setup?.tags)).toEqual([["silver", "magic"], ["silver", "magic"], undefined]);
  });

  it("an attack with steps, and a reload that fills the ammo", () => {
    const sheet = cleanSheet({ name: "Illy", sections: [{ title: "Arsenal", entries: [
      { label: "Reload", cost: [{ resource: "Magazines", value: 1 }], action: { steps: [{ do: "heal", dice: "+6", resource: "Ammo" }] } }] }] });
    const a = sheet.sections[0]!.entries[0]!.action!;
    expect(stepAim(a.steps[0]!, a)).toMatchObject({ way: "heal", dice: "+6", setup: { resource: "Ammo" } });
  });

  it("an entry with an attack step is called by name, whatever its kind", () => {
    expect(attacksWith(espada)).toBe(true);
    expect(s.sections[2]!.entries.some(attacksWith)).toBe(false);
    expect(attacksWith({ use: "/r atk 1d6 Bomb" })).toBe(true);
    expect(attacksWith({ use: "/r heal 1d6" })).toBe(false);
  });

  it("a choice field counts as its option's number", () => {
    expect(espada.cells?.Metros).toBe(18);
  });

  it("offers the game's lists to choice fields", () => {
    expect(s.sections[1]!.fields!.find(f => f.name === "Tipo")!.options).toEqual(["Corte", "Perfuração", "Fogo"]);
  });
});

describe("row formulas", () => {
  const s = cleanSheet(raw, rules), [corda, flechas] = s.sections[2]!.entries;

  it("works a column out on each row, an empty number counting as its blank", () => {
    expect(corda!.cells?.Total).toBe(1);
    expect(flechas!.cells?.Total).toBe(1);
  });

  it("adds the column up for the sheet", () => {
    expect(s.sections[3]!.entries[0]!.value).toBe(2);
  });
});

describe("a choice naming a sheet entry", () => {
  const daniel = withGame(cleanActionRules({
    lists: [{ name: "Atributo", options: [{ name: "Força" }, { name: "Destreza" }] }],
    kinds: [{ name: "Ataque", fields: [
      { name: "Bônus Ataque", type: "number", default: "2" },
      { name: "Dano", type: "text", default: "1d8+%Força" },
      { name: "Dano Extra", type: "formula", default: "=%{Atributo no dano}" },
      { name: "Perícia utilizada", type: "choice", list: "@attacks", default: "Luta" },
      { name: "Atributo no dano", type: "choice", list: "Atributo", default: "Força" },
    ], costs: [], steps: [{ do: "atk", hit: "%{Perícia utilizada}+%{Bônus Ataque}", dice: "%{Dano}+%{Dano Extra}" }] }],
  }), gameLists({ types: [], elements: [], saveFrom: [], attackFrom: ["Luta", "Pontaria"] }, []));
  const sheet = { name: "Ayla", sections: [
    { title: "Atributos", entries: [{ label: "Luta", value: 5 }, { label: "Força", value: 3 }] },
    { title: "Ataques", kind: "Ataque", entries: [{ label: "Espada" }] },
  ] };

  it("gives that entry's number, and a dice field isn't an error", () => {
    const espada = cleanSheet(sheet, daniel).sections[1]!.entries[0]!;
    expect(espada.action?.steps[0]).toMatchObject({ hit: "+7", dice: "1d8+6" });
    expect(espada.cells?.["Dano Extra"]).toBe(3);
    expect(espada.action?.fieldWrong).toBeUndefined();
  });
});

describe("effects as a list", () => {
  const game = gameLists({ types: [], elements: [], saveFrom: [], attackFrom: [] }, [], [{ name: "Em Chamas" }, { name: "Abalado" }]);
  const r = withGame(cleanActionRules({
    lists: [],
    kinds: [{ name: "Poder", fields: [{ name: "Efeito", type: "choice", list: "@effects" }],
      costs: [], steps: [{ do: "effect", label: "%{Efeito}" }, { do: "say", label: "Deixa %Efeito" }] }],
  }), game);
  const sheet = { name: "Ayla", sections: [{ title: "Poderes", kind: "Poder", entries: [
    { label: "Lâmina Flamejante", cells: { Efeito: "Em Chamas" } }, { label: "Nada" }] }] };

  it("offers the table's effects", () => {
    expect(game.find(l => l.name === "@effects")!.options.map(o => o.name)).toEqual(["Em Chamas", "Abalado"]);
  });

  it("a step's label says the field it names", () => {
    expect(cleanSheet(sheet, r).sections[0]!.entries[0]!.action?.steps).toEqual([{ do: "effect", label: "Em Chamas" }, { do: "say", label: "Deixa Em Chamas" }]);
  });
});

describe("steps naming an empty field", () => {
  const r = withGame(cleanActionRules({
    lists: [],
    kinds: [{ name: "Poder", fields: [{ name: "Efeito", type: "choice", list: "@effects" }, { name: "Cura", type: "formula" }, { name: "Dano", type: "formula" }],
      costs: [], steps: [{ do: "atk", dice: "%Dano" }, { do: "heal", dice: "%Cura" }, { do: "effect", label: "%{Efeito}" }] }],
  }), gameLists({ types: [], elements: [], saveFrom: [], attackFrom: [] }, [], [{ name: "Em Chamas" }]));
  const sheet = { name: "Ayla", sections: [{ title: "Poderes", kind: "Poder", entries: [
    { label: "Mãos Curativas", cells: { Cura: "2d8+2" } }, { label: "Lâmina Flamejante", cells: { Dano: "1d6", Efeito: "Em Chamas" } }, { label: "Nada" }] }] };

  it("are left out, so each entry does only what it fills in", () => {
    const [cura, lamina, nada] = cleanSheet(sheet, r).sections[0]!.entries;
    expect(cura!.action?.steps.map(s => s.do)).toEqual(["heal"]);
    expect(lamina!.action?.steps.map(s => s.do)).toEqual(["atk", "effect"]);
    expect(cura!.action?.steps[0]).toMatchObject({ dice: "2d8+2" });
    expect(lamina!.action?.steps[0]).toMatchObject({ dice: "1d6" });
    expect(nada!.action?.steps ?? []).toEqual([]);
  });

  it("a cost naming an empty field is left out", () => {
    const rc = withGame(cleanActionRules({ lists: [], kinds: [{ name: "Poder", fields: [{ name: "Custo", type: "number" }], costs: [{ resource: "PM", formula: "%Custo" }], steps: [] }] }),
      gameLists({ types: [], elements: [], saveFrom: [], attackFrom: [] }, [{ name: "PM" }]));
    const [pago, livre] = cleanSheet({ name: "A", sections: [{ title: "P", kind: "Poder", entries: [{ label: "Pago", cells: { Custo: 2 } }, { label: "Livre" }] }] }, rc).sections[0]!.entries;
    expect(pago!.action?.cost).toMatchObject([{ resource: "PM", formula: "%Custo", value: 2 }]);
    expect(livre!.action?.cost).toBeUndefined();
  });
});

describe("an attack's extra damage", () => {
  const r = withGame(cleanActionRules({
    lists: [{ name: "Atributo", options: [{ name: "Força" }, { name: "Destreza" }] }],
    kinds: [{ name: "Ataque", fields: [
      { name: "Dano", type: "text" }, { name: "Dano Extra", type: "formula" },
      { name: "Atributo no dano", type: "choice", list: "Atributo", default: "Força" },
    ], costs: [], steps: [{ do: "atk", hit: "+2", dice: "%{Dano}", extra: "%{Atributo no dano}+%{Dano Extra}" }] }],
  }), gameLists({ types: [], elements: [], saveFrom: [], attackFrom: [] }, []));
  const sheet = { name: "Nortella", sections: [
    { title: "Atributos", entries: [{ label: "Força", value: 8 }, { label: "Carisma", value: 3 }] },
    { title: "Ataques", kind: "Ataque", entries: [
      { label: "Tridente parceiro", cells: { Dano: "1d8", "Dano Extra": "1d8+1d8+4+%Carisma" } }, { label: "Tridente", cells: { Dano: "1d8" } }] },
  ] };

  it("is worked out apart from the dice, and an empty Dano Extra is 0", () => {
    const [parceiro, tridente] = cleanSheet(sheet, r).sections[1]!.entries;
    expect(parceiro!.action?.steps[0]).toMatchObject({ dice: "1d8", extra: "2d8+15" });
    expect(tridente!.action?.steps[0]).toMatchObject({ dice: "1d8", extra: "8" });
    expect(stepAim(parceiro!.action!.steps[0]!, parceiro!.action)).toMatchObject({ dice: "1d8", extra: "2d8+15" });
  });
  it("made only of empty fields is no extra at all", () => {
    const only = { ...r, kinds: r.kinds.map(k => ({ ...k, steps: [{ do: "atk", hit: "+2", dice: "%{Dano}", extra: "%{Dano Extra}" }] })) } as typeof r;
    const step = cleanSheet(sheet, only).sections[1]!.entries[1]!.action!.steps[0]!;
    expect(step).toMatchObject({ dice: "1d8" });
    expect(step).not.toHaveProperty("extra");
    expect(step).not.toHaveProperty("extraFormula");
  });
});

describe("a kind's defense field", () => {
  const touch = withGame(cleanActionRules({
    kinds: [{ name: "Ataque", fields: [{ name: "Bônus", type: "formula", default: "%Luta" }, { name: "Contra", type: "choice", list: "@defenses", role: "defense" }],
      costs: [], steps: [{ do: "atk", hit: "%{Bônus}", dice: "1d6" }] }],
  }), gameLists({ types: [], elements: [], saveFrom: [], attackFrom: [], defense: ["CA", "CA toque"] }, []));

  it("lists the table's defenses and sends the one picked with the roll", () => {
    expect(touch.game.find(l => l.name === "@defenses")?.options.map(o => o.name)).toEqual(["CA", "CA toque"]);
    const s = cleanSheet({ name: "Ayla", sections: [{ title: "Atributos", entries: [{ label: "Luta", value: 5 }] },
      { title: "Ataques", kind: "Ataque", entries: [{ label: "Toque", cells: { Contra: "CA toque" } }, { label: "Soco" }] }] }, touch);
    const [toque, soco] = s.sections[1]!.entries;
    expect(stepAim(toque!.action!.steps[0]!, toque!.action)).toMatchObject({ setup: { defense: "CA toque" } });
    expect(stepAim(soco!.action!.steps[0]!, soco!.action)).not.toHaveProperty("setup");
  });

  const powers = withGame(cleanActionRules({
    kinds: [{ name: "Poder", fields: [
      { name: "Reação", type: "text", role: "react" }, { name: "Quanto", type: "formula", role: "reactBy" },
    ], costs: [], steps: [] }],
  }), gameLists({ types: [], elements: [], saveFrom: [], attackFrom: [] }, []));

  it("reads a power's \"when hit\" from its kind's fields: what it does, in the maker's words, and how much", () => {
    const s = cleanSheet({ name: "Ayla", sections: [{ title: "Atributos", entries: [{ label: "Luta", value: 5 }] },
      { title: "Poderes", kind: "Poder", entries: [
        { label: "Armadura arcana", cells: { Reação: "aumenta a defesa em", Quanto: "%Luta" } },
        { label: "Durão", cells: { Reação: "reduz o dano à metade" } },
        { label: "Fortitude", cells: { Reação: "reduz o dano em" } },             // how much is missing: nothing
        { label: "Bola de fogo" }] }] }, powers);
    const [armor, durao, fort, ball] = s.sections[1]!.entries.map(e => e.action);
    expect(armor?.whenHit).toMatchObject({ does: "defense", by: "%{Quanto}" });
    expect(durao?.whenHit).toEqual({ does: "half" });
    expect(fort?.whenHit).toBeUndefined();
    expect(ball?.whenHit).toBeUndefined();
  });
});

describe("a maneuver: an opposed test with an effect on hit", () => {
  const r = withGame(cleanActionRules({
    lists: [{ name: "Manobra", options: [{ name: "Derrubar" }, { name: "Agarrar" }] }],
    kinds: [{ name: "Manobra", fields: [
      { name: "Manobra", type: "choice", list: "Manobra" }, { name: "Perícia", type: "formula", default: "%Luta" },
      { name: "Contra", type: "text", default: "Luta, Atletismo" }, { name: "Efeito", type: "choice", list: "@effects" }],
      costs: [], steps: [{ do: "atk", hit: "%{Perícia}", vs: "%{Contra}", effect: "%{Efeito}", label: "%{Manobra}" }] }],
  }), gameLists({ types: [], elements: [], saveFrom: [], attackFrom: ["Luta"] }, [], [{ name: "Caído" }]));
  const sheet = { name: "Ayla", sections: [{ title: "Atributos", entries: [{ label: "Luta", value: 4 }] },
    { title: "Manobras", kind: "Manobra", entries: [{ label: "Derrubar", cells: { Manobra: "Derrubar", Efeito: "Caído" } }, { label: "Empurrar", cells: { Manobra: "Agarrar" } }] }] };

  it("fills the opposing names and the effect from its fields; an empty effect is none", () => {
    const [derrubar, empurrar] = cleanSheet(sheet, r).sections[1]!.entries;
    const step = derrubar!.action!.steps[0]!;
    expect(step).toMatchObject({ do: "atk", hit: "+4", vs: "Luta, Atletismo", effect: "Caído", label: "Derrubar" });
    expect(stepAim(step, derrubar!.action)).toMatchObject({ way: "hurt", vs: ["Luta", "Atletismo"], setup: { effects: [{ name: "Caído" }] } });
    const plain = empurrar!.action!.steps[0]!;
    expect(plain.effect).toBeUndefined();
    expect(plain.vs).toBe("Luta, Atletismo");
  });
});

describe("notes in formulas", () => {
  it("skips a note in the math and shows it with the roll", () => {
    const s = cleanSheet({ ...raw, sections: [raw.sections[0]!, { title: "Ataques", kind: "Ataque",
      entries: [{ label: "Arco", cells: { Bônus: "2 + [Arma Mágica] 1", Dano: "1d8 [Flecha]" } }] }] }, rules);
    const arco = s.sections[1]!.entries[0]!;
    expect(arco.cells?.Bônus).toBe(3);
    expect(arco.action?.steps[0]).toMatchObject({ hit: "+3", dice: "1d8", notes: ["Flecha", "Arma Mágica"] });
  });
});
