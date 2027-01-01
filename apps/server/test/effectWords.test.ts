// Batch 2 of the effects: words told to an effect ("Elemento: fogo"), the action's duration, and formulas that multiply or divide.
import { describe, expect, it } from "vitest";
import { cleanParams, durationOfText, resolveValue, textsIn, withTexts, cleanTexts, rulesWithWords, rulesFor, type TableEffect, type TargetRule } from "@criticaltable/shared";
import { member, table, useServer, user } from "./support/server";

useServer();

describe("an effect's parameters of words", () => {
  const ward: TableEffect = { name: "Ward", mods: [{ rollable: "RD %Elemento", value: 5 }], params: [{ name: "Elemento", text: "fogo" }] };

  it("damage-taken rules take the words their effect on the token was told", () => {
    const r: TargetRule = { name: "Ward", kind: "reduce", types: ["%Elemento"], value: 10 };
    const on = [{ name: "Ward", texts: { elemento: "fogo, frio" } }];
    const worded = rulesWithWords([r], on);
    expect(worded[0]!.types).toEqual(["fogo", "frio"]);
    expect(rulesFor(worded, on, ["Frio"])).toHaveLength(1);
    expect(rulesFor(worded, on, ["ácido"])).toHaveLength(0);
    expect(rulesWithWords([r], [{ name: "Other", texts: { elemento: "fogo" } }])[0]!.types).toEqual(["%Elemento"]);
  });

  it("a rule's amount may be one of the numbers its effect was told", () => {
    const r: TargetRule = { name: "Weakness", kind: "weak", types: ["%To"], value: 0, by: "%Value" };
    const on = [{ name: "Weakness", texts: { to: "fire" }, vars: { value: 5 } }];
    expect(rulesFor(rulesWithWords([r], on), on, ["fire"])[0]).toMatchObject({ kind: "weak", types: ["fire"], value: 5 });
    const untold = [{ name: "Weakness", texts: { to: "fire" } }];
    expect(rulesFor(rulesWithWords([r], untold), untold, ["fire"], () => null)).toEqual([]);
  });

  it("a default in words makes a parameter of words", () => {
    expect(cleanParams([{ name: "Elemento", default: "fogo" }, { name: "Bônus", default: 2 }])).toEqual([{ name: "Elemento", text: "fogo" }, { name: "Bônus", default: 2 }]);
  });
  it("the words told go into names; several make one of each; none told: its own", () => {
    expect(textsIn(ward, { elemento: "frio" }).mods).toEqual([{ rollable: "RD frio", value: 5 }]);
    expect(textsIn(ward, { elemento: "frio, ácido" }).mods.map(m => m.rollable)).toEqual(["RD frio", "RD ácido"]);
    expect(textsIn(ward, undefined).mods).toEqual([{ rollable: "RD fogo", value: 5 }]);
  });
  it("only what it declares is kept", () => {
    expect(withTexts(cleanTexts({ Elemento: "frio", Other: "x" }, [ward]), [ward])).toEqual({ elemento: "frio" });
  });
});

describe("formulas that multiply or divide", () => {
  it("work out with the values given, rounding down", () => {
    expect(resolveValue("%Imagens*2", { imagens: 3 })).toBe(6);
    expect(resolveValue("%Nível/2+1", { nível: 7 })).toBe(4);
  });
});

describe("an action's duration", () => {
  it("is read off its words", () => {
    expect(durationOfText("Cena")).toBe("scene");
    expect(durationOfText("3 rodadas")).toBe("3");
    expect(durationOfText("1d4 rounds")).toBe("1d4");
    expect(durationOfText("1 minuto")).toBe("10");
    expect(durationOfText("1 dia")).toBe("");
    expect(durationOfText("Sustentada")).toBeUndefined();
    expect(durationOfText("Instantânea")).toBeUndefined();
  });
});

describe("an effect put on by a roll", () => {
  it("keeps the words told, and lasts as the action says", async () => {
    const gm = await user("gm");
    const t = await table(gm);
    const ann = await member(gm, t, "player");
    for (const p of [gm, ann]) await p.enter(t);
    const image = { assetId: "a".repeat(64), name: "orc.png", mime: "image/png", size: 1234 };
    expect(await gm.ack("token:add", { asset: image, name: "Orc" })).toEqual({ ok: true });
    const list = async () => (await gm.ask("token:list", { session_id: t }, "token:all")).tokens as any[];
    const orc = (await list())[0];
    const res = ((await gm.ask("resources:list", { session_id: t }, "resources:data")).resources as any[])[0].id;
    expect(await gm.ack("settings:set", { effects: { put: [{ name: "Ward", mods: [{ rollable: "RD %Elemento", value: 5 }], duration: "1", params: [{ name: "Elemento", text: "fogo" }] }] } }))
      .toEqual({ ok: true });
    expect(await gm.ack("chat:target", { way: "hurt", dice: "", noDamage: true, targets: [orc.id], resources: [res],
      effects: [{ name: "Ward", turns: "scene" }], texts: { Elemento: "frio" } })).toEqual({ ok: true });
    expect((await list())[0].effects).toMatchObject([{ name: "Ward", turns: null, until: "scene", texts: { elemento: "frio" } }]);
    // by hand, told from the token's card: what isn't one of its parameters is dropped, what isn't told is at its default
    expect(await gm.ack("settings:set", { effects: { put: [{ name: "Weakness", mods: [], params: [{ name: "To", text: "fire" }, { name: "Value", default: 5 }] }] } })).toEqual({ ok: true });
    const weak = async () => (await list())[0].effects.find((e: any) => e.name === "Weakness");
    expect(await gm.ack("effect:add", { id: orc.id, name: "Weakness", turns: null, texts: { To: "silver", Other: "x" }, vars: { Value: 10, Other: 3 } })).toEqual({ ok: true });
    expect(await weak()).toMatchObject({ texts: { to: "silver" }, vars: { value: 10 } });
    expect((await weak()).vars).toEqual({ value: 10 });
    expect(await gm.ack("effect:add", { id: orc.id, name: "Weakness", turns: null, vars: { Value: "x" } as any })).toEqual({ ok: true });
    expect(await weak()).toMatchObject({ texts: { to: "fire" }, vars: { value: 5 } });
  });
});
