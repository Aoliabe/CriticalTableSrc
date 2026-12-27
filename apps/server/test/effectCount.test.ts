// An effect's count (−/+ on its chip, ending at 0), its triggers on a miss (taken back with the roll), and actions' uses.
import { describe, expect, it } from "vitest";
import { Person, member, table, useServer, user } from "./support/server";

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

async function mirrored() {
  const gm = await user("gm");
  const t = await table(gm);
  const ann = await member(gm, t, "player");
  for (const p of [gm, ann]) await p.enter(t);
  const list = (await gm.ask("resources:list", { session_id: t }, "resources:data")).resources as any[];
  expect(await gm.ack("resources:save", { session_id: t, resources: [...list, { name: "Defense", color: "#888888", kind: "value" }] })).toEqual({ ok: true });
  const all = (await gm.ask("resources:list", { session_id: t }, "resources:data")).resources as any[];
  const hp = all.find(r => r.name === "HP").id as number, def = all.find(r => r.name === "Defense").id as number;
  expect(await gm.ack("settings:set", {
    system: { targets: { defense: "Defense", beats: "ge" } },
    effects: { put: [
      { name: "Mirror", mods: [], duration: "scene", res: [{ resource: "Defense", value: "%Images", when: "while" }],
        params: [{ name: "Images", default: 6 }, { name: "Flash", default: 1 }], count: "Images", step: 2,
        on: [{ when: "missed", count: -2 }, { when: "missed", put: "Dazzled", if: "Flash" }] },
      { name: "Dazzled", mods: [], duration: "1" },
    ] },
  })).toEqual({ ok: true });
  const orc = await put(gm, t, "Orc", { res: { [hp]: { v: 20, m: 20 } } });
  const nor = await put(ann, t, "Nortella", { res: { [hp]: { v: 12, m: 12 }, [def]: { v: 10, m: null } } });
  return { gm, ann, t, hp, def, orc, nor };
}

describe("an effect's count and triggers", () => {
  it("−/+ move the count and what it gives; a miss takes an image and dazzles the attacker; undone, both go back", async () => {
    const { gm, ann, t, hp, def, orc, nor } = await mirrored();
    const of = async (id: string) => (await tokens(gm, t)).find(x => x.id === id);
    expect(await ann.ack("effect:add", { id: nor.id, name: "Mirror", turns: "scene" })).toEqual({ ok: true });
    const mirror = (await of(nor.id)).effects[0];
    expect((await of(nor.id)).res[def].v).toBe(16);
    expect(await ann.ack("effect:count", { id: nor.id, effect: mirror.id, by: -1 })).toEqual({ ok: true });
    expect((await of(nor.id)).res[def].v).toBe(14);
    expect(await ann.ack("effect:count", { id: nor.id, effect: mirror.id, by: 1 })).toEqual({ ok: true });
    expect((await of(nor.id)).res[def].v).toBe(16);

    const said = gm.next("chat:message");
    expect(await gm.ack("chat:target", { way: "hurt", dice: "3", attack: "1d2", targets: [nor.id], resources: [hp], roller: orc.id })).toEqual({ ok: true });
    const m = await said;
    expect(m.result.targeted.hits[0].outcome).toBe("miss");
    expect((await of(nor.id)).res[def].v).toBe(14);
    expect((await of(nor.id)).effects[0].vars).toMatchObject({ images: 4 });
    expect((await of(orc.id)).effects.map((e: any) => e.name)).toEqual(["Dazzled"]);

    expect(await gm.ack("chat:apply", { id: m.id, on: false })).toEqual({ ok: true });
    expect((await of(nor.id)).res[def].v).toBe(16);
    expect((await of(orc.id)).effects ?? []).toEqual([]);

    for (const v of [14, 12, 10]) {
      expect(await ann.ack("effect:count", { id: nor.id, effect: mirror.id, by: -1 })).toEqual({ ok: true });
      expect((await of(nor.id)).res[def].v).toBe(v);
    }
    expect((await of(nor.id)).effects ?? []).toEqual([]);                              // at 0 it ends
  });
});

describe("an action's uses", () => {
  it("are spent one at a time, refused at none, and come back as the bearer's turn begins (each round)", async () => {
    const { gm, ann, t, nor, orc } = await mirrored();
    const uses = async () => (await tokens(gm, t)).find(x => x.id === nor.id).effects?.map((e: any) => [e.name, e.uses.left]) ?? [];
    expect(await ann.ack("effect:use", { id: nor.id, name: "Rage", n: 2, per: "round" })).toEqual({ ok: true });
    expect(await uses()).toEqual([["◷ Rage", 1]]);
    expect(await ann.ack("effect:use", { id: nor.id, name: "Rage", n: 2, per: "round" })).toEqual({ ok: true });
    expect(await ann.ack("effect:use", { id: nor.id, name: "Rage", n: 2, per: "round" })).toMatchObject({ ok: false });
    expect(await gm.ack("effect:use", { id: nor.id, name: "Rage", n: 2, per: "round" })).toEqual({ ok: true });                // the master has no limit
    expect(await uses()).toEqual([["◷ Rage", 0]]);
    expect(await ann.ack("effect:use", { id: orc.id, name: "Rage", n: 2, per: "round" })).toMatchObject({ ok: false });   // not hers
    expect(await gm.ack("fight:set", { id: nor.id, init: 10 })).toEqual({ ok: true });
    expect(await gm.ack("fight:next", { turn: null })).toEqual({ ok: true });
    expect(await uses()).toEqual([]);
  });
});
