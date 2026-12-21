// Triggers that ask a saving throw (System -> Effects), and the ones on damage and at a turn's end: three systems' cases.
import { describe, expect, it } from "vitest";
import { Person, member, pause, table, useServer, user } from "./support/server";

useServer();

const image = { assetId: "a".repeat(64), name: "orc.png", mime: "image/png", size: 1234 };
const tokens = async (p: Person, t: string) => (await p.ask("token:list", { session_id: t }, "token:all")).tokens as any[];
async function put(p: Person, t: string, name: string, patch: object) {
  const before = new Set((await tokens(p, t)).map(x => x.id));
  expect(await p.ack("token:add", { asset: image, name })).toEqual({ ok: true });
  const tk = (await tokens(p, t)).find(x => !before.has(x.id));
  expect(await p.ack("token:update", { id: tk.id, patch })).toEqual({ ok: true });
  return tk;
}

const effects = [
  // Tormenta20: Imagem Espelhada's flash, whose attacker rolls Fortitude against the caster's DC
  { name: "Imagem Espelhada", mods: [], duration: "scene", res: [{ resource: "Defense", value: "%Images", when: "while" }],
    params: [{ name: "Images", default: 6 }, { name: "Flash", default: 1 }, { name: "CD", default: 15 }], count: "Images", step: 2,
    on: [{ when: "missed", count: -2 }, { when: "missed", put: "Dazzled", if: "Flash", save: { name: "Fortitude", dc: "%CD" } }] },
  { name: "Dazzled", mods: [], duration: "1" },
  // the same with the flash an effect of its own, which the spell's option puts on along with it; its DC is the spell's
  { name: "Images", mods: [], duration: "scene", params: [{ name: "N", default: 2 }], count: "N", on: [{ when: "missed", count: -1 }] },
  { name: "Flash effect", mods: [], on: [{ when: "missed", put: "Dazzled", save: { name: "Fortitude" } }] },
  { name: "Blindfold", mods: [], immune: ["Dazzled"] },
  // D&D 5e: concentration, and a hold shaken off at the end of its bearer's turn
  { name: "Concentration", mods: [], on: [{ when: "damage", end: true, save: { name: "Constitution", dc: "max(10, %Damage/2)" } }] },
  { name: "Blessed", mods: [] },
  { name: "Held", mods: [], params: [{ name: "DC", default: 14 }], on: [{ when: "end", end: true, save: { name: "Wisdom", dc: "%DC", made: true } }] },
  // no save, just damage and the turn's end; a dice pool's, asked for successes
  { name: "Asleep", mods: [], on: [{ when: "damage", end: true }] },
  { name: "Rushed", mods: [], on: [{ when: "end", put: "Tired", end: true }] }, { name: "Tired", mods: [] },
  { name: "Frenzy", mods: [], on: [{ when: "damage", put: "Raging", save: { name: "Resolve", dc: 3 } }] }, { name: "Raging", mods: [] },
];

async function party() {
  const gm = await user("gm"), t = await table(gm), ann = await member(gm, t, "player");
  for (const p of [gm, ann]) await p.enter(t);
  const list = (await gm.ask("resources:list", { session_id: t }, "resources:data")).resources as any[];
  expect(await gm.ack("resources:save", { session_id: t, resources: [...list, { name: "Defense", color: "#888888", kind: "value" }] })).toEqual({ ok: true });
  const all = (await gm.ask("resources:list", { session_id: t }, "resources:data")).resources as any[];
  const hp = all.find(r => r.name === "HP").id as number, def = all.find(r => r.name === "Defense").id as number;
  expect(await gm.ack("settings:set", { system: { holds: [{ name: "Concentration", max: 1, over: "oldest" }], targets: { defense: "Defense", beats: "ge" } }, effects: { put: effects } })).toEqual({ ok: true });
  const orc = await put(gm, t, "Orc", { res: { [hp]: { v: 90, m: 90 } } });
  const nor = await put(ann, t, "Nortella", { res: { [hp]: { v: 90, m: 90 }, [def]: { v: 10, m: null } } });
  const on = async (id: string) => ((await tokens(gm, t)).find(x => x.id === id).effects ?? []).map((e: any) => e.name);
  const add = async (id: string, name: string) => expect(await gm.ack("effect:add", { id, name, turns: null })).toEqual({ ok: true });
  // the last things said in the chat, once the rolls have settled
  const said = async () => { await pause(60); return (await gm.ask("chat:history", { session_id: t }, "chat:history")).messages as any[]; };
  const cards = async () => (await said()).filter(m => m.result?.targeted?.act).map(m => ({ id: m.id as number, name: m.name, body: m.body, ...m.result.targeted }));
  const strike = async (id: string, dice: string, more: object = {}) => {
    expect(await gm.ack("chat:target", { way: "hurt", dice, targets: [id], resources: [hp], roller: id === orc.id ? nor.id : orc.id, ...more })).toEqual({ ok: true });
    return (await said()).filter(m => m.result?.targeted && !m.result.targeted.act).at(-1).id as number;
  };
  const answer = (p: Person, id: number, token: string, dice: string) => p.ack("chat:save", { id, token, dice });
  const undo = async (id: number, back = false) => expect(await gm.ack("chat:apply", { id, on: back })).toEqual({ ok: true });
  return { gm, ann, t, hp, orc, nor, on, add, cards, strike, answer, undo };
}

describe("a trigger's saving throw", () => {
  it("Tormenta20: a miss loses an image at once, and the attacker is dazzled only if it fails", async () => {
    const { gm, ann, orc, nor, on, add, cards, strike, answer, undo } = await party();
    await add(nor.id, "Imagem Espelhada");
    const roll = await strike(nor.id, "3", { attack: "1d2" });
    const [c] = await cards();
    expect(c).toMatchObject({ name: "Orc", save: { name: "Fortitude", dc: 15, ask: [orc.id] }, act: { name: "Imagem Espelhada" }, applied: false });
    expect(c!.effects.map((e: any) => e.name)).toEqual(["Dazzled"]);
    expect(await on(orc.id)).toEqual([]);
    expect(await answer(ann, c!.id, orc.id, "1d20")).toMatchObject({ ok: false });        // not hers to roll
    expect(await answer(gm, c!.id, orc.id, "1d2")).toEqual({ ok: true });
    expect(await on(orc.id)).toEqual(["Dazzled"]);
    await undo(c!.id);
    expect(await on(orc.id)).toEqual([]);
    await undo(roll);                                                                       // the roll taken back takes its save back
    expect((await cards())[0]).toMatchObject({ void: true, applied: false });
    expect(await gm.ack("chat:apply", { id: c!.id, on: true })).toMatchObject({ ok: false });

    await strike(nor.id, "3", { attack: "1d2" });
    const made = (await cards()).at(-1)!;
    expect(await answer(gm, made.id, orc.id, "1d2+20")).toEqual({ ok: true });
    expect(await on(orc.id)).toEqual([]);
  });

  it("Tormenta20: the miss that breaks the last image still asks it", async () => {
    const { gm, orc, nor, on, add, cards, strike, answer } = await party();
    await add(nor.id, "Imagem Espelhada");
    for (let i = 0; i < 3; i++) await strike(nor.id, "3", { attack: "1d2" });
    expect(await on(nor.id)).toEqual([]);
    expect(await cards()).toHaveLength(3);
    expect(await answer(gm, (await cards()).at(-1)!.id, orc.id, "1d2")).toEqual({ ok: true });
    expect(await on(orc.id)).toEqual(["Dazzled"]);
  });

  it("an option's effect goes on with the spell's, asks at the spell's DC, and ends with the last image, asking once more", async () => {
    const { gm, ann, hp, orc, nor, on, add, cards, strike, answer, undo } = await party();
    const cast = async (more: object = {}) => expect(await ann.ack("chat:target", { way: "heal", dice: "", noDamage: true, label: "Images", targets: [nor.id], resources: [hp], roller: nor.id, dc: 25, effects: [{ name: "Images", turns: null, ...more }] })).toEqual({ ok: true });
    await cast();                                                                           // the option not taken: no flash
    await strike(nor.id, "3", { attack: "1d2" });
    expect([await cards(), await on(nor.id)]).toEqual([[], ["Images"]]);
    await strike(nor.id, "3", { attack: "1d2" });
    expect(await on(nor.id)).toEqual([]);
    await cast({ with: ["flash effect", "No such effect"] });
    expect(await on(nor.id)).toEqual(["Images", "Flash effect"]);
    await strike(nor.id, "3", { attack: "1d2" });
    expect(await cards()).toMatchObject([{ save: { name: "Fortitude", dc: 25, ask: [orc.id] }, act: { name: "Flash effect" } }]);
    const last = await strike(nor.id, "3", { attack: "1d2" });
    expect(await on(nor.id)).toEqual([]);                                                   // the last image took the flash with it
    expect(await cards()).toHaveLength(2);
    expect(await answer(gm, (await cards()).at(-1)!.id, orc.id, "1d2")).toEqual({ ok: true });
    expect(await on(orc.id)).toEqual(["Dazzled"]);
    await undo((await cards()).at(-1)!.id);
    await undo(last);
    expect([(await on(nor.id)).sort(), await on(orc.id)]).toEqual([["Flash effect", "Images"], []]);
    await add(orc.id, "Blindfold");                                                         // immune to being dazzled
    await strike(nor.id, "3", { attack: "1d2" });
    const c = (await cards()).at(-1)!;
    if (c.applied === false && !c.void) await answer(gm, c.id, orc.id, "1d2");
    expect(await on(orc.id)).toEqual(["Blindfold"]);
  });

  it("5e: concentration is saved for when hurt, at 10 or half the damage, and lost with what it kept going", async () => {
    const { ann, hp, orc, nor, on, cards, strike, answer, undo } = await party();
    expect(await ann.ack("chat:target", { way: "heal", dice: "", noDamage: true, label: "Bless", targets: [orc.id], resources: [hp], effects: [{ name: "Blessed", turns: null }], roller: nor.id, hold: "Concentration" })).toEqual({ ok: true });
    expect([await on(nor.id), await on(orc.id)]).toEqual([["⟳ Bless"], ["Blessed"]]);
    await strike(nor.id, "7");
    const small = (await cards()).at(-1)!;
    expect(small).toMatchObject({ body: "Concentration", save: { name: "Constitution", dc: 10, ask: [nor.id] } });
    expect(await answer(ann, small.id, nor.id, "1d2+20")).toEqual({ ok: true });
    expect(await on(orc.id)).toEqual(["Blessed"]);
    await strike(nor.id, "31");
    const big = (await cards()).at(-1)!;
    expect(big.save.dc).toBe(15);
    expect(await answer(ann, big.id, nor.id, "1d2")).toEqual({ ok: true });
    expect([await on(nor.id), await on(orc.id)]).toEqual([[], []]);
    await undo(big.id);
    expect([await on(nor.id), await on(orc.id)]).toEqual([["⟳ Bless"], ["Blessed"]]);
  });

  it("a dice pool asks for successes", async () => {
    const { gm, orc, on, add, cards, strike, answer } = await party();
    await add(orc.id, "Frenzy");
    await strike(orc.id, "2");
    expect(await answer(gm, (await cards())[0]!.id, orc.id, "5d6>=1")).toEqual({ ok: true });   // five, of three
    expect(await on(orc.id)).toEqual(["Frenzy"]);
    await strike(orc.id, "2");
    expect(await answer(gm, (await cards()).at(-1)!.id, orc.id, "2d6>=1")).toEqual({ ok: true });
    expect(await on(orc.id)).toEqual(["Frenzy", "Raging"]);
  });
});

describe("triggers on damage and at a turn's end", () => {
  it("wakes whoever is hurt, not whoever is healed or takes nothing, and an undo brings it back", async () => {
    const { gm, hp, orc, nor, on, add, strike, undo } = await party();
    await add(orc.id, "Asleep");
    expect(await gm.ack("chat:target", { way: "heal", dice: "5", targets: [orc.id], resources: [hp], roller: nor.id })).toEqual({ ok: true });
    expect(await on(orc.id)).toEqual(["Asleep"]);
    const id = await strike(orc.id, "4");
    expect(await on(orc.id)).toEqual([]);
    await undo(id);
    expect(await on(orc.id)).toEqual(["Asleep"]);
  });

  it("the turn's end acts and asks; going back takes both back", async () => {
    const { gm, t, orc, nor, on, add, cards, answer } = await party();
    for (const [x, init] of [[orc, 20], [nor, 15]] as const) expect(await gm.ack("fight:set", { id: x.id, init })).toEqual({ ok: true });
    const turn = async () => (await gm.ask("fight:get", { session_id: t }, "fight:state") as any).turn;
    const go = async (way = "fight:next") => expect(await gm.ack(way, { turn: await turn() })).toEqual({ ok: true });
    await go();
    await add(orc.id, "Held"); await add(orc.id, "Rushed");
    await go();                                                                             // put on in its own turn: from the next one
    if (!(await on(orc.id)).includes("Tired")) { await go(); await go(); }
    expect(await on(orc.id)).toEqual(["Held", "Tired"]);
    const c = (await cards()).at(-1)!;
    expect(c).toMatchObject({ body: "Held", save: { name: "Wisdom", dc: 14, ask: [orc.id] }, act: { end: true, made: true } });
    await go("fight:back");
    expect(await on(orc.id)).toEqual(["Held", "Rushed"]);
    expect((await cards()).at(-1)).toMatchObject({ void: true });
    await go();
    const again = (await cards()).at(-1)!;
    expect(again.id).not.toBe(c.id);
    expect(await answer(gm, again.id, orc.id, "1d2")).toEqual({ ok: true });              // failed: still held
    expect(await on(orc.id)).toEqual(["Held", "Tired"]);
    await go(); await go();
    expect(await answer(gm, (await cards()).at(-1)!.id, orc.id, "1d2+20")).toEqual({ ok: true });
    expect(await on(orc.id)).toEqual(["Tired"]);
  });
});
