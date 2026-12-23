// The system's own token sizes: what one lends a token's resources, given back when it changes; what others and files see of it.
import { describe, expect, it } from "vitest";
import { Person, member, table, useServer, user } from "./support/server";

useServer();

const image = { assetId: "1".repeat(64), name: "orc.png", mime: "image/png", size: 1234 };
const actions = { sizes: "Size", lists: [{ name: "Size", columns: [{ name: "Def", kind: "mod", to: "Defense" }, { name: "Life", kind: "mod", to: "HP" }],
  options: [{ name: "Medium", value: 1 }, { name: "Large", value: 2, cells: { Def: -1, Life: 10 } }, { name: "Huge", value: 3, cells: { Def: -2, Life: -5 } }] }] };
const tokens = async (p: Person, t: string) => (await p.ask("token:list", { session_id: t }, "token:all")).tokens as any[];

async function party() {
  const gm = await user(), t = await table(gm), ann = await member(gm, t, "player"), bob = await member(gm, t, "player");
  for (const p of [gm, ann, bob]) await p.enter(t);
  const resources = async () => (await gm.ask("resources:list", { session_id: t }, "resources:data")).resources as any[];
  expect(await gm.ack("resources:save", { session_id: t, resources: [...await resources(), { name: "Defense", color: "#888888", kind: "value" }] })).toEqual({ ok: true });
  const all = await resources(), hp = all.find(r => r.name === "HP").id as number, def = all.find(r => r.name === "Defense").id as number;
  expect(await gm.ack("settings:set", { system: { actions } })).toEqual({ ok: true });
  return { gm, ann, bob, t, hp, def };
}

describe("sizes from the system", () => {
  it("lend the resources and give them back; the one who asked is told", async () => {
    const { ann, t, hp, def } = await party();
    await ann.ack("token:add", { asset: image, name: "Ann", x: 0, y: 0, res: { [hp]: { v: 20, m: 30 }, [def]: { v: 15, m: null } } });
    const id = (await tokens(ann, t))[0].id, one = async () => (await tokens(ann, t))[0];
    const told = ann.next("token:updated");
    expect(await ann.ack("token:update", { id, patch: { sizeName: "large", size: 5 } })).toEqual({ ok: true });
    expect(await told).toMatchObject({ id, patch: { size: 2, sizeName: "Large", sizeGave: { [hp]: 10, [def]: -1 } } });
    expect(await one()).toMatchObject({ size: 2, sizeName: "Large", res: { [hp]: { v: 30, m: 40 }, [def]: { v: 14 } } });
    await ann.ack("token:update", { id, patch: { sizeName: "Huge", sizeGave: { [hp]: 999 } } as any });
    expect(await one()).toMatchObject({ size: 3, res: { [hp]: { v: 15, m: 25 }, [def]: { v: 13 } } });
    await ann.ack("token:update", { id, patch: { size: 1 } });                                // plain squares: no size of the system's
    expect(await one()).toMatchObject({ size: 1, sizeName: "", res: { [hp]: { v: 20, m: 30 }, [def]: { v: 15 } }, sizeGave: {} });
  });

  it("wait for a new token's numbers, and hide from those who don't see them", async () => {
    const { gm, bob, t, hp, def } = await party();
    await gm.ack("token:add", { asset: image, name: "Ogre", x: 0, y: 0, kind: "monster", sizeName: "Large" } as any);
    const [ogre] = await tokens(gm, t);
    expect(ogre).toMatchObject({ size: 2, sizeName: "Large", sizeGave: {} });
    await gm.ack("token:update", { id: ogre.id, patch: { res: { [def]: { v: 12, m: null }, [hp]: { v: 40, m: 40 } } } });
    expect((await tokens(gm, t))[0]).toMatchObject({ res: { [hp]: { v: 50, m: 50 }, [def]: { v: 11 } }, sizeGave: { [hp]: 10, [def]: -1 } });
    const seen = (await tokens(bob, t))[0];
    expect(seen.size).toBe(2);
    expect(seen.sizeGave).toBeUndefined();
    expect(seen.res).toEqual({});
  });

  it("travel in a scene's file without what they lent, and lend it again there", async () => {
    const { gm, t, hp, def } = await party();
    await gm.ack("token:add", { asset: image, name: "Ogre", x: 0, y: 0, sizeName: "Large", res: { [hp]: { v: 20, m: 30 }, [def]: { v: 12, m: null } } } as any);
    const map = (await gm.ask("room:join", { session_id: t }, "map:list") as any).active;
    const file = await gm.ack("map:export", { map }) as any, scene = file.scene;
    expect(scene.tokens[0]).toMatchObject({ sizeName: "Large", res: { [hp]: { v: 20, m: 30 }, [def]: { v: 12 } } });
    expect(scene.tokens[0].sizeGave).toBeUndefined();
    expect(await gm.ack("map:import", { scene })).toMatchObject({ ok: true });
    expect((await tokens(gm, t))[0]).toMatchObject({ size: 2, res: { [hp]: { v: 30, m: 40 }, [def]: { v: 11 } }, sizeGave: { [hp]: 10, [def]: -1 } });
  });
});
