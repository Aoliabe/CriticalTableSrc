// Rolls on targets: damage and healing on targetable resources, hidden tokens kept from players, the master's approval and undo.
import { describe, expect, it } from "vitest";
import { Person, member, table, useServer, user } from "./support/server";
import { contest } from "../src/features/chat/targets.service";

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

describe("rolls on targets", () => {
  it("hurt and heal; players don't see hidden targets nor how much changed; the master undoes it", async () => {
    const { gm, ann, t, res, orc, ghost, nor } = await party();
    const toGm = gm.next("chat:message"), toAnn = ann.next("chat:message");
    expect(await gm.ack("chat:target", { way: "hurt", dice: "-1d2+2", targets: [orc.id, ghost.id], resources: [res], effects: [{ name: "Burning", turns: 2 }] })).toEqual({ ok: true });
    const m = await toGm, seen = await toAnn;
    expect(m.result.targeted).toMatchObject({ way: "hurt", applied: true });
    expect(m.result.targeted.hits.map((h: any) => h.delta)).toEqual([-m.result.total, -m.result.total]);
    expect(seen.result.targeted.hits).toEqual([{ token: orc.id, name: "Orc", res, resName: "HP" }]);
    expect(await hp(gm, t, orc.id, res)).toBe(20 - m.result.total);
    expect((await tokens(gm, t)).find(x => x.id === orc.id).effects.map((e: any) => e.name)).toEqual(["Burning"]);

    expect(await ann.ack("chat:apply", { id: m.id, on: false })).toMatchObject({ ok: false });
    const changed = ann.next("chat:changed");
    expect(await gm.ack("chat:apply", { id: m.id, on: false })).toEqual({ ok: true });
    expect((await changed).result.targeted.applied).toBe(false);
    expect(await hp(gm, t, orc.id, res)).toBe(20);
    expect(await hp(gm, t, ghost.id, res)).toBe(10);
    expect((await tokens(gm, t)).find(x => x.id === orc.id).effects ?? []).toEqual([]);

    expect(await ann.ack("chat:target", { way: "heal", dice: "+1d2+20", targets: [nor.id], resources: [res] })).toEqual({ ok: true });
    expect(await hp(gm, t, nor.id, res)).toBe(12);                                    // stops at the max
    expect(await ann.ack("chat:target", { way: "hurt", dice: "3", targets: [nor.id], resources: [res] })).toEqual({ ok: true });   // a flat number will do
    expect(await hp(gm, t, nor.id, res)).toBe(9);
    expect(await ann.ack("chat:target", { way: "hurt", dice: "1d2", targets: [ghost.id], resources: [res] })).toMatchObject({ ok: false });
  });

  it("waits for the master when the table says so", async () => {
    const { gm, ann, t, res, orc, nor } = await party();
    expect(await gm.ack("settings:set", { system: { targets: { players: "approve" } } })).toEqual({ ok: true });
    const said = gm.next("chat:message");
    expect(await ann.ack("chat:target", { way: "hurt", dice: "1d2+4", targets: [orc.id], resources: [res] })).toEqual({ ok: true });
    const m = await said;
    expect(m.result.targeted.applied).toBe(false);
    expect(await hp(gm, t, orc.id, res)).toBe(20);
    expect(await gm.ack("chat:apply", { id: m.id, on: true })).toEqual({ ok: true });
    expect(await hp(gm, t, orc.id, res)).toBe(20 - m.result.total);
    expect(await ann.ack("chat:target", { way: "hurt", dice: "1d2+2", targets: [nor.id], resources: [res] })).toEqual({ ok: true });
    expect(await hp(gm, t, nor.id, res)).toBeLessThanOrEqual(2);                                   // her own: at once
  });

  it("a waiting roll is rolled again by its roller or the master, each target compared again; an applied one isn't", async () => {
    const { gm, ann, t, res, orc } = await party();
    expect(await gm.ack("settings:set", { system: { targets: { players: "approve", defense: "HP", beats: "ge", margin: 10 } } })).toEqual({ ok: true });
    const said = gm.next("chat:message");
    expect(await ann.ack("chat:target", { way: "hurt", dice: "1d2+4", attack: "1d2", crit: { threat: 20, times: 3 }, targets: [orc.id], resources: [res] })).toEqual({ ok: true });
    const m = await said;
    expect(m.result.targeted).toMatchObject({ applied: false, hits: [{ outcome: "miss" }], attack: { crit: { threat: 20, times: 3 } } });
    let changed = gm.next("chat:changed");
    expect(await ann.ack("chat:reroll", { id: m.id })).toEqual({ ok: true });
    let c = await changed;
    expect(c.result.targeted).toMatchObject({ applied: false, again: 1, hits: [{ outcome: "miss" }] });
    expect(c.result.total).toBeGreaterThanOrEqual(5);
    changed = gm.next("chat:changed");
    expect(await gm.ack("chat:reroll", { id: m.id })).toEqual({ ok: true });
    expect((await changed).result.targeted.again).toBe(2);
    expect(await gm.ack("chat:apply", { id: m.id, on: true })).toEqual({ ok: true });
    expect(await ann.ack("chat:reroll", { id: m.id })).toMatchObject({ ok: false });             // applied: the master undoes it
    expect(await hp(gm, t, orc.id, res)).toBe(20);
  });

  it("an attack hits, misses or crits against each target's defense", async () => {
    const { gm, t, res, orc, ghost } = await party();
    expect(await gm.ack("settings:set", { system: { targets: { defense: "HP", beats: "ge", margin: 10 } } })).toEqual({ ok: true });
    let said = gm.next("chat:message");
    expect(await gm.ack("chat:target", { way: "hurt", dice: "1d2", attack: "1d2+20", targets: [orc.id, ghost.id], resources: [res] })).toEqual({ ok: true });
    const m = await said, d = m.result.total;
    expect(m.result.targeted.hits.map((h: any) => h.outcome)).toEqual(["hit", "crit"]);   // 21-22 against 20 and 10
    expect(await hp(gm, t, orc.id, res)).toBe(20 - d);
    expect(await hp(gm, t, ghost.id, res)).toBe(10 - 2 * d);
    said = gm.next("chat:message");
    expect(await gm.ack("chat:target", { way: "hurt", dice: "1d2", attack: "1d2", targets: [orc.id], resources: [res] })).toEqual({ ok: true });
    expect((await said).result.targeted.hits[0].outcome).toBe("miss");
    expect(await hp(gm, t, orc.id, res)).toBe(20 - d);
  });

  it("a critical multiplies extra damage, but not a part marked once (an effect's)", async () => {
    const { gm, t, res, ghost, orc } = await party();
    expect(await gm.ack("settings:set", { system: { targets: { elements: ["fire"], defense: "HP", beats: "ge", margin: 10,
      rules: [{ name: "Fire ward", kind: "resist", types: ["fire"], value: 50 }] } } })).toEqual({ ok: true });
    const hit = async (id: string, more: object) => {
      const said = gm.next("chat:message"), before = await hp(gm, t, id, res);
      expect(await gm.ack("chat:target", { way: "hurt", dice: "1", attack: "1d2+30", more: [{ dice: "2", kind: "fire", ...more }], targets: [id], resources: [res] })).toEqual({ ok: true });
      expect((await said).result.targeted.hits[0].outcome).toBe("crit");
      return before - await hp(gm, t, id, res);
    };
    expect(await hit(orc.id, {})).toBe(2 + 4);          // 5e: the fire is doubled too
    expect(await hit(orc.id, { once: true })).toBe(2 + 2);   // Tormenta20: it isn't
    expect(await gm.ack("chat:target", { way: "heal", dice: "", noDamage: true, targets: [ghost.id], resources: [res], effects: [{ name: "Fire ward", turns: null }] })).toEqual({ ok: true });
    expect(await hit(ghost.id, { once: true })).toBe(2 + 1);   // its fire ward halves only the fire
  });

  it("an attack is compared to the defense it picked; a target without it, to the table's first", async () => {
    const { gm, t, res, orc, ghost } = await party();
    const [hpRes] = (await gm.ask("resources:list", { session_id: t }, "resources:data")).resources;
    const seen = gm.next("resources:data");
    expect(await gm.ack("resources:save", { session_id: t, resources: [hpRes, { id: null, name: "Touch", color: "#000000", kind: "value" }] })).toEqual({ ok: true });
    const touch = (await seen).resources.find((r: any) => r.name === "Touch").id;
    expect(await gm.ack("token:update", { id: orc.id, patch: { res: { [res]: { v: 20, m: 20 }, [touch]: { v: 5, m: null } } } })).toEqual({ ok: true });
    expect(await gm.ack("settings:set", { system: { targets: { defense: ["HP", "Touch"], beats: "ge", margin: 0 } } })).toEqual({ ok: true });
    let said = gm.next("chat:message");
    expect(await gm.ack("chat:target", { way: "hurt", dice: "1", attack: "1d2+6", defense: "touch", targets: [orc.id, ghost.id], resources: [res] })).toEqual({ ok: true });
    let m = await said;
    expect(m.result.targeted.attack.defense).toBe("Touch");
    expect(m.result.targeted.hits).toMatchObject([{ outcome: "hit" }, { outcome: "miss", against: "HP" }]);   // 7-8 vs Touch 5; the ghost has none: HP 10
    expect(m.result.targeted.hits[0]).not.toHaveProperty("against");
    said = gm.next("chat:message");                                                       // none asked: the first
    expect(await gm.ack("chat:target", { way: "hurt", dice: "1", attack: "1d2+6", targets: [orc.id], resources: [res] })).toEqual({ ok: true });
    m = await said;
    expect(m.result.targeted.attack.defense).toBe("HP");
    expect(m.result.targeted.hits[0].outcome).toBe("miss");
  });

  it("an attack crits on its own threat, with its own multiplier, only when it hits", async () => {
    const { gm, t, res, orc } = await party();
    expect(await gm.ack("settings:set", { system: { targets: { defense: "HP", beats: "ge", margin: 0 } } })).toEqual({ ok: true });
    let said = gm.next("chat:message");
    expect(await gm.ack("chat:target", { way: "hurt", dice: "1d2", attack: "1d20+30", crit: { threat: 2, times: 3 }, targets: [orc.id], resources: [res] })).toEqual({ ok: true });
    const m = await said, d = m.result.total, attack = m.result.targeted.attack, natural = attack.total - 30;
    if (natural >= 2) {
      expect(attack.natural).toBe(natural);
      expect(m.result.targeted.hits[0]).toMatchObject({ outcome: "crit", times: 3 });
      expect(await hp(gm, t, orc.id, res)).toBe(20 - 3 * d);
    } else {
      expect(attack.natural).toBeUndefined();
      expect(m.result.targeted.hits[0].outcome).toBe("hit");
    }
    said = gm.next("chat:message");                                                    // a miss is never a critical
    expect(await gm.ack("chat:target", { way: "hurt", dice: "1d2", attack: "1d20-30", crit: { threat: 2, times: 3 }, targets: [orc.id], resources: [res] })).toEqual({ ok: true });
    expect((await said).result.targeted.hits[0].outcome).toBe("miss");
    said = gm.next("chat:message");                                                    // without one asked: the system's (here none)
    expect(await gm.ack("chat:target", { way: "hurt", dice: "1d2", attack: "1d20+30", targets: [orc.id], resources: [res] })).toEqual({ ok: true });
    expect((await said).result.targeted.hits[0].outcome).toBe("hit");
  });

  it("an attack with no targets rolls its test and damage, crits on its own, changes nothing; anything else needs a target", async () => {
    const { gm, ann, t, res, orc } = await party();
    let said = gm.next("chat:message");
    expect(await ann.ack("chat:target", { way: "hurt", dice: "1", attack: "1d20+5", crit: { threat: 1, times: 3, dice: "7" }, targets: [], resources: [] })).toEqual({ ok: true });
    const m = await said, attack = m.result.targeted.attack;
    expect(m.result.targeted).toMatchObject({ hits: [], amount: 1 });
    if (attack.total === 6) expect(attack.outcome).toBeUndefined();            // a natural 1: under the threat, and with no defense nothing says it misses
    else {
      expect(attack).toMatchObject({ outcome: "crit", times: 3, natural: attack.total - 5 });
      expect(m.result.targeted.critical).toMatchObject({ total: 7 });
    }
    said = gm.next("chat:message");                                                    // a plain one: no outcome
    expect(await ann.ack("chat:target", { way: "hurt", dice: "1", attack: "1d20+5", targets: [] })).toEqual({ ok: true });
    expect((await said).result.targeted.attack.outcome ?? "hit").not.toBe("crit");
    expect(await hp(gm, t, orc.id, res)).toBe(20);
    expect(await ann.ack("chat:target", { way: "hurt", dice: "1", targets: [], resources: [res] })).toMatchObject({ ok: false, error: "Pick a target first" });
    expect(await ann.ack("chat:target", { way: "heal", dice: "1", attack: "1d20", targets: [], resources: [res] })).toMatchObject({ ok: false, error: "Pick a target first" });
    expect(await ann.ack("chat:target", { way: "hurt", dice: "1", attack: "1d20", vs: ["Luta"], targets: [], resources: [res] })).toMatchObject({ ok: false, error: "Pick a target first" });
  });

  it("a critical with its own damage takes that, not the damage multiplied; a hit takes the damage", async () => {
    const { gm, t, res, orc, ghost } = await party();
    expect(await gm.ack("settings:set", { system: { targets: { defense: "HP", beats: "ge", margin: 10 } } })).toEqual({ ok: true });
    const said = gm.next("chat:message");
    expect(await gm.ack("chat:target", { way: "hurt", dice: "1", attack: "1d2+20", crit: { threat: 20, times: 3, dice: "5" }, targets: [orc.id, ghost.id], resources: [res] })).toEqual({ ok: true });
    const m = await said;
    expect(m.result.targeted.hits.map((h: any) => h.outcome)).toEqual(["hit", "crit"]);    // the ghost is beaten by 10
    expect(m.result.targeted.critical).toMatchObject({ total: 5 });
    expect(m.result.targeted.attack.parts).toMatchObject([{ kind: "dice", sides: 2 }, { kind: "number", value: 20 }]);
    expect(m.result.targeted.critical.parts).toEqual([{ kind: "number", sign: 1, value: 5 }]);
    expect(await hp(gm, t, orc.id, res)).toBe(19);
    expect(await hp(gm, t, ghost.id, res)).toBe(5);                                     // 5, not 1 × 3
  });

  it("a critical's own effect and damage type reach only those it crits; taken back with the rest", async () => {
    const { gm, t, res, orc, ghost } = await party();
    const rules = [{ name: "", kind: "resist", types: ["necrotic"], value: 50 }];
    expect(await gm.ack("settings:set", { system: { targets: { defense: "HP", beats: "ge", margin: 10, types: ["slashing", "necrotic"], rules } } })).toEqual({ ok: true });
    const on = async (id: string) => (await tokens(gm, t)).find((x: any) => x.id === id).effects.map((e: any) => e.name);
    const said = gm.next("chat:message");
    expect(await gm.ack("chat:target", { way: "hurt", dice: "4", type: "slashing", attack: "1d2+20", crit: { threat: 20, times: 2, dice: "6", type: "Necrotic" }, targets: [orc.id, ghost.id], resources: [res],
      effects: [{ name: "Prone", turns: null }, { name: "Bleeding", turns: null, crit: true }] })).toEqual({ ok: true });
    const m = await said;
    expect(m.result.targeted.hits.map((h: any) => h.outcome)).toEqual(["hit", "crit"]);
    expect([await hp(gm, t, orc.id, res), await hp(gm, t, ghost.id, res)]).toEqual([16, 7]);    // 4 slashing; 6 necrotic, halved
    expect([await on(orc.id), await on(ghost.id)]).toEqual([["Prone"], ["Prone", "Bleeding"]]);
    expect(await gm.ack("chat:apply", { id: m.id, on: false })).toEqual({ ok: true });
    expect([await hp(gm, t, orc.id, res), await hp(gm, t, ghost.id, res)]).toEqual([20, 10]);
    expect([await on(orc.id), await on(ghost.id)]).toEqual([[], []]);
  });

  it("a roll that can't crit puts no critical's effect, and an unknown type on a critical is dropped", async () => {
    const { gm, t, res, orc, ghost } = await party();
    expect(await gm.ack("settings:set", { system: { targets: { defense: "HP", beats: "ge", margin: 10, types: ["slashing"] } } })).toEqual({ ok: true });
    const names = async (id: string) => (await tokens(gm, t)).find((x: any) => x.id === id).effects.map((e: any) => e.name);
    expect(await gm.ack("chat:target", { way: "hurt", dice: "1", targets: [orc.id], resources: [res], effects: [{ name: "Prone", turns: null }, { name: "Bleeding", turns: null, crit: true }] })).toEqual({ ok: true });
    expect(await names(orc.id)).toEqual(["Prone"]);
    const said = gm.next("chat:message");
    expect(await gm.ack("chat:target", { way: "hurt", dice: "1", type: "slashing", attack: "1d2+20", crit: { threat: 20, times: 2, type: "gibberish" }, targets: [ghost.id], resources: [res] })).toEqual({ ok: true });
    expect((await said).result.targeted.attack.crit.type).toBeUndefined();
  });

  it("tokens follow the rules of the effects they have; the roller may multiply a target's share", async () => {
    const { gm, t, res, orc, ghost } = await party();
    const rules = [{ name: "Fire ward", kind: "resist", types: ["cold", "fire"], value: 50 }, { name: "Stone", kind: "reduce", types: [], value: 3 }];
    expect(await gm.ack("settings:set", { system: { targets: { types: ["slashing"], elements: ["fire"], rules } } })).toEqual({ ok: true });
    expect(await gm.ack("chat:target", { way: "hurt", dice: "1d2", targets: [orc.id], resources: [res], effects: [{ name: "Fire ward", turns: null }, { name: "Stone", turns: null }] })).toEqual({ ok: true });
    const before = await hp(gm, t, orc.id, res);
    expect(await gm.ack("chat:target", { way: "hurt", dice: "1d2+10", type: "slashing", element: "fire", targets: [orc.id, ghost.id], resources: [res], saved: [ghost.id] })).toEqual({ ok: true });
    expect(await hp(gm, t, orc.id, res)).toBe(before - 4);                              // (11 or 12 − 3) × ½
    expect([4, 5]).toContain(await hp(gm, t, ghost.id, res));                    // saved: half of 11 or 12
  });

  it("a silver bullet wakes the weakness, and an attack ignores some of the reduction", async () => {
    const { gm, t, res, orc } = await party();
    const rules = [{ name: "", kind: "weak", types: ["silver"], value: 3 }, { name: "", kind: "reduce", types: [], value: 5 }];
    expect(await gm.ack("settings:set", { system: { targets: { types: ["piercing"], tags: ["silver"], rules } } })).toEqual({ ok: true });
    const hurt = async (more: object) => {
      const was = await hp(gm, t, orc.id, res), said = gm.next("chat:message");
      expect(await gm.ack("chat:target", { way: "hurt", dice: "+6", type: "piercing", targets: [orc.id], resources: [res], ...more })).toEqual({ ok: true });
      return [was - await hp(gm, t, orc.id, res), (await said).result.targeted.pierce];
    };
    expect(await hurt({})).toEqual([1, undefined]);
    expect(await hurt({ tags: ["silver"] })).toEqual([4, undefined]);
    expect(await hurt({ pierce: 2 })).toEqual([3, 2]);
    expect(await hurt({ tags: ["silver"], pierce: 999 })).toEqual([9, 999]);
  });

  it("the type's damage and the element's are rolled apart, each with its own rules", async () => {
    const { gm, t, res, orc } = await party();
    const rules = [{ name: "Fire ward", kind: "resist", type: "fire", value: 50 }];
    expect(await gm.ack("settings:set", { system: { targets: { types: ["slashing"], elements: ["fire"], rules } } })).toEqual({ ok: true });
    expect(await gm.ack("chat:target", { way: "hurt", dice: "1d2", targets: [orc.id], resources: [res], effects: [{ name: "Fire ward", turns: null }] })).toEqual({ ok: true });
    const before = await hp(gm, t, orc.id, res);
    expect(await gm.ack("chat:target", { way: "hurt", dice: "1d2+5", second: "1d2+5", type: "slashing", element: "fire", targets: [orc.id], resources: [res] })).toEqual({ ok: true });
    expect([before - 9, before - 10]).toContain(await hp(gm, t, orc.id, res));          // 6-7 slashing + half of 6-7 fire
  });

  it("damage in several parts, each its own type or element; or no damage, only effects", async () => {
    const { gm, t, res, orc } = await party();
    const rules = [{ name: "Fire ward", kind: "resist", types: ["fire"], value: 50 }];
    expect(await gm.ack("settings:set", { system: { targets: { types: ["slashing"], elements: ["fire", "cold"], rules } } })).toEqual({ ok: true });
    expect(await gm.ack("chat:target", { way: "hurt", dice: "1d2", targets: [orc.id], resources: [res], effects: [{ name: "Fire ward", turns: null }] })).toEqual({ ok: true });
    const before = await hp(gm, t, orc.id, res);
    expect(await gm.ack("chat:target", { way: "hurt", dice: "1d2+5", type: "slashing", more: [{ dice: "1d2+5", kind: "fire" }, { dice: "1d2+1", kind: "cold" }],
      targets: [orc.id], resources: [res] })).toEqual({ ok: true });
    expect(before - await hp(gm, t, orc.id, res)).toBeGreaterThanOrEqual(6 + 3 + 2);   // 6-7 slashing + half of 6-7 fire + 2-3 cold
    expect(before - await hp(gm, t, orc.id, res)).toBeLessThanOrEqual(7 + 3 + 3);
    const now = await hp(gm, t, orc.id, res);
    expect(await gm.ack("chat:target", { way: "hurt", dice: "", noDamage: true, targets: [orc.id], resources: [res], effects: [{ name: "Net", turns: 2 }] })).toEqual({ ok: true });
    expect(await hp(gm, t, orc.id, res)).toBe(now);
    expect((await tokens(gm, t)).find(x => x.id === orc.id).effects?.map((e: any) => e.name)).toContain("Net");
    // a heal with no healing: only the aura
    expect(await gm.ack("chat:target", { way: "heal", dice: "", noDamage: true, targets: [orc.id], resources: [res], effects: [{ name: "Aura", turns: 1 }] })).toEqual({ ok: true });
    expect(await hp(gm, t, orc.id, res)).toBe(now);
    expect((await tokens(gm, t)).find(x => x.id === orc.id).effects?.map((e: any) => e.name)).toContain("Aura");
  });

  it("the master says what a save does to damage and to effects", async () => {
    const { gm, t, res, orc, ghost } = await party();
    const effectsOf = async (id: string) => (await tokens(gm, t)).find(x => x.id === id).effects?.map((e: any) => [e.name, e.turns]) ?? [];
    const burn = { way: "hurt", dice: "1d2+10", targets: [orc.id, ghost.id], resources: [res], saved: [ghost.id], effects: [{ name: "Burning", turns: 3 }] };
    expect(await gm.ack("chat:target", burn)).toEqual({ ok: true });
    expect(await effectsOf(ghost.id)).toEqual([]);                                      // default: no effects
    expect(await gm.ack("settings:set", { system: { targets: { save: "full", saveEffects: "half" } } })).toEqual({ ok: true });
    expect(await gm.ack("chat:target", { ...burn, targets: [ghost.id] })).toEqual({ ok: true });
    expect(await effectsOf(ghost.id)).toEqual([["Burning", 2]]);
    expect(await hp(gm, t, ghost.id, res)).toBeLessThanOrEqual(-6);                     // 10, half of 11-12, then all of it
  });

  it("a save the targets roll: the roll waits for them, then goes on by itself; each rolls only for their own", async () => {
    const { gm, ann, t, res, orc, nor } = await party();
    const effectsOf = async (id: string) => (await tokens(gm, t)).find(x => x.id === id).effects?.map((e: any) => e.name) ?? [];
    const fire = { way: "hurt", dice: "1d2+10", targets: [orc.id, nor.id], resources: [res], effects: [{ name: "Burning", turns: 3 }], save: { name: "Reflexos", dc: 10, onSuccess: "half" } };
    let said = gm.next("chat:message");
    expect(await gm.ack("chat:target", { ...fire, effects: [] })).toEqual({ ok: true });
    expect((await said).result.targeted.save).toBeUndefined();                          // ticked by hand: it goes on at once
    expect(await gm.ack("settings:set", { system: { targets: { saveBy: "targets" } } })).toEqual({ ok: true });
    const before = { orc: await hp(gm, t, orc.id, res), nor: await hp(gm, t, nor.id, res) };
    said = gm.next("chat:message");
    expect(await gm.ack("chat:target", fire)).toEqual({ ok: true });
    const m = await said, d = m.result.total;
    expect(m.result.targeted).toMatchObject({ applied: false, save: { name: "Reflexos", dc: 10, onSuccess: "half", ask: [orc.id, nor.id], auto: true } });
    expect(await hp(gm, t, orc.id, res)).toBe(before.orc);

    expect(await ann.ack("chat:save", { id: m.id, token: orc.id, dice: "1d20+30" })).toMatchObject({ ok: false });   // not hers
    let changed = gm.next("chat:changed");
    expect(await ann.ack("chat:save", { id: m.id, token: nor.id, dice: "1d2+20" })).toEqual({ ok: true });
    let c = (await changed).result.targeted;
    expect(c.applied).toBe(false);
    expect(c.save.ask).toEqual([orc.id]);
    expect(c.hits.find((h: any) => h.token === nor.id)).toMatchObject({ saved: true, rolled: { expression: "1d2+20", parts: [{ kind: "dice", sides: 2 }, { kind: "number", value: 20 }] } });
    expect(await ann.ack("chat:save", { id: m.id, token: nor.id, dice: "1d2+20" })).toMatchObject({ ok: false });    // once

    changed = gm.next("chat:changed");
    expect(await gm.ack("chat:save", { id: m.id, token: orc.id, dice: "1d2" })).toEqual({ ok: true });              // 1-2: under 10
    c = (await changed).result.targeted;
    expect(c).toMatchObject({ applied: true, save: { ask: [] } });
    expect(c.hits.find((h: any) => h.token === orc.id).saved).toBeUndefined();
    expect(await hp(gm, t, orc.id, res)).toBe(before.orc - d);
    expect(await hp(gm, t, nor.id, res)).toBe(before.nor - Math.floor(d / 2));        // half, as the roll's save says
    expect(await effectsOf(nor.id)).not.toContain("Burning");
    expect(await effectsOf(orc.id)).toContain("Burning");
  });

  it("a save's outcome from a list: what's left of the damage as a formula, which effects stay", async () => {
    const { gm, ann, t, res, nor } = await party();
    const effectsOf = async (id: string) => (await tokens(gm, t)).find(x => x.id === id).effects?.map((e: any) => [e.name, e.turns]) ?? [];
    expect(await gm.ack("settings:set", { system: { targets: { saveBy: "targets" } } })).toEqual({ ok: true });
    const before = await hp(gm, t, nor.id, res), said = gm.next("chat:message");
    expect(await gm.ack("chat:target", { way: "hurt", dice: "30", targets: [nor.id], resources: [res], effects: [{ name: "Burning", turns: 4 }],
      save: { name: "Reflexos", dc: 10, outcome: "Um terço", left: "%Dano/3", effects: "half" } })).toEqual({ ok: true });
    const m = await said;
    expect(m.result.targeted.save).toMatchObject({ outcome: "Um terço", left: "%Dano/3", effects: "half" });
    expect(await ann.ack("chat:save", { id: m.id, token: nor.id, dice: "1d2+20" })).toEqual({ ok: true });
    expect(await hp(gm, t, nor.id, res)).toBe(before - 10);
    expect(await effectsOf(nor.id)).toEqual([["Burning", 2]]);
  });

  it("an opposed roll (a maneuver): each target rolls against the test, the roll goes on those it beats once all have", async () => {
    const { gm, ann, t, res, orc, nor } = await party();
    const effectsOf = async (id: string) => (await tokens(gm, t)).find(x => x.id === id).effects?.map((e: any) => e.name) ?? [];
    const before = { orc: await hp(gm, t, orc.id, res), nor: await hp(gm, t, nor.id, res) };
    expect(await gm.ack("chat:target", { way: "hurt", dice: "1d2", targets: [orc.id], resources: [res], vs: ["Luta"] })).toMatchObject({ ok: false });   // no test
    const said = gm.next("chat:message");
    expect(await gm.ack("chat:target", { way: "hurt", dice: "1d2+1", attack: "1d2+9", vs: ["Luta", "Atletismo", "luta"], targets: [orc.id, nor.id], resources: [res], effects: [{ name: "Prone", turns: 1 }], save: { name: "Reflexos", dc: 10 } })).toEqual({ ok: true });
    const m = await said, d = m.result.total;
    expect(m.result.targeted).toMatchObject({ applied: false, vs: { names: ["Luta", "Atletismo"], ask: [orc.id, nor.id], auto: true } });
    expect(m.result.targeted.save).toBeUndefined();
    expect(m.result.targeted.hits.every((h: any) => h.outcome === undefined)).toBe(true);

    expect(await ann.ack("chat:oppose", { id: m.id, token: orc.id, dice: "1d2+30" })).toMatchObject({ ok: false });   // not hers
    let changed = gm.next("chat:changed");
    expect(await ann.ack("chat:oppose", { id: m.id, token: nor.id, dice: "1d2+20", name: "Atletismo" })).toEqual({ ok: true });
    let c = (await changed).result.targeted;
    expect(c).toMatchObject({ applied: false, vs: { ask: [orc.id] } });
    expect(c.hits.find((h: any) => h.token === nor.id)).toMatchObject({ outcome: "miss", opposed: { expression: "1d2+20", name: "Atletismo", parts: [{ kind: "dice", sides: 2 }, { kind: "number", value: 20 }] } });

    changed = gm.next("chat:changed");
    expect(await gm.ack("chat:oppose", { id: m.id, token: orc.id, dice: "1d2" })).toEqual({ ok: true });
    c = (await changed).result.targeted;
    expect(c).toMatchObject({ applied: true, vs: { ask: [] } });
    expect(c.hits.find((h: any) => h.token === orc.id)).toMatchObject({ outcome: "hit", opposed: { expression: "1d2" } });
    expect(await hp(gm, t, orc.id, res)).toBe(before.orc - d);
    expect(await hp(gm, t, nor.id, res)).toBe(before.nor);
    expect(await effectsOf(orc.id)).toContain("Prone");
    expect(await effectsOf(nor.id)).not.toContain("Prone");
  });

  it("an opposed roll's tie goes as the table says: the higher bonus, the roller, the target, or rolled again", () => {
    const mine = { expression: "1d20+5", total: 15 }, theirs = { expression: "1d20+3", total: 15 };
    expect(contest(mine, theirs, "bonus")).toEqual({ won: true, theirs: 15 });
    expect(contest(theirs, mine, "bonus")).toEqual({ won: false, theirs: 15 });
    expect(contest(mine, theirs, "roller").won).toBe(true);
    expect(contest(mine, theirs, "target").won).toBe(false);
    const rolls = [12, 12, 14, 9];                      // a tie again, then the roller 14 against 9
    expect(contest(mine, theirs, "again", () => rolls.shift()!)).toEqual({ won: true, theirs: 9, mine: 14, ties: 2 });
    const even = { expression: "2d10+5", total: 15 };   // the same bonus: rolled again
    expect(contest(mine, even, "bonus", e => (e === mine.expression ? 8 : 6))).toEqual({ won: true, theirs: 6, mine: 8, ties: 1 });
    expect(contest(mine, even, "again", () => 10)).toMatchObject({ won: false, ties: 20 });   // never settled: the target keeps it
    expect(contest({ expression: "1d20", total: 18 }, theirs, "target").won).toBe(true);       // no tie
  });

  it("an opposed roll's tie with a plain number: it stays as it is, and its bonus is only what was added to it", () => {
    const rolled = { expression: "1d20+5", total: 25 }, flat = { expression: "25", total: 25 }, ten = { expression: "10+15", total: 25 };
    expect(contest(rolled, flat, "bonus").won).toBe(true);
    expect(contest(flat, rolled, "bonus").won).toBe(false);
    expect(contest(rolled, ten, "bonus").won).toBe(false);
    expect(contest(flat, flat, "again")).toEqual({ won: false, theirs: 25 });                   // nothing to roll again
    expect(contest({ expression: "1d2+30", total: 25 }, flat, "again")).toMatchObject({ won: true, theirs: 25, ties: 1 });
  });

  /** A table whose rolls ask for tests: `ask` a roll on the orc (20 HP, its defense), `answer` for it. */
  async function testing() {
    const { gm, res, orc } = await party();
    expect(await gm.ack("settings:set", { system: { rolls: { advantage: true }, targets: { defense: "HP", saveBy: "targets" } } })).toEqual({ ok: true });
    const ask = async (raw: object) => {
      expect(await gm.ack("token:update", { id: orc.id, patch: { res: { [res]: { v: 20, m: 20 } } } })).toEqual({ ok: true });
      const said = gm.next("chat:message");
      expect(await gm.ack("chat:target", { way: "hurt", dice: "1", targets: [orc.id], resources: [res], ...raw })).toEqual({ ok: true });
      return said as Promise<any>;
    };
    const answer = async (event: "chat:save" | "chat:oppose", id: number, dice: string) => {
      const changed = gm.next("chat:changed");
      expect(await gm.ack(event, { id, token: orc.id, dice })).toEqual({ ok: true });
      return (await changed as any).result.targeted.hits[0];
    };
    return { gm, res, orc, ask, answer };
  }

  it("a plain number is an attack's result where the higher total wins; +7 still rolls", async () => {
    const { ask } = await testing(), crit = { threat: 2, times: 2 };
    // no die shows a 20 (nor a 1), and better or worse changes nothing
    const hit = (await ask({ attack: "10+10", crit, luck: { better: 1, worse: 0 } })).result.targeted;
    expect(hit).toMatchObject({ attack: { expression: "10+10", total: 20 }, hits: [{ outcome: "hit" }] });
    expect(hit.attack.natural).toBeUndefined();
    expect((await ask({ attack: "19" })).result.targeted).toMatchObject({ attack: { total: 19 }, hits: [{ outcome: "miss" }] });
    expect((await ask({ attack: "+7" })).result.targeted.attack.expression).toBe("1d20+7");
  });

  it("a plain number is a save's result", async () => {
    const { ask, answer } = await testing(), save = { name: "Will", dc: 15 };
    expect(await answer("chat:save", (await ask({ save })).id, "15")).toMatchObject({ saved: true, rolled: { expression: "15", total: 15 } });
    expect((await answer("chat:save", (await ask({ save })).id, "14")).saved).toBeUndefined();
    expect((await answer("chat:save", (await ask({ save })).id, "+3")).rolled.expression).toBe("1d20+3");
  });

  it("a plain number is an opposed test's result, on either side", async () => {
    const { ask, answer } = await testing();
    expect(await answer("chat:oppose", (await ask({ attack: "25", vs: ["Luta"] })).id, "24")).toMatchObject({ outcome: "hit", opposed: { total: 24 } });
  });

  it("a plain number isn't a result in the chat itself, in a pool nor under a number", async () => {
    const { gm, res, orc } = await testing();
    // a save no roll asked for; in the chat itself, dice are still needed
    expect(await gm.ack("chat:send", { text: "/r 25 Will" })).toMatchObject({ ok: false });
    expect(await gm.ack("chat:send", { text: "/r 25 Will", flat: true })).toEqual({ ok: true });
    // a pool, or under a number: a number there isn't a result
    for (const rolls of [{ way: "pool", die: 10, success: 8 }, { way: "under", count: 1, die: 100 }]) {
      expect(await gm.ack("settings:set", { system: { rolls } })).toEqual({ ok: true });
      expect(await gm.ack("chat:target", { way: "hurt", dice: "1", attack: "25", targets: [orc.id], resources: [res] })).toMatchObject({ ok: false });
    }
  });

  it("an opposed roll of pools goes to more successes; under a number, to who makes it by more", () => {
    const three = { expression: "6d10>=8", total: 3 }, two = { expression: "9d10>=8", total: 2 }, none = { expression: "4d10>=8", total: 0 };
    expect(contest(three, two, "target").won).toBe(true);
    expect(contest(none, none, "roller").won).toBe(false);                                      // no success wins nothing
    expect(contest(three, { ...two, total: 3 }, "bonus").won).toBe(false);                      // a tie: the bigger pool
    const by15 = { expression: "1d100<=45", total: 30 }, by10 = { expression: "1d100<=70", total: 60 }, failed = { expression: "1d100<=20", total: 21 };
    expect(contest(by15, by10, "target").won).toBe(true);
    expect(contest(by10, by15, "roller").won).toBe(false);
    expect(contest(by10, failed, "target").won).toBe(true);
    expect(contest(failed, failed, "roller").won).toBe(false);
    expect(contest(by15, { ...by10, total: 55 }, "bonus").won).toBe(false);                     // both by 15: the higher number
  });

  /** An attack for 1 of damage on a token, and what came of it. */
  const attacks = (gm: Person, t: string, id: string, res: number) => async (attack: string, more: object = {}) => {
    const said = gm.next("chat:message"), before = await hp(gm, t, id, res);
    expect(await gm.ack("chat:target", { way: "hurt", dice: "1", attack, targets: [id], resources: [res], ...more })).toEqual({ ok: true });
    const m = await said, lost = before - (await hp(gm, t, id, res));
    return { m, lost, hit: m.result.targeted.hits[0] };
  };

  it("a dice pool's attack hits with successes enough for the defense, or with one when there's none", async () => {
    const { gm, t, res, orc } = await party();
    const rolls = { way: "pool", die: 10, success: 8 };
    expect(await gm.ack("settings:set", { system: { rolls, targets: { elements: ["fire"], defense: "HP", beats: "ge", margin: 0 } } })).toEqual({ ok: true });
    const hit = attacks(gm, t, orc.id, res), fire = { more: [{ dice: "2", kind: "fire", once: true }] };
    expect(await hit("60d10>=1", fire)).toMatchObject({ lost: 3, hit: { outcome: "hit" } });    // 60 against 20, its extra damage too
    expect(await hit("16d10>=1", fire)).toMatchObject({ lost: 0, hit: { outcome: "miss" } });   // 16 against 17
    expect(await hit("17d10>=1")).toMatchObject({ lost: 1, hit: { outcome: "hit" } });
    expect(await hit("1d10+60")).toMatchObject({ lost: 1, hit: { outcome: "hit" } });           // dice and numbers still go by their total
    expect(await gm.ack("chat:target", { way: "hurt", dice: "1", attack: "1d10<=5", targets: [orc.id], resources: [res] })).toMatchObject({ ok: false });
  });

  it("with no defense to beat, one success hits", async () => {
    const { gm, t, res, orc } = await party();
    const hit = attacks(gm, t, orc.id, res);
    expect(await gm.ack("settings:set", { system: { rolls: { way: "pool", die: 10, success: 8 }, targets: { defense: "" } } })).toEqual({ ok: true });
    expect(await hit("1d10>=1")).toMatchObject({ lost: 1, hit: { outcome: "hit" } });
    expect(await hit("1d10>=11")).toMatchObject({ lost: 0, hit: { outcome: "miss" } });
  });

  it("an attack rolled under a number hits when it's made, whatever the defense; its critical counts", async () => {
    const { gm, t, res, orc } = await party();
    expect(await gm.ack("settings:set", { system: { rolls: { way: "under", count: 1, die: 100 }, criticals: { missOn1: false, hitOnBest: false }, targets: { defense: "HP", beats: "ge", margin: 0 } } })).toEqual({ ok: true });
    const hit = attacks(gm, t, orc.id, res);
    const made = await hit("1d100<=100", { crit: { threat: 1, times: 2 } });
    expect(["hit", "crit"]).toContain(made.hit.outcome);
    expect(await hit("1d100<=0")).toMatchObject({ lost: 0, hit: { outcome: "miss" } });
    expect(await hit("1d100<=100", { crit: { threat: 99, times: 3 } })).toMatchObject({ hit: { outcome: expect.stringMatching(/hit|crit/) } });
    expect(await gm.ack("chat:target", { way: "hurt", dice: "1", attack: "5d100>=8", targets: [orc.id], resources: [res] })).toMatchObject({ ok: false });
    // with no targets: what its own number made of it
    const said = gm.next("chat:message");
    expect(await gm.ack("chat:target", { way: "hurt", dice: "1", attack: "1d100<=0", targets: [], resources: [res] })).toEqual({ ok: true });
    expect((await said).result.targeted.attack.outcome).toBe("miss");
  });

  it("a pool's or a roll-under attack that waits is rolled again the same way, and its opposed roll answered the same way", async () => {
    const { gm, ann, t, res, orc, nor } = await party();
    for (const [rolls, sure, never, other] of [
      [{ way: "pool", die: 10, success: 8 }, "30d10>=1", "1d10>=11", "1d10+3"], [{ way: "under", count: 1, die: 100 }, "1d100<=100", "1d100<=0", "1d100"]] as const) {
      expect(await gm.ack("settings:set", { system: { rolls, criticals: { missOn1: false, hitOnBest: false }, targets: { defense: "HP", players: "approve" } } })).toEqual({ ok: true });
      const ask = async (raw: object) => {
        const said = gm.next("chat:message");
        expect(await ann.ack("chat:target", { way: "hurt", dice: "1", targets: [orc.id], resources: [res], roller: nor.id, ...raw })).toEqual({ ok: true });
        return said;
      };
      const m = await ask({ attack: never });
      expect(m.result.targeted.hits[0].outcome).toBe("miss");
      const again = gm.next("chat:changed");
      expect(await ann.ack("chat:reroll", { id: m.id })).toEqual({ ok: true });
      expect((await again).result.targeted).toMatchObject({ again: 1, hits: [{ outcome: "miss" }], attack: { expression: never } });
      const v = await ask({ attack: sure, vs: ["Dodge"] });
      expect(await gm.ack("chat:oppose", { id: v.id, token: orc.id, dice: other })).toMatchObject({ ok: false });
      const answered = gm.next("chat:changed");
      expect(await gm.ack("chat:oppose", { id: v.id, token: orc.id, dice: never })).toEqual({ ok: true });
      expect((await answered).result.targeted.hits[0]).toMatchObject({ outcome: "hit", opposed: { expression: never } });
    }
  });

  it("damage becomes marks past the master's thresholds", async () => {
    const { gm, t, res, orc } = await party();
    const marks = { steps: [{ at: "5", n: 2 }, { at: "HP", n: 3 }], below: 1, every: 0 };
    expect(await gm.ack("settings:set", { system: { targets: { marks, soak: ["HP"] } } })).toEqual({ ok: true });
    expect(await gm.ack("chat:target", { way: "hurt", dice: "1d2+10", targets: [orc.id], resources: [res] })).toEqual({ ok: true });
    expect(await hp(gm, t, orc.id, res)).toBe(18);                                       // 11-12: past 5, under HP 20
    expect(await gm.ack("chat:target", { way: "hurt", dice: "1d2", targets: [orc.id], resources: [res] })).toEqual({ ok: true });
    expect(await hp(gm, t, orc.id, res)).toBe(17);                                       // under the first: 1
  });

  it("armor drops a step: at once for monsters, when asked for players' tokens", async () => {
    const { gm, ann, t, res, orc, nor } = await party();
    const now = (await gm.ask("resources:list", { session_id: t }, "resources:data")).resources;
    expect(await gm.ack("resources:save", { session_id: t, resources: [...now, { id: null, name: "Armor", color: "red", kind: "value" }] })).toEqual({ ok: true });
    const armor = (await gm.ask("resources:list", { session_id: t }, "resources:data")).resources.find((r: any) => r.name === "Armor").id;
    for (const [tk, p, v] of [[orc, gm, 20], [nor, ann, 5]] as const)
      expect(await p.ack("token:update", { id: tk.id, patch: { res: { [res]: { v, m: 20 }, [armor]: { v: 2, m: 2 } } } })).toEqual({ ok: true });
    const marks = { steps: [{ at: "5", n: 2 }, { at: "10", n: 3 }], below: 1, every: 0 };
    expect(await gm.ack("settings:set", { system: { targets: { marks, armorDoes: "step", armor: "Armor", armorPc: "ask", armorNpc: "auto" } } })).toEqual({ ok: true });
    const armorOf = async (id: string) => (await tokens(gm, t)).find(x => x.id === id).res[armor].v;
    expect(await gm.ack("chat:target", { way: "hurt", dice: "1d2+10", targets: [orc.id], resources: [res] })).toEqual({ ok: true });
    expect([await hp(gm, t, orc.id, res), await armorOf(orc.id)]).toEqual([18, 1]);       // 3 marks, armor: 2
    const said = gm.next("chat:message");
    expect(await gm.ack("chat:target", { way: "hurt", dice: "1d2+10", targets: [nor.id], resources: [res] })).toEqual({ ok: true });
    const m = await said;
    expect(m.result.targeted.hits[0].armor).toBe("can");
    expect([await hp(gm, t, nor.id, res), await armorOf(nor.id)]).toEqual([2, 2]);
    expect(await gm.ack("chat:armor", { id: m.id, token: orc.id })).toMatchObject({ ok: false });
    const changed = gm.next("chat:changed");
    expect(await ann.ack("chat:armor", { id: m.id, token: nor.id })).toEqual({ ok: true });
    expect((await changed).result.targeted).toMatchObject({ armored: [nor.id], hits: [{ armor: "used", delta: -2 }] });
    expect([await hp(gm, t, nor.id, res), await armorOf(nor.id)]).toEqual([3, 1]);
    expect(await gm.ack("chat:apply", { id: m.id, on: false })).toEqual({ ok: true });
    expect([await hp(gm, t, nor.id, res), await armorOf(nor.id)]).toEqual([5, 2]);         // undo gives the armor back
  });

  it("a reaction to being hit (Durão) halves or cuts the damage, paid on apply, given back when taken back", async () => {
    const { gm, ann, t, res, orc, nor } = await party();
    const now = (await gm.ask("resources:list", { session_id: t }, "resources:data")).resources;
    expect(await gm.ack("resources:save", { session_id: t, resources: [...now, { id: null, name: "PM", color: "blue", kind: "value" }] })).toEqual({ ok: true });
    const pm = (await gm.ask("resources:list", { session_id: t }, "resources:data")).resources.find((r: any) => r.name === "PM").id;
    expect(await ann.ack("token:update", { id: nor.id, patch: { res: { [res]: { v: 20, m: 20 }, [pm]: { v: 3, m: 3 } } } })).toEqual({ ok: true });
    const pmOf = async () => (await tokens(gm, t)).find(x => x.id === nor.id).res[pm].v;
    const said = gm.next("chat:message");
    expect(await gm.ack("chat:target", { way: "hurt", dice: "1d2+10", targets: [orc.id, nor.id], resources: [res] })).toEqual({ ok: true });
    const m = await said, d = m.result.total;
    expect(await hp(gm, t, nor.id, res)).toBe(20 - d);
    const durao = { id: m.id, token: nor.id, name: "Durão", does: "half", costs: [{ res: pm, n: 2 }] };
    expect(await ann.ack("chat:react", { ...durao, token: orc.id })).toMatchObject({ ok: false });             // not hers
    let changed = gm.next("chat:changed");
    expect(await ann.ack("chat:react", durao)).toEqual({ ok: true });
    expect((await changed).result.targeted.hits.find((h: any) => h.token === nor.id).react).toMatchObject({ name: "Durão", does: "half" });
    expect([await hp(gm, t, nor.id, res), await pmOf()]).toEqual([20 - Math.floor(d / 2), 1]);
    expect(await ann.ack("chat:react", { ...durao, name: "Other", does: "cut", n: 5 })).toMatchObject({ ok: false });   // one each
    changed = gm.next("chat:changed");
    expect(await ann.ack("chat:react", durao)).toEqual({ ok: true });                                              // again: taken off
    expect((await changed).result.targeted.hits.find((h: any) => h.token === nor.id).react).toBeUndefined();
    expect([await hp(gm, t, nor.id, res), await pmOf()]).toEqual([20 - d, 3]);
    expect(await ann.ack("chat:react", { ...durao, does: "cut", n: 5, costs: [{ res: pm, n: 9 }] })).toMatchObject({ ok: false });   // can't pay
    expect(await ann.ack("chat:react", { ...durao, does: "cut", n: 5 })).toEqual({ ok: true });
    expect([await hp(gm, t, nor.id, res), await pmOf()]).toEqual([25 - d, 1]);
    expect(await gm.ack("chat:apply", { id: m.id, on: false })).toEqual({ ok: true });
    expect([await hp(gm, t, nor.id, res), await pmOf()]).toEqual([20, 3]);                        // undo gives the cost back

    // the master's: no limit, it pays what it has, and only that is given back
    const next = gm.next("chat:message");
    expect(await gm.ack("chat:target", { way: "hurt", dice: "1d2+10", targets: [nor.id], resources: [res] })).toEqual({ ok: true });
    const again = { ...durao, id: (await next).id, costs: [{ res: pm, n: 9 }] };
    expect(await gm.ack("chat:react", again)).toEqual({ ok: true });
    expect(await pmOf()).toBe(0);
    expect(await gm.ack("chat:react", again)).toEqual({ ok: true });
    expect(await pmOf()).toBe(3);
  });

  it("hits wait for a reaction (System -> Rolls): each hit target with a character reacts or takes it, then it goes on", async () => {
    const { gm, ann, t, res, orc, nor } = await party();
    const c = (await ann.http("POST", "/api/characters", { name: "Nortella" })).body.character;
    expect(await ann.ack("token:update", { id: nor.id, patch: { character: c.id, res: { [res]: { v: 20, m: 20 } } } })).toEqual({ ok: true });
    expect(await gm.ack("settings:set", { system: { targets: { reactWait: true } } })).toEqual({ ok: true });
    let said = gm.next("chat:message");
    expect(await gm.ack("chat:target", { way: "hurt", dice: "1d2+10", targets: [orc.id, nor.id], resources: [res] })).toEqual({ ok: true });
    let m = await said, d = m.result.total;
    expect(m.result.targeted).toMatchObject({ applied: false, reacting: { ask: [nor.id], auto: true } });   // the orc has no character
    expect(await hp(gm, t, nor.id, res)).toBe(20);
    expect(await gm.ack("chat:take", { id: m.id, token: orc.id })).toEqual({ ok: true });                   // not asked: nothing
    let changed = gm.next("chat:changed");
    expect(await ann.ack("chat:react", { id: m.id, token: nor.id, name: "Durão", does: "half" })).toEqual({ ok: true });
    expect((await changed).result.targeted).toMatchObject({ applied: true, reacting: { ask: [] } });
    expect(await hp(gm, t, nor.id, res)).toBe(20 - Math.floor(d / 2));
    // taken without one
    said = gm.next("chat:message");
    expect(await gm.ack("chat:target", { way: "hurt", dice: "1d2+10", targets: [nor.id], resources: [res] })).toEqual({ ok: true });
    m = await said; d = m.result.total;
    const before = await hp(gm, t, nor.id, res);
    expect(await gm.ack("chat:take", { id: m.id, token: "nope" })).toEqual({ ok: true });
    expect(await hp(gm, t, nor.id, res)).toBe(before);
    changed = gm.next("chat:changed");
    expect(await ann.ack("chat:take", { id: m.id, token: nor.id })).toEqual({ ok: true });
    expect((await changed).result.targeted.applied).toBe(true);
    expect(await hp(gm, t, nor.id, res)).toBe(before - d);
  });

  it("a reaction that raises the defense (Armadura arcana): paid when used, the attack compared again, no save asked of a miss", async () => {
    const { gm, ann, t, res, orc, nor } = await party();
    const now = (await gm.ask("resources:list", { session_id: t }, "resources:data")).resources;
    expect(await gm.ack("resources:save", { session_id: t, resources: [...now, { id: null, name: "PM", color: "blue", kind: "value" }] })).toEqual({ ok: true });
    const pm = (await gm.ask("resources:list", { session_id: t }, "resources:data")).resources.find((r: any) => r.name === "PM").id;
    expect(await ann.ack("token:update", { id: nor.id, patch: { res: { [res]: { v: 18, m: 20 }, [pm]: { v: 3, m: 3 } } } })).toEqual({ ok: true });
    expect(await gm.ack("settings:set", { system: { targets: { defense: "HP", beats: "ge", saveBy: "targets" } } })).toEqual({ ok: true });
    const pmOf = async () => (await tokens(gm, t)).find(x => x.id === nor.id).res[pm].v;
    const said = gm.next("chat:message");
    expect(await gm.ack("chat:target", { way: "hurt", dice: "1d2+10", attack: "1d2+19", targets: [orc.id, nor.id], resources: [res], save: { name: "Reflexos", dc: 10 } })).toEqual({ ok: true });
    const m = await said;
    expect(m.result.targeted.save.ask).toEqual([orc.id, nor.id]);                                // 20-21: both hit
    const armor = { id: m.id, token: nor.id, name: "Armadura arcana", does: "defense", n: 5, costs: [{ res: pm, n: 2 }] };
    let changed = gm.next("chat:changed");
    expect(await ann.ack("chat:react", armor)).toEqual({ ok: true });
    let c = (await changed).result.targeted;
    expect(c.hits.find((h: any) => h.token === nor.id)).toMatchObject({ outcome: "miss", react: { name: "Armadura arcana", does: "defense", n: 5 } });
    expect(c.save.ask).toEqual([orc.id]);                                                        // 23 now: missed, not asked
    expect(await pmOf()).toBe(1);                                                               // paid at once
    changed = gm.next("chat:changed");
    expect(await ann.ack("chat:react", armor)).toEqual({ ok: true });                           // again: taken off
    c = (await changed).result.targeted;
    expect(c.hits.find((h: any) => h.token === nor.id)).toMatchObject({ outcome: "hit" });
    expect(c.save.ask).toEqual([orc.id, nor.id]);
    expect(await pmOf()).toBe(3);
    expect(await ann.ack("chat:react", armor)).toEqual({ ok: true });
    changed = gm.next("chat:changed");
    expect(await gm.ack("chat:save", { id: m.id, token: orc.id, dice: "1d2" })).toEqual({ ok: true });
    expect((await changed).result.targeted.applied).toBe(true);
    expect([await hp(gm, t, nor.id, res), await pmOf()]).toEqual([18, 1]);                        // missed: no damage; paid once
    expect(await gm.ack("chat:apply", { id: m.id, on: false })).toEqual({ ok: true });
    expect(await pmOf()).toBe(1);                                                               // undoing the roll keeps what was paid
  });

  it("until the next turn (System -> Rolls): an effect that keeps the defense raised for later attacks, ending as its turn begins", async () => {
    const { gm, ann, t, res, nor } = await party();
    expect(await ann.ack("token:update", { id: nor.id, patch: { res: { [res]: { v: 18, m: 20 } } } })).toEqual({ ok: true });
    expect(await gm.ack("settings:set", { system: { targets: { defense: "HP", beats: "ge", guardLasts: "turn" } } })).toEqual({ ok: true });
    const effectsOf = async () => (await tokens(gm, t)).find(x => x.id === nor.id).effects ?? [];
    const attack = { way: "hurt", dice: "1", attack: "1d2+19", targets: [nor.id], resources: [res] };
    let said = gm.next("chat:message");
    expect(await gm.ack("chat:target", attack)).toEqual({ ok: true });
    const m = await said;
    expect(await hp(gm, t, nor.id, res)).toBe(17);
    const changed = gm.next("chat:changed");
    expect(await ann.ack("chat:react", { id: m.id, token: nor.id, name: "Armadura arcana", does: "defense", n: 5 })).toEqual({ ok: true });
    expect((await changed).result.targeted.hits[0].outcome).toBe("miss");
    expect(await hp(gm, t, nor.id, res)).toBe(18);                                               // an applied roll is put again
    expect((await effectsOf()).map((e: any) => [e.name, e.guard])).toEqual([["Armadura arcana", 5]]);
    said = gm.next("chat:message");
    expect(await gm.ack("chat:target", attack)).toEqual({ ok: true });
    expect((await said).result.targeted.hits[0].outcome).toBe("miss");                           // 20-21 against 18+5
    expect(await gm.ack("fight:set", { id: nor.id, init: 10 })).toEqual({ ok: true });
    expect(await gm.ack("fight:next", { turn: null })).toEqual({ ok: true });                    // her turn begins: it ends
    expect(await effectsOf()).toEqual([]);
  });

  it("armor takes a flat amount or a percentage off, read from the target's resources", async () => {
    const { gm, t, res, orc } = await party();
    const now = (await gm.ask("resources:list", { session_id: t }, "resources:data")).resources;
    expect(await gm.ack("resources:save", { session_id: t, resources: [...now, { id: null, name: "DR", color: "red", kind: "value" }] })).toEqual({ ok: true });
    const dr = (await gm.ask("resources:list", { session_id: t }, "resources:data")).resources.find((r: any) => r.name === "DR").id;
    expect(await gm.ack("token:update", { id: orc.id, patch: { res: { [res]: { v: 40, m: 40 }, [dr]: { v: 3, m: 3 } } } })).toEqual({ ok: true });
    expect(await gm.ack("settings:set", { system: { targets: { armorDoes: "flat", armorBy: "DR + 1" } } })).toEqual({ ok: true });
    expect(await gm.ack("chat:target", { way: "hurt", dice: "1d2+10", targets: [orc.id], resources: [res] })).toEqual({ ok: true });
    expect([32, 33]).toContain(await hp(gm, t, orc.id, res));                          // 11-12 less 4, nothing spent
    const before = await hp(gm, t, orc.id, res);
    expect(await gm.ack("settings:set", { system: { targets: { armorDoes: "percent", armorBy: "50" } } })).toEqual({ ok: true });
    expect(await gm.ack("chat:target", { way: "hurt", dice: "1d2+10", targets: [orc.id], resources: [res] })).toEqual({ ok: true });
    expect([before - 5, before - 6]).toContain(await hp(gm, t, orc.id, res));            // half of 11-12
  });
});

describe("effects that change resources", () => {
  /** HP and a Temp HP bar that damage goes through first; a shield, a healing aura and a blessing the master made. */
  async function shielded() {
    const p = await party();
    const list = (await p.gm.ask("resources:list", { session_id: p.t }, "resources:data")).resources as any[];
    expect(await p.gm.ack("resources:save", { session_id: p.t, resources: [...list, { name: "Temp HP", color: "#888888", kind: "bar", target: true }, { name: "Defense", color: "#888888", kind: "value" }] })).toEqual({ ok: true });
    const all = (await p.gm.ask("resources:list", { session_id: p.t }, "resources:data")).resources as any[];
    const temp = all.find(r => r.name === "Temp HP").id as number, def = all.find(r => r.name === "Defense").id as number;
    expect(await p.gm.ack("settings:set", {
      system: { targets: { soak: ["Temp HP", "HP"] } },
      effects: { put: [
        { name: "Shield", mods: [], duration: "fight", spent: true, res: [{ resource: "Temp HP", value: 10, when: "while" }] },
        { name: "Aura", mods: [], duration: "2", res: [{ resource: "HP", value: 3, when: "turn" }, { resource: "Defense", value: 2, when: "while" }] },
      ] },
    })).toEqual({ ok: true });
    return { ...p, temp, def };
  }
  const resOf = async (p: Person, t: string, id: string) => (await tokens(p, t)).find(x => x.id === id).res;
  const effectsOf = async (p: Person, t: string, id: string) => ((await tokens(p, t)).find(x => x.id === id).effects ?? []).map((e: any) => e.name);

  it("a shield gives temporary HP that damage goes through first, and ends once it's used up", async () => {
    const { gm, t, res, temp, orc } = await shielded();
    expect(await gm.ack("effect:add", { id: orc.id, name: "Shield", turns: "fight" })).toEqual({ ok: true });
    expect((await resOf(gm, t, orc.id))[temp]).toEqual({ v: 10, m: 10 });
    expect(await gm.ack("chat:target", { way: "hurt", dice: "1d2+4", targets: [orc.id], resources: [temp, res] })).toEqual({ ok: true });
    const hit = await resOf(gm, t, orc.id);
    expect([[4, 10], [5, 10]]).toContainEqual([hit[temp].v, hit[temp].m]);
    expect(hit[res].v).toBe(20);
    expect(await effectsOf(gm, t, orc.id)).toEqual(["Shield"]);
    expect(await gm.ack("chat:target", { way: "hurt", dice: "1d2+10", targets: [orc.id], resources: [temp, res] })).toEqual({ ok: true });
    const after = await resOf(gm, t, orc.id);
    expect(after[temp]).toEqual({ v: 0, m: 0 });
    expect(after[res].v).toBeLessThan(20);
    expect(await effectsOf(gm, t, orc.id)).toEqual([]);
  });

  it("an aura heals each turn and gives Defense while it lasts; it goes back when it ends, or the turn is taken back", async () => {
    const { gm, t, res, def, orc } = await shielded();
    expect(await gm.ack("token:update", { id: orc.id, patch: { res: { [res]: { v: 10, m: 20 } } } })).toEqual({ ok: true });
    expect(await gm.ack("fight:set", { id: orc.id, init: 10 })).toEqual({ ok: true });
    expect(await gm.ack("fight:next", { turn: null })).toEqual({ ok: true });
    expect(await gm.ack("effect:add", { id: orc.id, name: "Aura", turns: 2 })).toEqual({ ok: true });
    expect((await resOf(gm, t, orc.id))[def].v).toBe(2);
    await gm.ack("fight:next", { turn: orc.id });                       // put on during its turn: that one doesn't count
    expect((await resOf(gm, t, orc.id))[res].v).toBe(10);
    await gm.ack("fight:next", { turn: orc.id });
    expect((await resOf(gm, t, orc.id))[res].v).toBe(13);
    await gm.ack("fight:back", { turn: orc.id });
    expect((await resOf(gm, t, orc.id))[res].v).toBe(10);
    await gm.ack("fight:next", { turn: orc.id });
    await gm.ack("fight:next", { turn: orc.id });
    const after = await resOf(gm, t, orc.id);
    expect([after[res].v, after[def].v]).toEqual([16, 0]);
    expect(await effectsOf(gm, t, orc.id)).toEqual([]);
  });

  it("damage each turn with a type goes through the shield and the rules, ends the shield, and is taken back with the turn", async () => {
    const { gm, t, res, temp, orc } = await shielded();
    expect(await gm.ack("settings:set", {
      system: { targets: { types: [], elements: ["fire"], soak: ["Temp HP", "HP"], rules: [{ name: "Fire ward", kind: "resist", types: ["fire"], value: 50 }] } },
      effects: { put: [{ name: "Fire ward", mods: [] }, ...[["Burning", false], ["Pyre", true]].map(([name, start]) => ({ name, mods: [], start, res: [{ resource: "HP", value: -12, when: "turn", type: "fire" }] }))] },
    })).toEqual({ ok: true });
    expect(await gm.ack("fight:set", { id: orc.id, init: 10 })).toEqual({ ok: true });
    expect(await gm.ack("effect:add", { id: orc.id, name: "Shield", turns: "fight" })).toEqual({ ok: true });
    expect(await gm.ack("effect:add", { id: orc.id, name: "Fire ward", turns: null })).toEqual({ ok: true });
    expect(await gm.ack("effect:add", { id: orc.id, name: "Burning", turns: null })).toEqual({ ok: true });
    expect(await gm.ack("fight:next", { turn: null })).toEqual({ ok: true });
    const now = async () => { const r = await resOf(gm, t, orc.id); return [r[temp].v, r[temp].m, r[res].v]; };
    expect(await now()).toEqual([10, 10, 20]);
    await gm.ack("fight:next", { turn: orc.id });                       // 12 halved: the shield takes it
    expect(await now()).toEqual([4, 10, 20]);
    await gm.ack("fight:next", { turn: orc.id });                       // the shield's last 4, then HP
    expect(await now()).toEqual([0, 0, 18]);
    expect(await effectsOf(gm, t, orc.id)).toEqual(["Fire ward", "Burning"]);
    await gm.ack("fight:back", { turn: orc.id });
    expect(await now()).toEqual([4, 10, 20]);
    expect(await effectsOf(gm, t, orc.id)).toEqual(["Shield", "Fire ward", "Burning"]);
    // the same at the start of the turn: the end takes 4 and ends it, the new turn's start hurts HP
    expect(await gm.ack("effect:add", { id: orc.id, name: "Pyre", turns: null })).toEqual({ ok: true });
    await gm.ack("fight:next", { turn: orc.id });
    expect(await now()).toEqual([0, 0, 12]);
  });

  it("an aura that heals at the start of the turn, only those in its area as they come to their turn; taken back with the turn", async () => {
    const { gm, ann, t, res, orc, nor } = await shielded();
    expect(await gm.ack("settings:set", { effects: { put: [{ name: "Cura", mods: [], duration: "fight", start: true, res: [{ resource: "HP", value: 3, when: "turn" }] }] } })).toEqual({ ok: true });
    for (const id of [orc.id, nor.id]) expect(await gm.ack("token:update", { id, patch: { res: { [res]: { v: 10, m: 20 } } } })).toEqual({ ok: true });
    const drawn = gm.next("draw:added");
    expect(await gm.ack("draw:add", { drawing: { kind: "circle", points: [{ x: 0, y: 0 }, { x: 100, y: 0 }], color: "#ff0000" } })).toEqual({ ok: true });
    const area = (await drawn).id as string, held = gm.next("draw:added");
    expect(await gm.ack("chat:target", { way: "heal", dice: "", noDamage: true, targets: [orc.id, nor.id], area, inside: true, resources: [res], effects: [{ name: "Cura", turns: null }] })).toEqual({ ok: true });
    expect((await held).inside).toEqual([orc.id, nor.id]);
    expect(await ann.ack("area:inside", { area, tokens: [] })).toMatchObject({ ok: false });       // not hers
    const told = gm.next("draw:added");
    expect(await gm.ack("area:inside", { area, tokens: [orc.id, "nobody"] })).toEqual({ ok: true });  // Nortella walked out
    expect((await told).inside).toEqual([orc.id]);
    expect(await gm.ack("fight:set", { id: orc.id, init: 10 })).toEqual({ ok: true });
    expect(await gm.ack("fight:set", { id: nor.id, init: 5 })).toEqual({ ok: true });
    expect(await gm.ack("fight:next", { turn: null })).toEqual({ ok: true });
    expect(await hp(gm, t, orc.id, res)).toBe(13);                                            // its turn began in the area
    await gm.ack("fight:next", { turn: orc.id });
    expect([await hp(gm, t, orc.id, res), await hp(gm, t, nor.id, res)]).toEqual([13, 10]);   // not at its end; Nortella is out
    await gm.ack("fight:next", { turn: nor.id });
    expect(await hp(gm, t, orc.id, res)).toBe(16);
    await gm.ack("fight:back", { turn: orc.id });
    expect(await hp(gm, t, orc.id, res)).toBe(13);
    expect(await gm.ack("draw:remove", { id: area })).toEqual({ ok: true });
    expect([await effectsOf(gm, t, orc.id), await effectsOf(gm, t, nor.id)]).toEqual([[], []]);
  });

  it("takes the caster's values for its formulas, as they were when it was put on, within the limits", async () => {
    const { gm, t, res, def, orc } = await shielded();
    expect(await gm.ack("settings:set", { effects: { put: [{ name: "Holy", mods: [], duration: "3", res: [{ resource: "Defense", value: "1+%CHA", when: "while" }] }], drop: [] } })).toEqual({ ok: true });
    const holy = { way: "hurt", dice: "", noDamage: true, targets: [orc.id], resources: [res], effects: [{ name: "Holy", turns: 3 }] };
    expect(await gm.ack("chat:target", { ...holy, vars: { cha: 4, Junk: 50 } })).toEqual({ ok: true });
    const on = (await tokens(gm, t)).find(x => x.id === orc.id);
    expect(on.res[def].v).toBe(5);
    expect(on.effects[0].vars).toEqual({ cha: 4 });                                // only what its formulas ask for
    expect(await gm.ack("chat:target", { ...holy, vars: { CHA: 99999 } })).toEqual({ ok: true });
    expect((await resOf(gm, t, orc.id))[def].v).toBe(9999);                       // the same again starts over, clamped
    expect(await gm.ack("chat:target", holy)).toEqual({ ok: true });
    expect((await resOf(gm, t, orc.id))[def].v).toBe(1);                          // none sent: it counts 0
  });

  it("one that lasts the fight ends with it, giving back what it gave", async () => {
    const { gm, t, temp, orc } = await shielded();
    expect(await gm.ack("fight:set", { id: orc.id, init: 10 })).toEqual({ ok: true });
    expect(await gm.ack("effect:add", { id: orc.id, name: "Shield", turns: "fight" })).toEqual({ ok: true });
    expect(await gm.ack("fight:end", {})).toEqual({ ok: true });
    expect((await resOf(gm, t, orc.id))[temp]).toEqual({ v: 0, m: 0 });
    expect(await effectsOf(gm, t, orc.id)).toEqual([]);
  });
});

describe("what a roll costs its caster, and kept areas", () => {
  /** Mana and Defense on Nortella; Rage costs 2 Mana each turn and makes its caster Reckless (-2 Defense). */
  async function caster() {
    const p = await party();
    const list = (await p.gm.ask("resources:list", { session_id: p.t }, "resources:data")).resources as any[];
    expect(await p.gm.ack("resources:save", { session_id: p.t, resources: [...list, { name: "Mana", color: "#888888", kind: "value" }, { name: "Defense", color: "#888888", kind: "value" }] })).toEqual({ ok: true });
    const all = (await p.gm.ask("resources:list", { session_id: p.t }, "resources:data")).resources as any[];
    const mana = all.find(r => r.name === "Mana").id as number, def = all.find(r => r.name === "Defense").id as number;
    expect(await p.gm.ack("settings:set", { effects: { put: [
      { name: "Rage", mods: [], duration: "3", self: "Reckless", cost: [{ resource: "Mana", value: 2, each: true }] },
      { name: "Reckless", mods: [], res: [{ resource: "Defense", value: -2, when: "while" }] },
    ] } })).toEqual({ ok: true });
    expect(await p.ann.ack("token:update", { id: p.nor.id, patch: { res: { [mana]: { v: 5, m: null }, [def]: { v: 10, m: null } } } })).toEqual({ ok: true });
    return { ...p, mana, def };
  }
  const nor = async (p: Person, t: string, id: string) => (await tokens(p, t)).find(x => x.id === id);

  it("pays once and each turn; the trade-off goes on the caster; it ends when they can't pay", async () => {
    const { gm, ann, t, res, mana, def, orc, nor: me } = await caster();
    const rage = { way: "hurt", dice: "", noDamage: true, targets: [orc.id], resources: [res], effects: [{ name: "Rage", turns: 3 }], roller: me.id };
    expect(await ann.ack("chat:target", { ...rage, costs: [{ res: mana, n: 99 }] })).toMatchObject({ ok: false });
    expect(await ann.ack("chat:target", { ...rage, roller: orc.id, costs: [{ res: mana, n: 1 }] })).toMatchObject({ ok: false });
    expect(await ann.ack("chat:target", { ...rage, costs: [{ res: mana, n: 2, each: true }, { res: mana, n: 1 }] })).toEqual({ ok: true });
    let now = await nor(gm, t, me.id);
    expect([now.res[mana].v, now.res[def].v]).toEqual([2, 8]);
    expect(now.effects.map((e: any) => e.name)).toEqual(["⟳ Rage", "Reckless"]);
    expect(await gm.ack("fight:set", { id: me.id, init: 10 })).toEqual({ ok: true });
    expect(await gm.ack("fight:next", { turn: null })).toEqual({ ok: true });
    await gm.ack("fight:next", { turn: me.id });
    expect((await nor(gm, t, me.id)).res[mana].v).toBe(0);
    await gm.ack("fight:next", { turn: me.id });                                    // nothing left to pay with
    now = await nor(gm, t, me.id);
    expect(now.res[mana].v).toBe(0);
    expect([now.effects ?? [], now.res[def].v]).toEqual([[], 10]);                  // the trade-off is for as long: it ends too
  });

  it("no limit for the master: the token pays what it has, down to 0, and what it keeps going stays", async () => {
    const { gm, t, res, mana, orc, nor: me } = await caster();
    const rage = { way: "hurt", dice: "", noDamage: true, targets: [orc.id], resources: [res], effects: [{ name: "Rage", turns: 3 }], roller: me.id, label: "Rage" };
    const said = gm.next("chat:message");
    expect(await gm.ack("chat:target", { ...rage, costs: [{ res: mana, n: 9 }, { res: mana, n: 2, each: true }] })).toEqual({ ok: true });
    expect((await said).body).toBe("Rage · -5 Mana · -2 Mana ⟳");
    expect((await nor(gm, t, me.id)).res[mana].v).toBe(0);
    expect(await gm.ack("fight:set", { id: me.id, init: 10 })).toEqual({ ok: true });
    await gm.ack("fight:next", { turn: null });
    await gm.ack("fight:next", { turn: me.id });
    await gm.ack("fight:next", { turn: me.id });
    const now = await nor(gm, t, me.id);
    expect([now.res[mana].v, now.effects.map((e: any) => e.name)]).toEqual([0, ["⟳ Rage", "Reckless"]]);
    // a token without that resource at all
    expect(await gm.ack("chat:target", { ...rage, roller: orc.id, costs: [{ res: mana, n: 1 }] })).toEqual({ ok: true });
    expect((await nor(gm, t, orc.id)).res[mana]).toBeUndefined();
  });

  it("a kept area reaches the targets out of it once they come in, and its upkeep ends with it", async () => {
    const { gm, ann, t, res, mana, orc, nor: me } = await caster();
    const drawn = gm.next("draw:added");
    expect(await ann.ack("draw:add", { drawing: { kind: "circle", points: [{ x: 0, y: 0 }, { x: 100, y: 0 }], color: "#ff0000" } })).toEqual({ ok: true });
    const area = (await drawn).id as string;
    const aimed = gm.next("draw:added"), said = gm.next("chat:message");
    expect(await ann.ack("chat:target", { way: "hurt", dice: "1d2+4", label: "Wall", targets: [orc.id], later: [orc.id], area, resources: [res], roller: me.id, costs: [{ res: mana, n: 1, each: true }] })).toEqual({ ok: true });
    expect((await said).result.targeted.hits).toEqual([]);
    expect((await aimed).aim).toMatchObject([{ wait: [orc.id], res: [res] }]);
    expect(await hp(gm, t, orc.id, res)).toBe(20);
    const entered = gm.next("chat:message");
    expect(await ann.ack("area:enter", { area, token: orc.id })).toEqual({ ok: true });
    expect((await entered).result.targeted).toMatchObject({ entered: true, applied: true });
    const hurt = await hp(gm, t, orc.id, res);
    expect([14, 15]).toContain(hurt);
    expect(await ann.ack("area:enter", { area, token: orc.id })).toEqual({ ok: true });     // once only
    expect(await hp(gm, t, orc.id, res)).toBe(hurt);
    expect((await nor(gm, t, me.id)).effects.map((e: any) => e.name)).toEqual(["⟳ Wall"]);
    expect(await ann.ack("draw:remove", { id: area })).toEqual({ ok: true });
    expect((await nor(gm, t, me.id)).effects ?? []).toEqual([]);
  });
  it("a kept area reaches anyone who comes in, once each, but its roller and those spared", async () => {
    const { gm, ann, t, res, orc, nor: me } = await caster();
    const adds = async (name: string) => { expect(await gm.ack("token:add", { asset: image, name })).toEqual({ ok: true }); return ((await gm.ask("token:list", { session_id: t }, "token:all")).tokens as any[]).find(x => x.name === name).id as string; };
    const friend = await adds("Friend"), late = await adds("Late");
    for (const id of [friend, late]) expect(await gm.ack("token:update", { id, patch: { res: { [res]: { v: 20, m: 20 } } } })).toEqual({ ok: true });
    const drawn = gm.next("draw:added");
    expect(await ann.ack("draw:add", { drawing: { kind: "circle", points: [{ x: 0, y: 0 }, { x: 100, y: 0 }], color: "#ff0000" } })).toEqual({ ok: true });
    const area = (await drawn).id as string, aimed = gm.next("draw:added");
    // nobody in it yet: it may still be cast
    expect(await ann.ack("chat:target", { way: "hurt", dice: "min(1d2+4)", label: "Guardians", targets: [], area, anyone: true, spare: [friend, "nobody"], resources: [res], roller: me.id })).toEqual({ ok: true });
    expect((await aimed).aim).toMatchObject([{ wait: [], but: [me.id, friend] }]);
    const enter = (token: string) => gm.ack("area:enter", { area, token });
    for (const id of [orc.id, orc.id, late, friend, me.id]) expect(await enter(id)).toEqual({ ok: true });
    expect([await hp(gm, t, orc.id, res), await hp(gm, t, late, res), await hp(gm, t, friend, res)]).toEqual([15, 15, 20]);
  });
  it("what reaches a character's token goes into its sheet too, through whoever runs the table, for resources that say so", async () => {
    const { gm, ann, t, res, orc } = await party();
    const ch = (await gm.http("POST", "/api/characters", { name: "Orc" })).body.character.id;
    expect(await gm.ack("token:update", { id: orc.id, patch: { character: ch } })).toEqual({ ok: true });
    const told = gm.next("token:sheet"), annSees = ann.listen("token:sheet");
    expect(await gm.ack("chat:target", { way: "hurt", dice: "3", targets: [orc.id], resources: [res] })).toEqual({ ok: true });
    expect(await told).toEqual({ id: orc.id, change: { [res]: { v: -3 } } });
    expect(annSees).toEqual([]);

    const now = (await gm.ask("resources:list", { session_id: t }, "resources:data")).resources;
    expect(now[0].sheet).toBe(true);                                    // a bar goes into the sheet by default
    expect(await gm.ack("resources:save", { session_id: t, resources: [{ ...now[0], sheet: false }, ...now.slice(1)] })).toEqual({ ok: true });
    const quiet = gm.listen("token:sheet");
    expect(await gm.ack("chat:target", { way: "hurt", dice: "2", targets: [orc.id], resources: [res] })).toEqual({ ok: true });
    expect(await hp(gm, t, orc.id, res)).toBe(15);
    expect(quiet).toEqual([]);
  });
  it("a kept area holds the names of its roll's effects", async () => {
    const { gm, ann, res, orc, nor: me } = await caster();
    const drawn = gm.next("draw:added");
    expect(await ann.ack("draw:add", { drawing: { kind: "circle", points: [{ x: 0, y: 0 }, { x: 100, y: 0 }], color: "#ff0000" } })).toEqual({ ok: true });
    const area = (await drawn).id as string, held = gm.next("draw:added");
    expect(await ann.ack("chat:target", { way: "heal", dice: "", label: "Aura", noDamage: true, targets: [orc.id], later: [orc.id], area, resources: [res], roller: me.id,
      effects: [{ name: "Blessed", turns: null }] })).toEqual({ ok: true });
    expect((await held).effects).toEqual(["Blessed"]);
  });
});

describe("what a caster keeps going (System -> Effects \"Held by the caster\")", () => {
  // three systems: Tormenta20's sustained (paid each turn, a second is refused), 5e's concentration (the newest ends the oldest, falling
  // ends it), and a dice pool game's binds (two at once, no turns or costs)
  const holds = [{ name: "Sustained", max: 1, over: "refuse" }, { name: "Concentration", max: 1, over: "oldest", down: true }, { name: "Bind", max: 2, over: "oldest" }];
  async function holding() {
    const p = await party();
    const list = (await p.gm.ask("resources:list", { session_id: p.t }, "resources:data")).resources as any[];
    expect(await p.gm.ack("resources:save", { session_id: p.t, resources: [...list, { name: "Mana", color: "#888888", kind: "value" }, { name: "Defense", color: "#888888", kind: "value" }] })).toEqual({ ok: true });
    const all = (await p.gm.ask("resources:list", { session_id: p.t }, "resources:data")).resources as any[];
    const mana = all.find(r => r.name === "Mana").id as number, def = all.find(r => r.name === "Defense").id as number;
    expect(await p.gm.ack("settings:set", { system: { holds, targets: { soak: [list[0].name], down: { pc: { faint: "0" }, npc: { faint: "0" }, monster: { faint: "0" } } } },
      effects: { put: [{ name: "Blessed", mods: [], res: [{ resource: "Defense", value: 2, when: "while" }] }, { name: "Slowed", mods: [] }, { name: "Marked", mods: [] }] } })).toEqual({ ok: true });
    expect(await p.ann.ack("token:update", { id: p.nor.id, patch: { res: { [p.res]: { v: 5, m: 12 }, [mana]: { v: 2, m: null } } } })).toEqual({ ok: true });
    expect(await p.gm.ack("token:update", { id: p.orc.id, patch: { res: { [p.res]: { v: 20, m: 20 }, [def]: { v: 10, m: null } } } })).toEqual({ ok: true });
    const cast = (effect: string, hold: string | undefined, targets: string[], more: object = {}) => p.ann.ack("chat:target", { way: "heal", dice: "", noDamage: true, label: effect, targets, resources: [p.res],
      effects: [{ name: effect, turns: null }], roller: p.nor.id, ...(hold ? { hold } : {}), ...more });
    const on = async (id: string) => ((await tokens(p.gm, p.t)).find(x => x.id === id).effects ?? []).map((e: any) => e.name);
    const defOf = async (id: string) => (await tokens(p.gm, p.t)).find(x => x.id === id).res[def].v;
    return { ...p, mana, cast, on, defOf };
  }

  it("ends on every target when the caster stops, with what it gave them", async () => {
    const { gm, ann, t, orc, ghost, nor, cast, on, defOf } = await holding();
    expect(await cast("Blessed", "concentration", [orc.id])).toEqual({ ok: true });
    expect([await on(nor.id), await on(orc.id), await defOf(orc.id)]).toEqual([["⟳ Blessed"], ["Blessed"], 12]);
    const mine = (await tokens(gm, t)).find(x => x.id === nor.id).effects[0], theirs = (await tokens(gm, t)).find(x => x.id === orc.id).effects[0];
    expect([mine.hold, theirs.held]).toEqual(["Concentration", mine.id]);
    expect(await gm.ack("effect:add", { id: ghost.id, name: "Blessed", turns: null })).toEqual({ ok: true });      // put by hand: nobody's
    expect(await ann.ack("effect:remove", { id: nor.id, effect: mine.id })).toEqual({ ok: true });
    expect([await on(nor.id), await on(orc.id), await on(ghost.id), await defOf(orc.id)]).toEqual([[], [], ["Blessed"], 10]);
  });

  it("one more ends the oldest, or is refused, by the table's rules", async () => {
    const { gm, res, orc, nor, cast, on } = await holding();
    await cast("Blessed", "Concentration", [orc.id]);
    expect(await cast("Slowed", "Concentration", [orc.id])).toEqual({ ok: true });
    expect([await on(nor.id), await on(orc.id)]).toEqual([["⟳ Slowed"], ["Slowed"]]);
    expect(await cast("Blessed", "Sustained", [orc.id])).toEqual({ ok: true });                    // another hold: both stay
    expect(await cast("Marked", "Sustained", [orc.id])).toMatchObject({ ok: false, error: expect.stringContaining("already has Sustained") });
    expect([await on(nor.id), await on(orc.id)]).toEqual([["⟳ Slowed", "⟳ Blessed"], ["Slowed", "Blessed"]]);
    // the master has no limits
    expect(await gm.ack("chat:target", { way: "heal", dice: "", noDamage: true, label: "Marked", targets: [orc.id], resources: [res], effects: [{ name: "Marked", turns: null }], roller: nor.id, hold: "Sustained" })).toEqual({ ok: true });
    expect(await on(nor.id)).toEqual(["⟳ Slowed", "⟳ Blessed", "⟳ Marked"]);
  });

  it("two at once where the table lets it, with no turns or costs", async () => {
    const { orc, nor, cast, on } = await holding();
    for (const e of ["Blessed", "Slowed", "Marked"]) expect(await cast(e, "Bind", [orc.id])).toEqual({ ok: true });
    expect([await on(nor.id), await on(orc.id)]).toEqual([["⟳ Slowed", "⟳ Marked"], ["Slowed", "Marked"]]);
  });

  it("ends when the caster can't pay for it any more, and taking the turn back brings it all back", async () => {
    const { gm, t, orc, nor, mana, cast, on, defOf } = await holding();
    expect(await cast("Blessed", "Sustained", [orc.id], { costs: [{ res: mana, n: 1, each: true }] })).toEqual({ ok: true });
    expect(await gm.ack("fight:set", { id: nor.id, init: 10 })).toEqual({ ok: true });
    for (const turn of [null, nor.id]) expect(await gm.ack("fight:next", { turn })).toEqual({ ok: true });
    expect(await on(orc.id)).toEqual(["Blessed"]);
    expect(await gm.ack("fight:next", { turn: nor.id })).toEqual({ ok: true });
    const after = [await on(nor.id), await on(orc.id), await defOf(orc.id)];
    expect(after).toEqual([[], [], 10]);
    expect(await gm.ack("fight:back", { turn: nor.id })).toEqual({ ok: true });
    expect([await on(nor.id), await on(orc.id), await defOf(orc.id)]).toEqual([["⟳ Blessed"], ["Blessed"], 12]);
    expect((await tokens(gm, t)).find(x => x.id === nor.id).res[mana].v).toBe(0);
  });

  it("ends when the caster falls, for the holds that say so, or leaves the table", async () => {
    const { gm, ann, res, orc, nor, cast, on } = await holding();
    await cast("Blessed", "Concentration", [orc.id]);
    await cast("Slowed", "Bind", [orc.id]);
    expect(await gm.ack("chat:target", { way: "hurt", dice: "50", targets: [nor.id], resources: [res] })).toEqual({ ok: true });
    expect([await on(nor.id), await on(orc.id)]).toEqual([["⟳ Slowed"], ["Slowed"]]);
    expect(await ann.ack("token:remove", { id: nor.id })).toEqual({ ok: true });
    expect(await on(orc.id)).toEqual([]);
  });

  it("the master's undo takes the effects off, and gives back what a newer one ended", async () => {
    const { gm, orc, nor, cast, on } = await holding();
    await cast("Blessed", "Concentration", [orc.id]);
    const said = gm.listen("chat:message");
    await cast("Slowed", "Concentration", [orc.id]);
    const m = said.find((x: any) => x.result?.targeted) as any;
    expect(await gm.ack("chat:apply", { id: m.id, on: false })).toEqual({ ok: true });
    expect([await on(nor.id), await on(orc.id)]).toEqual([["⟳ Slowed"], []]);          // the caster's own stays: they stop it themselves
    expect(await gm.ack("chat:apply", { id: m.id, on: true })).toEqual({ ok: true });
    expect(await on(orc.id)).toEqual(["Slowed"]);
  });

  // the steps of one cast, each with its own targets (its caster's browser gives them all the same id)
  const spell = "0f8fad5b-d9cb-469f-a165-70867728950e", other = "7c9e6679-7425-40de-944b-e07fc1f90ae7";

  const shown = async () => {
    const p = await holding();
    await p.gm.ack("token:update", { id: p.ghost.id, patch: { hidden: false } });          // (one more target the caster sees)
    return p;
  };

  it("the steps of one cast are held as one: T20's, with one cost each turn, refusing only another cast", async () => {
    const { gm, ann, t, orc, ghost, nor, mana, cast, on, defOf } = await shown();
    expect(await cast("Blessed", "Sustained", [orc.id], { cast: spell, costs: [{ res: mana, n: 1, each: true }] })).toEqual({ ok: true });
    expect(await cast("Slowed", "Sustained", [ghost.id], { cast: spell })).toEqual({ ok: true });
    expect([await on(nor.id), await on(orc.id), await on(ghost.id)]).toEqual([["⟳ Blessed"], ["Blessed"], ["Slowed"]]);
    const now = await tokens(gm, t), keeper = now.find(x => x.id === nor.id).effects[0];
    expect(keeper).toMatchObject({ id: spell, hold: "Sustained", upkeep: { [mana]: 1 } });
    expect([orc.id, ghost.id].map(id => now.find(x => x.id === id).effects[0].held)).toEqual([spell, spell]);
    expect(now.find(x => x.id === nor.id).res[mana].v).toBe(1);
    expect(await cast("Marked", "Sustained", [orc.id], { cast: other })).toMatchObject({ ok: false, error: expect.stringContaining("already has Sustained") });
    expect(await ann.ack("effect:remove", { id: nor.id, effect: spell })).toEqual({ ok: true });
    expect([await on(orc.id), await on(ghost.id), await defOf(orc.id)]).toEqual([[], [], 10]);
  });

  it("5e's: a second step doesn't end the first, another cast ends them all", async () => {
    const { orc, ghost, nor, cast, on } = await shown();
    await cast("Blessed", "Concentration", [orc.id], { cast: spell });
    await cast("Slowed", "Concentration", [ghost.id], { cast: spell });
    expect([await on(orc.id), await on(ghost.id)]).toEqual([["Blessed"], ["Slowed"]]);
    await cast("Marked", "Concentration", [ghost.id], { cast: other });
    expect([await on(nor.id), await on(orc.id), await on(ghost.id)]).toEqual([["⟳ Marked"], [], ["Marked"]]);
  });

  it("a dice pool game's: a cast of two steps is one of the two binds it lets", async () => {
    const { orc, ghost, nor, cast, on } = await shown();
    await cast("Blessed", "Bind", [orc.id], { cast: spell });
    await cast("Slowed", "Bind", [ghost.id], { cast: spell });
    await cast("Marked", "Bind", [ghost.id], { cast: other });
    expect([await on(nor.id), await on(orc.id), await on(ghost.id)]).toEqual([["⟳ Blessed", "⟳ Marked"], ["Blessed"], ["Slowed", "Marked"]]);
  });

  it("lasts as long as the longest of its steps, whichever comes first", async () => {
    const { gm, t, orc, ghost, nor, cast } = await shown();
    const turns = async () => (await tokens(gm, t)).find(x => x.id === nor.id).effects[0].turns;
    await cast("Blessed", "Bind", [orc.id], { cast: spell, effects: [{ name: "Blessed", turns: 5 }] });
    await cast("Slowed", "Bind", [ghost.id], { cast: spell, effects: [{ name: "Slowed", turns: 2 }] });
    expect(await turns()).toBe(5);
    await cast("Marked", "Bind", [ghost.id], { cast: spell, effects: [{ name: "Marked", turns: null }] });
    expect(await turns()).toBeNull();
  });

  it("a cast's id can't be another effect's", async () => {
    const { gm, t, orc, nor, cast } = await holding();
    await cast("Blessed", undefined, [orc.id]);
    const theirs = (await tokens(gm, t)).find(x => x.id === orc.id).effects[0].id;
    await cast("Slowed", "Bind", [orc.id], { cast: theirs });
    await cast("Marked", "Bind", [orc.id], { cast: "not an id" });
    const ids = (await tokens(gm, t)).find(x => x.id === nor.id).effects.map((e: any) => e.id);
    expect(ids).toHaveLength(2);
    expect(ids).not.toContain(theirs);
    expect(ids).not.toContain("not an id");
  });

  it("a kept area of two steps: both reach who comes in, and it names what both put on", async () => {
    const { gm, ann, orc, nor, cast, on } = await holding();
    const drawn = gm.next("draw:added");
    await ann.ack("draw:add", { drawing: { kind: "circle", points: [{ x: 0, y: 0 }, { x: 100, y: 0 }], color: "#ff0000" } });
    const area = (await drawn).id as string, redrawn = gm.listen("draw:added");
    for (const e of ["Blessed", "Slowed"]) expect(await cast(e, "Bind", [orc.id], { cast: spell, area, later: [orc.id] })).toEqual({ ok: true });
    const now = redrawn.at(-1) as any;
    expect(now.effects).toEqual(["Blessed", "Slowed"]);
    expect(now.aim.map((a: any) => a.wait)).toEqual([[orc.id], [orc.id]]);
    expect(await on(orc.id)).toEqual([]);
    expect(await ann.ack("area:enter", { area, token: orc.id })).toEqual({ ok: true });
    expect([await on(nor.id), await on(orc.id)]).toEqual([["⟳ Blessed"], ["Blessed", "Slowed"]]);
    expect(await ann.ack("draw:remove", { id: area })).toEqual({ ok: true });
    expect([await on(nor.id), await on(orc.id)]).toEqual([[], []]);
  });

  it("a cast that only does damage is held too, and ends the one before", async () => {
    const { gm, t, ann, res, orc, nor, cast, on } = await holding();
    await cast("Blessed", "Concentration", [orc.id], { cast: other });
    expect(await ann.ack("chat:target", { way: "hurt", dice: "2", label: "Moonbeam", targets: [orc.id], resources: [res], roller: nor.id, hold: "Concentration", lasts: "10", cast: spell })).toEqual({ ok: true });
    expect([await on(nor.id), await on(orc.id)]).toEqual([["⟳ Moonbeam"], []]);
    expect((await tokens(gm, t)).find(x => x.id === nor.id).effects[0].turns).toBe(10);
  });

  it("a cast with nothing to roll is held by its own effect, by the same rules", async () => {
    const { gm, ann, t, orc, nor, cast, on } = await holding();
    await cast("Blessed", "Concentration", [orc.id]);
    expect(await ann.ack("effect:add", { id: nor.id, name: "Detect Magic", turns: null, hold: "concentration" })).toEqual({ ok: true });
    expect([await on(nor.id), await on(orc.id)]).toEqual([["Detect Magic"], []]);
    expect((await tokens(gm, t)).find(x => x.id === nor.id).effects[0].hold).toBe("Concentration");
    expect(await ann.ack("effect:add", { id: nor.id, name: "Light", turns: null, hold: "Sustained" })).toEqual({ ok: true });
    expect(await ann.ack("effect:add", { id: nor.id, name: "Fly", turns: null, hold: "Sustained" })).toMatchObject({ ok: false, error: expect.stringContaining("already has Sustained") });
    expect(await ann.ack("effect:add", { id: nor.id, name: "Odd", turns: null, hold: "Nonsense" })).toEqual({ ok: true });
    expect((await tokens(gm, t)).find(x => x.id === nor.id).effects.find((e: any) => e.name === "Odd").hold).toBeUndefined();
  });

  it("a hold the table doesn't have is no hold", async () => {
    const { orc, nor, cast, on } = await holding();
    expect(await cast("Blessed", "Nonsense", [orc.id])).toEqual({ ok: true });
    expect([await on(nor.id), await on(orc.id)]).toEqual([[], ["Blessed"]]);
  });
});

describe("effects ended by a roll, and immunity", () => {
  async function curing(effects: object[], targets: object = {}) {
    const p = await party();
    expect(await p.gm.ack("settings:set", { system: { targets }, effects: { put: effects } })).toEqual({ ok: true });
    const said = p.gm.listen("chat:message");
    const has = async (id: string, ...names: string[]) => { for (const name of names) expect(await p.gm.ack("effect:add", { id, name, turns: null })).toEqual({ ok: true }); };
    const on = async (id: string) => ((await tokens(p.gm, p.t)).find(x => x.id === id).effects ?? []).map((e: any) => e.name);
    const cast = (targets: string[], more: object) => p.gm.ack("chat:target", { way: "heal", dice: "", noDamage: true, label: "Cast", targets, resources: [p.res], effects: [], ...more });
    const last = () => said.filter((x: any) => x.result?.targeted).at(-1) as any;
    return { ...p, has, on, cast, last };
  }

  it("Tormenta20: a cure ends a tag and heals on one roll; undone, they're back", async () => {
    const { gm, orc, has, on, cast, last } = await curing([{ name: "Fatigado", mods: [], tags: ["Cansaço"] }, { name: "Exausto", mods: [], tags: ["Cansaço"] }, { name: "Cego", mods: [] }]);
    await has(orc.id, "Fatigado", "Exausto", "Cego");
    expect(await cast([orc.id], { dice: "2", noDamage: false, remove: ["cansaço"] })).toEqual({ ok: true });
    expect(await on(orc.id)).toEqual(["Cego"]);
    const m = last();
    expect(m.result.targeted).toMatchObject({ remove: ["cansaço"], did: [{ token: orc.id, off: ["Fatigado", "Exausto"] }] });
    expect(await gm.ack("chat:apply", { id: m.id, on: false })).toEqual({ ok: true });
    expect((await on(orc.id)).sort()).toEqual(["Cego", "Exausto", "Fatigado"]);
    expect(await gm.ack("chat:apply", { id: m.id, on: true })).toEqual({ ok: true });
    expect(await on(orc.id)).toEqual(["Cego"]);
  });

  it("D&D 5e: Heroism ends Frightened and keeps it off, by a roll and by hand", async () => {
    const { gm, orc, has, on, cast, last } = await curing([{ name: "Frightened", mods: [] }, { name: "Heroism", mods: [], immune: ["Frightened"] }]);
    await has(orc.id, "Frightened");
    expect(await cast([orc.id], { effects: [{ name: "Heroism", turns: null }] })).toEqual({ ok: true });
    expect(await on(orc.id)).toEqual(["Heroism"]);
    const heroic = last();
    expect(heroic.result.targeted.did).toEqual([{ token: orc.id, off: ["Frightened"] }]);
    expect(await cast([orc.id], { way: "hurt", effects: [{ name: "Frightened", turns: null }] })).toEqual({ ok: true });
    expect(last().result.targeted.did).toEqual([{ token: orc.id, kept: [{ name: "Frightened", by: "Heroism" }] }]);
    await has(orc.id, "Frightened");
    expect(await on(orc.id)).toEqual(["Heroism"]);
    expect(await gm.ack("chat:apply", { id: heroic.id, on: false })).toEqual({ ok: true });
    expect(await on(orc.id)).toEqual(["Frightened"]);
  });

  it("a dice-pool game: a hex broken puts its own mark, and an effect that ends itself isn't said to", async () => {
    const { orc, has, on, cast, last } = await curing([{ name: "Hexed", mods: [], tags: ["Curse"] }, { name: "Scarred", mods: [], tags: ["Curse"] }]);
    await has(orc.id, "Hexed");
    expect(await cast([orc.id], { remove: "Curse", effects: [{ name: "Scarred", turns: null }] })).toEqual({ ok: true });
    expect(await on(orc.id)).toEqual(["Scarred"]);                       // what goes, goes first
    expect(last().result.targeted.did).toEqual([{ token: orc.id, off: ["Hexed"] }]);
  });
});

describe("a resource only some kinds have", () => {
  it("isn't hurt on a token of another kind", async () => {
    const { gm, t, res, orc, nor } = await party();
    const { resources } = await gm.ask("resources:list", { session_id: t }, "resources:data") as { resources: any[] };
    expect(await gm.ack("resources:save", { session_id: t, resources: resources.map(r => (r.id === res ? { ...r, for: ["monster"] } : r)) })).toEqual({ ok: true });
    await gm.ack("chat:target", { way: "hurt", dice: "3", targets: [orc.id, nor.id], resources: [res] });
    expect([await hp(gm, t, orc.id, res), await hp(gm, t, nor.id, res)]).toEqual([17, 5]);
  });
});
