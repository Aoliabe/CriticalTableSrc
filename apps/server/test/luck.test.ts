// Attacks made better or worse: by the roller, by what's on each target, by the attack's tags; targets that differ get dice of their own.
import { describe, expect, it } from "vitest";
import { Person, member, table, useServer, user } from "./support/server";

useServer();

const image = { assetId: "a".repeat(64), name: "orc.png", mime: "image/png", size: 1234 };
const tokens = async (p: Person, t: string) => (await p.ask("token:list", { session_id: t }, "token:all")).tokens as any[];
const hpOf = async (p: Person, t: string) => (await p.ask("resources:list", { session_id: t }, "resources:data")).resources[0].id as number;
async function put(p: Person, t: string, name: string, v: number, m: number, hp: number, hidden = false) {
  const before = new Set((await tokens(p, t)).map(x => x.id));
  expect(await p.ack("token:add", { asset: image, name })).toEqual({ ok: true });
  const tk = (await tokens(p, t)).find(x => !before.has(x.id));
  expect(await p.ack("token:update", { id: tk.id, patch: { res: { [hp]: { v, m } }, ...(hidden ? { hidden: true } : {}) } })).toEqual({ ok: true });
  return tk;
}
const hp = async (p: Person, t: string, id: string, res: number) => (await tokens(p, t)).find(x => x.id === id).res[res].v;

async function party() {
  const gm = await user("gm");
  const t = await table(gm);
  const ann = await member(gm, t, "player");
  for (const p of [gm, ann]) await p.enter(t);
  const res = await hpOf(gm, t);
  const orc = await put(gm, t, "Orc", 20, 20, res), ghost = await put(gm, t, "Ghost", 10, 10, res, true), nor = await put(ann, t, "Nortella", 5, 12, res);
  return { gm, ann, t, res, orc, ghost, nor };
}

const EFFECTS = [
  { name: "Blinded", mods: [{ rollable: "", luck: "better", at: true }] },
  { name: "Dodging", mods: [{ rollable: "", luck: "worse", at: true }] },
  { name: "Prone", mods: [{ rollable: "Melee", luck: "better", at: true }] },
];
const system = (rolls: object = {}) => ({ rolls: { count: 1, die: 20, way: "total", advantage: true, ...rolls }, targets: { players: "approve", defense: "HP", beats: "ge", margin: 0, tags: ["Melee", "Ranged"] } });
/** Orc with these effects, Nortella with none. */
async function setUp(names: string[], rolls: object = {}) {
  const p = await party();
  expect(await p.gm.ack("settings:set", { system: system(rolls), effects: { put: EFFECTS } })).toEqual({ ok: true });
  for (const name of names) expect(await p.gm.ack("effect:add", { id: p.orc.id, name, turns: 5 })).toEqual({ ok: true });
  const hit = async (attack: string, more: object = {}, targets = [p.orc.id, p.nor.id]) => {
    const said = p.gm.next("chat:message");
    expect(await p.ann.ack("chat:target", { way: "hurt", dice: "1", attack, targets, resources: [p.res], ...more })).toEqual({ ok: true });
    return (await said) as any;
  };
  return { ...p, hit };
}

describe("attacks made better or worse", () => {
  it("each target's own effects count: the others keep the plain dice", async () => {
    const { hit, orc, nor } = await setUp(["Blinded"]);
    const t = (await hit("1d20+3")).result.targeted;
    const all = [t.attack, ...(t.attack.others ?? [])];
    expect(all.map((x: any) => x.expression.replace(/\s/g, "")).sort()).toEqual(["1d20+3", "2d20kh1+3"]);
    const own = t.hits.find((h: any) => h.token === orc.id), other = t.hits.find((h: any) => h.token === nor.id);
    expect([own.net ?? t.attack.net, other.net ?? t.attack.net]).toEqual([1, 0]);
    const plain = all.find((x: any) => x.expression.startsWith("1d20")), best = all.find((x: any) => x.expression.startsWith("2d20"));
    expect(best.total).toBeGreaterThanOrEqual(plain.total);                            // the same first die, and one more
  });
  it("the roller's and the target's cancel out, or count, as the game says", async () => {
    const one = await setUp(["Blinded", "Dodging"]);
    expect((await one.hit("1d20+3", { luck: { better: 1, worse: 0 } }, [one.orc.id])).result.targeted.attack.expression.replace(/\s/g, "")).toBe("1d20+3");
    const two = await setUp(["Blinded", "Dodging"], { luck: "count" });
    expect((await two.hit("1d20+3", { luck: { better: 1, worse: 0 } }, [two.orc.id])).result.targeted.attack.expression.replace(/\s/g, "")).toBe("2d20kh1+3");
  });
  it("only attacks with the tag it names", async () => {
    const { hit, orc } = await setUp(["Prone"]);
    expect((await hit("1d20", { tags: ["Melee"] }, [orc.id])).result.targeted.attack.expression).toContain("2d20");
    expect((await hit("1d20", { tags: ["Ranged"] }, [orc.id])).result.targeted.attack.expression).toBe("1d20");
  });
  it("adds dice to a pool", async () => {
    const { hit, orc } = await setUp(["Blinded"], { way: "pool", die: 10, success: 8, luck: "count", luckDice: 2 });
    expect((await hit("4d10>=8", {}, [orc.id])).result.targeted.attack.expression.replace(/\s/g, "")).toBe("6d10>=8");
  });
  it("a mark: more damage to the marked target alone, and luck only for whoever put it on", async () => {
    const { hit, orc, nor, gm, res } = await setUp([]);
    expect(await gm.ack("settings:set", { effects: { put: [{ name: "Mark", mods: [{ rollable: "", value: 3, type: "Fire", at: true, mine: true }, { rollable: "", luck: "better", at: true, mine: true }] }] } })).toEqual({ ok: true });
    const cast = gm.next("chat:message");
    expect(await gm.ack("chat:target", { way: "effect", dice: "", noDamage: true, targets: [orc.id], resources: [res], roller: nor.id, effects: [{ name: "Mark", turns: 5 }] })).toEqual({ ok: true });
    await cast;
    const mine = (await hit("1d20+50", { roller: nor.id, more: [{ dice: "3", only: [orc.id, "gone"] }, { dice: "9", only: ["gone"] }] })).result.targeted;
    expect(mine.more).toMatchObject([{ total: 3, only: [orc.id] }]);
    expect(mine.more).toHaveLength(1);
    const exp = (id: string) => { const h = mine.hits.find((x: any) => x.token === id); return (h.net === undefined ? mine.attack : mine.attack.others.find((o: any) => o.net === h.net)).expression; };
    expect([exp(orc.id), exp(nor.id)].map(x => x.slice(0, 2))).toEqual(["2d", "1d"]);
    expect((await hit("1d20", {}, [orc.id])).result.targeted.attack.expression).toBe("1d20");
  });
  it("rolled again, it keeps each target's", async () => {
    const { hit, ann, orc, gm } = await setUp(["Blinded"]), m = await hit("1d20+3"), changed = gm.next("chat:changed");
    expect(await ann.ack("chat:reroll", { id: m.id })).toEqual({ ok: true });
    const t = ((await changed) as any).result.targeted, h = t.hits.find((x: any) => x.token === orc.id);
    expect([t.attack, ...(t.attack.others ?? [])].find((x: any) => x.net === (h.net ?? t.attack.net)).expression).toContain("2d20");
  });
});
