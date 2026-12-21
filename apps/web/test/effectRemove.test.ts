// Effects ended or kept off by name or tag: the rules, an action's step that removes, and a trigger that does.
import { describe, expect, it } from "vitest";
import { cleanActionRules, cleanEffectOptions, cleanWords, fire, gameLists, putWith, takeCalled, unfire, withGame, type Effect, type EffectBookEntry, type EffectCounted } from "@criticaltable/shared";
import { cleanAction, kindFilled, stepAim } from "../src/shared/sheet/action";
import { cleanSetup } from "../src/shared/sheet/json";

const book: (EffectBookEntry & EffectCounted)[] = [
  { name: "Abalado", tags: ["Medo"], repeat: "Apavorado" }, { name: "Apavorado", tags: ["Medo"] }, { name: "Pavor", includes: ["Abalado"] },
  { name: "Heroísmo", immune: ["medo"], includes: ["Vigor"] }, { name: "Vigor" },
  { name: "Envenenado", tags: ["Veneno"], res: [{ resource: "Defesa", value: -2, when: "while" }] },
  { name: "Purga", on: [{ when: "turn", remove: ["Veneno", "purga"] }] },
];
const all = [{ id: 1, name: "Defesa", kind: "value" as const }];
const find = (n: string) => book.find(x => x.name.toLowerCase() === n.toLowerCase());
let n = 0;
const id = () => `id${++n}`;
const on = (...names: string[]) => names.reduce<{ res: any; effects: Effect[] }>((b, name) => putWith(b, { id: id(), name, turns: null, by: "gm" }, find, all, id), { res: { "1": { v: 10, m: null } }, effects: [] });
const names = (es: Effect[]) => es.map(e => e.name);

describe("effects ended by name or tag", () => {
  it("reads words as a list or with commas, each once", () => {
    expect(cleanWords(" Medo, medo,, Veneno ", 40)).toEqual(["Medo", "Veneno"]);
    expect(cleanEffectOptions({ tags: ["Medo", 3, "MEDO"], immune: "Veneno, Doença", on: [{ when: "turn", remove: "Veneno" }, { when: "hit", remove: "" }] }))
      .toMatchObject({ tags: ["Medo"], immune: ["Veneno", "Doença"], on: [{ when: "turn", remove: ["Veneno"] }] });
  });
  it("takes off those called, with what they gave", () => {
    const b = takeCalled(on("Envenenado", "Vigor", "Apavorado"), ["veneno", "Apavorado"], find, all);
    expect([names(b.effects), names(b.off), b.res["1"].v]).toEqual([["Vigor"], ["Envenenado", "Apavorado"], 10]);
  });
  it("an immunity keeps them off, and ends those already on, not itself or what it brings", () => {
    const b = putWith(on("Abalado"), { id: id(), name: "Heroísmo", turns: null, by: "gm" }, find, all, id);
    expect([names(b.effects).sort(), names(b.off)]).toEqual([["Heroísmo", "Vigor"], ["Abalado"]]);
    const c = putWith(b, { id: id(), name: "Apavorado", turns: null, by: "gm" }, find, all, id);
    expect([c.put, c.by?.name, c.effects.length]).toEqual([[], "Heroísmo", 2]);
    expect(names(putWith(b, { id: id(), name: "Pavor", turns: null, by: "gm" }, find, all, id).effects)).not.toContain("Abalado");   // nor as one brought
  });
  it("a trigger ends others on its bearer, and undo brings them back", () => {
    const f = fire(on("Envenenado", "Purga"), "turn", find, all);
    expect([names(f.effects), f.res["1"]!.v]).toEqual([["Purga"], 10]);
    const back = unfire(f, f.was, find, all);
    expect([names(back.effects).sort(), back.res["1"]!.v]).toEqual([["Envenenado", "Purga"], 8]);
  });
});

describe("a step that ends effects", () => {
  it("goes to the pop-up, on a heal as on an effect", () => {
    const a = cleanAction({ steps: [{ do: "heal", dice: "1d8", remove: "Poisoned, Disease" }, { do: "effect", remove: "Curse" }, { do: "atk", dice: "1d4", type: "Fogo", effect: "Prone" }, { do: "save", remove: "Curse" }] })!;
    expect(a.steps.map(s => stepAim(s, a)?.setup)).toEqual([{ remove: ["Poisoned", "Disease"] }, { remove: ["Curse"] }, { type: "Fogo", effects: [{ name: "Prone" }] }, undefined]);
    expect(cleanSetup({ remove: "Curse" })).toEqual({ remove: ["Curse"] });
  });
  it("names its kind's fields; an empty one is only left out of the list", () => {
    const rules = withGame(cleanActionRules({ lists: [], kinds: [{ name: "Magia", fields: [{ name: "Cura", type: "text" }, { name: "Remove", type: "text" }, { name: "Também", type: "text" }], costs: [],
      steps: [{ do: "heal", dice: "%{Cura}", remove: "%{Remove}, %{Também}" }] }] }), gameLists({ types: [], elements: [], saveFrom: [], attackFrom: [] }, []));
    const steps = (fields: Record<string, string>) => kindFilled(cleanAction({ kind: "Magia", fields })!, rules).steps.map(s => s.remove);
    expect(steps({ Cura: "1d8", Remove: "Fadiga" })).toEqual(["Fadiga"]);
    expect(steps({ Cura: "1d8" })).toEqual([undefined]);
  });
});
