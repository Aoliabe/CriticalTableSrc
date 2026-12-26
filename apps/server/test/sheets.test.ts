// Rolling from a sheet: attacks with their criticals; and corrections, kept for a sheet's model.
import { describe, expect, it } from "vitest";
import { flushScenes, Person, guest, libraryItem, member, pause, query, table, unique, useServer, user } from "./support/server";

useServer();

const image = { assetId: "a".repeat(64), name: "orc.png", mime: "image/png", size: 1234 };
const MODEL = "ab".repeat(32), OTHER = "cd".repeat(32);

describe("attacks", () => {
  const attack = (p: Person, a: object = {}) => p.ack("chat:attack", { label: "Aria: Sword", hit: "1d20+7", threat: 20, times: 2, ...a });
  const damage = (p: Person, d: object = {}) => p.ack("chat:damage", { label: "Aria: Sword", damage: "1d8+2", ...d });
  async function seats() {
    const gm = await user("gm"), t = await table(gm), ann = await member(gm, t, "player");
    for (const p of [gm, ann]) await p.enter(t);
    const said = gm.listen("chat:message");
    /** What was rolled since the last time; not too fast for the chat. */
    const heard = async (): Promise<any[]> => {
      await pause(800);
      expect(await gm.ack("chat:send", { text: "." })).toEqual({ ok: true });
      return said.splice(0).filter(m => m.result).map(m => m.result);
    };
    const rules = async (c: object) => expect(await gm.ack("settings:set", { system: { criticals: { threat: 2, sheetThreat: false, effect: "dice", times: 3, sheetTimes: false, confirm: false, missOn1: true, ...c } } })).toEqual({ ok: true });
    /** To hit, until the d20 shows no 1: what it said. */
    const strike = async (a: object = {}): Promise<any[]> => {
      for (;;) {
        expect(await attack(ann, a)).toEqual({ ok: true });
        const hit = await heard();
        if (hit[0].parts[0].rolls[0].value > 1) return hit;
        expect(hit.map(r => r.label)).toEqual([expect.stringMatching(/^Aria: .* \(natural 1: a miss\)$/)]);
      }
    };
    /** …and then its damage. */
    const both = async (a: object = {}, d: object = {}): Promise<any[]> => {
      const hit = await strike(a);
      expect(await damage(ann, d)).toEqual({ ok: true });
      return [...hit, ...(await heard())];
    };
    return { gm, t, ann, heard, rules, strike, both };
  }
  const labels = (rolls: any[]) => rolls.map(r => [r.expression, r.label]);

  it("are rolled apart from their damage; a critical waits for it, and counts once", async () => {
    const { gm, ann, heard, rules, strike } = await seats();
    await damage(ann);
    expect(labels(await heard())).toEqual([["1d8+2", "Aria: Sword damage"]]);
    await rules({});
    expect(labels(await strike())).toEqual([["1d20+7", "Aria: Sword (critical!)"]]);
    // not another attack's, nor another person's
    await damage(ann, { label: "Aria: Bow" });
    await damage(gm);
    expect(labels(await heard())).toEqual([["1d8+2", "Aria: Bow damage"], ["1d8+2", "Aria: Sword damage"]]);
    // also when something else was rolled to hit meanwhile
    await rules({ threat: 20 });
    while ((await strike())[0].label !== "Aria: Sword");
    await damage(ann, { damage: "d6+2d8+3" });
    expect(labels(await heard())).toEqual([["3d6+6d8+3", "Aria: Sword damage (critical ×3)"]]);
  }, 60_000);
  it("may share their damage", async () => {
    const { ann, heard, rules, strike } = await seats();
    await rules({});
    await strike({ label: "Aria: Axe (+2)", of: "Aria: Axe" });
    for (let i = 0; i < 2; i++) await damage(ann, { label: "Aria: Axe" });
    expect(labels(await heard())).toEqual([["3d8+2", "Aria: Axe damage (critical ×3)"], ["1d8+2", "Aria: Axe damage"]]);
  }, 60_000);
  it("follow the game's rules, as those who run the table chose them", async () => {
    const { gm, t, ann, rules, both } = await seats();
    expect((await ann.ack("settings:set", { system: { criticals: {} } })).ok).toBe(false);
    await rules({});
    expect((await both())[1]).toMatchObject({ expression: "3d8+2", label: "Aria: Sword damage (critical ×3)" });
    await rules({ effect: "all" });
    expect((await both({}, { damage: "1d8+2d6-1" }))[1].expression).toBe("3d8+6d6-3");
    await rules({ effect: "most", times: 2 });
    expect((await both({}, { damage: "1d8+2d6+3" }))[1].expression).toBe("1d8+2d6+3+20");
    await rules({ effect: "none" });
    expect((await both())[1]).toMatchObject({ expression: "1d8+2", label: "Aria: Sword damage (critical)" });
    await rules({ effect: "total", times: 2 });
    const [, total] = await both();
    expect(total).toMatchObject({ expression: "1d8+2", times: 2, total: 2 * (total.parts[0].subtotal + 2) });
    await rules({ confirm: true });
    expect((await both()).map(r => r.label)).toEqual(["Aria: Sword (a threat!)", "Aria: Sword (to confirm)", "Aria: Sword damage", "Aria: Sword damage, if confirmed (critical ×3)"]);
    await rules({ confirm: true, effect: "none" });
    expect((await both()).map(r => r.label)).toEqual(["Aria: Sword (a threat!)", "Aria: Sword (to confirm)", "Aria: Sword damage"]);
    // the sheet's own, when it counts
    await rules({ threat: 20, sheetThreat: true, times: 2, sheetTimes: true });
    expect((await both({ threat: 2, times: 4 }))[1].expression).toBe("4d8+2");
    expect((await both({ threat: 2, times: 2 }))[1].expression).toBe("2d8+2");
    expect((await both({ threat: 2 }, { damage: "60d6" }))[1]).toMatchObject({ expression: "60d6", times: 2 });       // 120 would be too many
    // kept, and cleaned
    expect(await gm.ack("settings:set", { system: { criticals: { threat: 99, times: "x", effect: "explode", confirm: "yes" } } })).toEqual({ ok: true });
    expect((await gm.ask("room:join", { session_id: t }, "system:state")).system).toMatchObject({ rolls: { count: 1, die: 20, way: "total", success: 10, advantage: true, explode: false }, criticals: { threat: 20, sheetThreat: true, effect: "dice", times: 2, sheetTimes: true, confirm: false, missOn1: false }, measures: { unit: "ft", diagonals: "one" }, effects: [] });
  }, 60_000);
  it("keeps the master's effects for everyone at the table to pick", async () => {
    const gm = await user("gm"), t = await table(gm), player = await member(gm, t, "player");
    await gm.enter(t); await player.enter(t);
    const effects = async () => (await player.ask("room:join", { session_id: t }, "system:state")).system.effects;
    const blessed = { name: "Blessed", mods: [{ rollable: "Fortitude", value: 2 }, { rollable: "Will", value: 0 }] };
    expect(await gm.ack("settings:set", { effects: { put: [blessed, { name: "  ", mods: [] }, { name: "blessed", mods: [] }], drop: [] } })).toEqual({ ok: true });
    expect(await effects()).toEqual([{ name: "Blessed", mods: [{ rollable: "Fortitude", value: 2 }] }]);
    // another master's book adds to it; the rules don't touch it
    await gm.ack("settings:set", { effects: { put: [{ name: "Slowed", mods: [{ rollable: "Initiative", value: -5000 }] }], drop: [] } });
    await gm.ack("settings:set", { system: { measures: { unit: "m", diagonals: "one" }, effects: [] } });
    expect(await effects()).toEqual([{ name: "Slowed", mods: [{ rollable: "Initiative", value: -999 }] }, { name: "Blessed", mods: [{ rollable: "Fortitude", value: 2 }] }]);
    // renamed: the old name goes
    await gm.ack("settings:set", { effects: { put: [{ name: "Holy", mods: [] }], drop: ["blessed"] } });
    expect((await effects()).map((e: { name: string }) => e.name)).toEqual(["Holy", "Slowed"]);
    expect((await player.ack("settings:set", { effects: { put: [], drop: ["Holy"] } })).ok).toBe(false);
    // `set`: the whole list, in its order (a system loaded in place of the table's)
    await gm.ack("settings:set", { effects: { set: [{ name: "Slowed", mods: [] }, { name: "Shaken", mods: [{ rollable: "Will", value: -2 }] }] } });
    expect(await effects()).toEqual([{ name: "Slowed", mods: [] }, { name: "Shaken", mods: [{ rollable: "Will", value: -2 }] }]);
    await gm.ack("settings:set", { effects: { set: [] } });
    expect(await effects()).toEqual([]);
  }, 60_000);
  it("has its distances measured as the game says, on all its maps", async () => {
    const gm = await user("gm"), t = await table(gm);
    await gm.enter(t);
    await gm.ask("grid:confirm", { width: 50, perCell: 10, unit: "m", diagonals: "double" }, "grid:confirm:success");
    expect(await gm.ack("settings:set", { system: { measures: { unit: "m", diagonals: "alternate" } } })).toEqual({ ok: true });
    const measures = async () => (await gm.ask("room:join", { session_id: t }, "system:state")).system.measures;
    expect(await measures()).toEqual({ unit: "m", diagonals: "alternate" });
    const { grid } = await gm.ask("grid:confirm", { width: 60, perCell: 1.5, unit: "ft", diagonals: "one" }, "grid:confirm:success");
    expect(grid).toMatchObject({ width: 60, unit: "m", diagonals: "alternate" });
    await gm.ack("settings:set", { system: { measures: { unit: "leagues", diagonals: 7 } } });
    expect(await measures()).toEqual({ unit: "ft", diagonals: "one" });
    expect((await gm.ask("room:join", { session_id: t }, "map:enter")).grid).toMatchObject({ width: 60, unit: "ft", diagonals: "one" });
  }, 60_000);
  it("is rolled as the table's game is", async () => {
    const gm = await user("gm"), t = await table(gm), player = await member(gm, t, "player");
    await gm.enter(t); await player.enter(t);
    const rules = (rolls: unknown, criticals: unknown = {}) => gm.ack("settings:set", { system: { rolls, criticals: { effect: "dice", times: 2, missOn1: false, ...criticals as object } } });
    const said = async (text: string) => { const m = player.next("chat:message"); expect(await player.ack("chat:send", { session_id: t, text })).toEqual({ ok: true }); return (await m).result; };
    const hit = async (a: object) => { const m = player.next("chat:message"); expect(await attack(player, a)).toEqual({ ok: true }); return (await m).result; };
    expect((await said("/r adv +7 stealth"))).toMatchObject({ expression: "2d20kh1+7", label: "stealth" });
    // under a number
    expect(await rules({ die: 100, way: "under" }, { threat: 99 })).toEqual({ ok: true });
    expect(await said("/r 45 spot")).toMatchObject({ expression: "1d100<=45", label: "spot", goal: { op: "<=", value: 45 } });
    expect(await said("/r 100")).toMatchObject({ goal: { passed: true } });
    expect((await hit({ hit: "1d100<=0", label: "Aria: Sword" })).label).toBe("Aria: Sword");                     // it failed: no critical
    expect(await attack(player, { hit: "1d20+2" })).toMatchObject({ ok: false });
    // a pool: those that succeed
    expect(await rules({ die: 10, way: "pool", success: 8 })).toEqual({ ok: true });
    const six = await said("/r 6 brawl");
    expect(six).toMatchObject({ expression: "6d10>=8", goal: { op: ">=", value: 8, each: true } });
    expect(six.total).toBe(six.parts[0].rolls.filter((d: { value: number }) => d.value >= 8).length);
    expect(six.goal.passed).toBe(six.total > 0);
    expect((await hit({ hit: "5d10>=8", label: "Aria: Sword" })).label).toBe("Aria: Sword");
    expect(await damage(player, { damage: "5d10>=8" })).toMatchObject({ ok: false });
    // everyone at the table knows
    expect((await player.ask("room:join", { session_id: t }, "system:state")).system.rolls).toMatchObject({ die: 10, way: "pool", success: 8 });
  }, 60_000);
  it("refuses what isn't one", async () => {
    const gm = await user("gm"), t = await table(gm), far = await user("far");
    await gm.enter(t);
    for (const a of [{ hit: "" }, { hit: "7" }, { hit: "1d6" }, { hit: "1d20+2 sneaky" }, { hit: null }]) expect(await attack(gm, a)).toMatchObject({ ok: false });
    for (const d of ["", "lots", "1d8 fire", "999d6", null]) expect(await damage(gm, { damage: d })).toMatchObject({ ok: false });
    for (const roll of [attack, damage]) expect(await roll(far)).toEqual({ ok: false, error: "You're not at this table" });
  });
});

describe("corrections", () => {
  async function sheet() {
    const gm = await user("gm"), t = await table(gm), [ann, bob, master] = [await member(gm, t, "player"), await member(gm, t, "player"), await member(gm, t, "master")];
    for (const p of [gm, ann, bob, master]) await p.enter(t);
    const { character } = (await ann.http("POST", "/api/characters", { name: unique("Aria"), publicSheet: true })).body;
    await ann.ack("token:add", { asset: image, name: "Aria", character: character.id });
    const at = (model = MODEL) => `/api/session-character/${t}/${character.id}/marks/${model}`;
    const marks = async (p: Person, model = MODEL) => (await p.http("GET", at(model))).body.marks;
    const mark = (p: Person, field: unknown, m: unknown, model = MODEL) => p.http("PATCH", at(model), { field, mark: m });
    return { gm, t, ann, bob, master, character, marks, mark };
  }
  it("of the owner go with them; of the table are for everyone's sheets there; the owner has the last word", async () => {
    const { gm, t, ann, bob, master, marks, mark } = await sheet();
    expect(await marks(bob)).toEqual({});
    expect((await mark(master, "total1", { kind: "d20", label: "Luck" })).body.marks).toEqual({ total1: { kind: "d20", label: "Luck" } });
    await mark(master, "total2", { kind: "none" });
    await mark(ann, "total2", { kind: "dice" });
    for (const p of [gm, ann, bob]) expect(await marks(p)).toEqual({ total1: { kind: "d20", label: "Luck" }, total2: { kind: "dice" } });
    expect(await marks(ann, OTHER)).toEqual({});
    await mark(ann, "total2", null);
    expect(await marks(bob)).toEqual({ total1: { kind: "d20", label: "Luck" }, total2: { kind: "none" } });
    // another sheet of the same model, at the same table
    const { character } = (await bob.http("POST", "/api/characters", { name: unique("Bo") })).body;
    await bob.ack("token:add", { asset: image, name: "Bo", character: character.id });
    expect((await bob.http("GET", `/api/session-character/${t}/${character.id}/marks/${MODEL}`)).body.marks.total1).toEqual({ kind: "d20", label: "Luck" });
    expect(await query("SELECT COUNT(*) AS n FROM sheet_marks WHERE session_id = ?", [t])).toEqual([{ n: 1 }]);
  });
  it("only by the owner and those who run the table, and only real ones", async () => {
    const { gm, t, ann, bob, marks, mark } = await sheet(), gus = await guest(gm, t);
    for (const p of [bob, gus]) expect((await mark(p, "x", { kind: "d20" })).status).toBe(403);
    expect((await mark(await user("far"), "x", { kind: "d20" })).status).toBe(403);
    for (const [field, m] of [["", { kind: "d20" }], ["x".repeat(201), { kind: "d20" }], ["__proto__", { kind: "d20" }], [7, { kind: "d20" }], ["x", { kind: "magic" }], ["x", 7], ["x", undefined]])
      expect((await mark(ann, field, m)).status).toBe(400);
    expect((await mark(ann, "x", { kind: "d20" }, "nope")).status).toBe(400);
    expect((await mark(ann, "x", { kind: "d20", label: "L".repeat(99), other: 1 })).body.marks.x).toEqual({ kind: "d20", label: "L".repeat(60) });
    expect(Object.keys(await marks(gm))).toEqual(["x"]);
  });
});

describe("what's written in a sheet", () => {
  async function sheet() {
    const gm = await user("gm"), t = await table(gm), [ann, bob, master] = [await member(gm, t, "player"), await member(gm, t, "player"), await member(gm, t, "master")];
    for (const p of [gm, ann, bob, master]) await p.enter(t);
    const { character } = (await ann.http("POST", "/api/characters", { name: unique("Aria"), publicSheet: true })).body;
    const pdf = await libraryItem(ann, "pdf", "Sheet"), picture = await libraryItem(ann, "image");
    for (const asset of [pdf, picture]) await ann.http("POST", `/api/characters/${character.id}/files`, { asset });
    await ann.ack("token:add", { asset: image, name: "Aria", character: character.id });
    const at = (asset = pdf) => `/api/session-character/${t}/${character.id}/values/${asset}`;
    const values = async (p: Person, asset = pdf) => (await p.http("GET", at(asset))).body.values;
    const write = (p: Person, v: unknown, asset = pdf) => p.http("PATCH", at(asset), { values: v });
    return { gm, t, ann, bob, master, character, pdf, picture, values, write };
  }
  it("field by field, by whoever may roll on it; everyone who sees it is told", async () => {
    const { gm, ann, bob, master, character, pdf, values, write } = await sheet(), told = bob.listen("sheet:values");
    expect(await values(bob)).toEqual({});
    expect((await write(ann, { Nome: "Aria", tAtak1: "9", forte: true })).body.values).toEqual({ Nome: "Aria", tAtak1: "9", forte: true });
    expect((await write(master, { tAtak1: "10", forte: null, notes: "a\r\nb\u0007c" })).body.values).toEqual({ Nome: "Aria", tAtak1: "10", notes: "a\nb c" });
    for (const p of [gm, ann, bob]) expect(await values(p)).toEqual({ Nome: "Aria", tAtak1: "10", notes: "a\nb c" });
    await pause(200);
    expect(told).toEqual([{ character: character.id, asset: pdf }, { character: character.id, asset: pdf }]);
    expect((await write(bob, { Nome: "Bob" })).status).toBe(403);
    expect((await write(await user("far"), { Nome: "Bob" })).status).toBe(403);
  });
  it("only real changes, to the sheet's own PDFs", async () => {
    const { ann, picture, write } = await sheet();
    for (const v of [{}, [], "x", null, { "": "x" }, { __proto__x: 1, x: 7 }, { x: { y: 1 } }, { ["x".repeat(201)]: "x" }])
      expect((await write(ann, v)).status).toBe(400);
    expect((await write(ann, { x: "x" }, picture)).status).toBe(404);
    expect((await write(ann, { x: "y".repeat(5000) })).body.values.x).toHaveLength(4000);
  });
});

describe("a sheet in its owner's profile", () => {
  it("is written in by its owner only, with the same values as at the tables, which are told", async () => {
    const gm = await user("gm"), t = await table(gm), bob = await member(gm, t, "player");
    const ann = await member(gm, t, "player");
    for (const p of [ann, bob]) await p.enter(t);
    const { character } = (await ann.http("POST", "/api/characters", { name: unique("Aria"), publicSheet: true })).body;
    const pdf = await libraryItem(ann, "pdf", "Sheet"), picture = await libraryItem(ann, "image");
    for (const asset of [pdf, picture]) await ann.http("POST", `/api/characters/${character.id}/files`, { asset });
    await ann.ack("token:add", { asset: image, name: "Aria", character: character.id });
    await flushScenes();
    const own = (asset = pdf) => `/api/characters/${character.id}/values/${asset}`, told = bob.listen("sheet:values");
    expect((await ann.http("PATCH", own(), { values: { Nome: "Aria" } })).body.values).toEqual({ Nome: "Aria" });
    expect((await ann.http("GET", own())).body.values).toEqual({ Nome: "Aria" });
    expect((await bob.http("GET", `/api/session-character/${t}/${character.id}/values/${pdf}`)).body.values).toEqual({ Nome: "Aria" });
    await pause(200);
    expect(told).toEqual([{ character: character.id, asset: pdf }]);
    expect((await bob.http("GET", own())).status).toBe(404);
    expect((await bob.http("PATCH", own(), { values: { Nome: "Bob" } })).status).toBe(404);
    expect((await ann.http("PATCH", own(picture), { values: { x: "x" } })).status).toBe(404);
  });

  it("keeps an export as it was converted, for its owner only, until the file goes", async () => {
    const ann = await user("ann"), bob = await user("bob");
    const { character } = (await ann.http("POST", "/api/characters", { name: unique("Aria") })).body;
    const file = await libraryItem(ann, "json", "Export"), own = `/api/character-shadows/${character.id}/${file}`;
    const add = () => ann.http("POST", `/api/characters/${character.id}/files`, { asset: file });
    await add();
    const sheet = JSON.stringify({ format: "criticaltable-sheet", version: 1, name: "Ária", sections: [], notes: "é".repeat(400_000) });
    expect((await ann.http("GET", own)).body).toEqual({ shadow: null });
    expect((await ann.http("POST", own, { sheet, by: "T20" })).status).toBe(200);
    expect((await ann.http("GET", own)).body).toEqual({ shadow: { sheet, by: "T20" } });
    for (const wrong of [undefined, 7, "x", "null", "{}", JSON.stringify({ format: "criticaltable-sheet", x: "x".repeat(1_000_000) })])
      expect((await ann.http("POST", own, { sheet: wrong, by: "" })).status).toBe(400);
    for (const m of ["GET", "POST"] as const) expect((await bob.http(m, own, m === "POST" ? { sheet, by: "" } : undefined)).status).toBe(404);
    await ann.http("DELETE", `/api/characters/${character.id}/files/${file}`);
    expect((await ann.http("GET", own)).status).toBe(404);
    await add();
    expect((await ann.http("GET", own)).body).toEqual({ shadow: null });
  });

  it("can be converted with the rules of a table its owner is at, no other's", async () => {
    const gm = await user("gm"), t = await table(gm), ann = await member(gm, t, "player"), bob = await user("bob");
    expect(await ann.http("GET", `/api/session-converters/${t}`)).toMatchObject({ status: 200, body: { converters: [] } });
    expect((await bob.http("GET", `/api/session-converters/${t}`)).status).toBe(403);
  });

  it("tells its owner where its PDF is kept, and forgets what was typed once it's written over", async () => {
    const ann = await user("ann"), bob = await user("bob");
    const make = async () => (await ann.http("POST", "/api/characters", { name: unique("Aria") })).body.character;
    const [one, two] = [await make(), await make()];
    const pdf = await libraryItem(ann, "pdf", "Sheet");
    for (const c of [one, two]) await ann.http("POST", `/api/characters/${c.id}/files`, { asset: pdf });
    await ann.http("PATCH", `/api/characters/${one.id}/values/${pdf}`, { values: { Nome: "Aria" } });
    const cloud = await ann.http("GET", `/api/characters/${one.id}/files/${pdf}/cloud`);
    expect(cloud.body).toEqual({ provider: "link", link: expect.stringContaining("https://example.test/"), others: 1, controlled: false });
    expect((await bob.http("GET", `/api/characters/${one.id}/files/${pdf}/cloud`)).status).toBe(404);
    expect((await bob.http("POST", `/api/characters/${one.id}/files/${pdf}/replaced`)).status).toBe(404);
    expect((await ann.http("POST", `/api/characters/${one.id}/files/${pdf}/replaced`)).status).toBe(200);
    expect((await ann.http("GET", `/api/characters/${one.id}/values/${pdf}`)).body.values).toEqual({});
  });
});

describe("a table that controls sheet changes", () => {
  async function controlled() {
    const gm = await user("gm"), t = await table(gm), [ann, master] = [await member(gm, t, "player"), await member(gm, t, "master")];
    for (const p of [gm, ann, master]) await p.enter(t);
    const { character } = (await ann.http("POST", "/api/characters", { name: unique("Aria") })).body;
    const pdf = await libraryItem(ann, "pdf", "Sheet"), other = await libraryItem(ann, "pdf", "Other");
    for (const asset of [pdf, other]) await ann.http("POST", `/api/characters/${character.id}/files`, { asset });
    await ann.http("PATCH", `/api/characters/${character.id}/values/${pdf}`, { values: { Nome: "Aria", hp: "10" } });
    await ann.ack("token:add", { asset: image, name: "Aria", character: character.id });
    await flushScenes();
    const audit = `/api/table-sheets/${t}`, own = `/api/characters/${character.id}/values/${pdf}`, atTable = `/api/session-character/${t}/${character.id}`;
    return { gm, t, ann, master, character, pdf, other, audit, own, atTable };
  }
  it("is switched by the table's owner and admins; its master and they see its characters", async () => {
    const { gm, ann, master, character, audit } = await controlled();
    expect((await master.http("PATCH", audit, { control: true })).status).toBe(403);
    expect((await ann.http("GET", audit)).status).toBe(403);
    expect((await gm.http("PATCH", audit, { control: true })).status).toBe(200);
    const seen = (await master.http("GET", audit)).body;
    expect(seen).toMatchObject({ control: true, manages: false, characters: [{ id: character.id, owner: ann.id }] });
    expect((await gm.http("GET", audit)).body.manages).toBe(true);
  });
  it("keeps the owner's changes as versions; the table shows the one its master picks", async () => {
    const { gm, ann, master, character, pdf, other, audit, own, atTable } = await controlled();
    await gm.http("PATCH", audit, { control: true });
    // the owner writes: the sheet as it was is the first version, the change a draft
    await ann.http("PATCH", own, { values: { hp: "7" } });
    await ann.http("PATCH", own, { values: { hp: "5" } });
    let a = (await master.http("GET", `${audit}/${character.id}`)).body;
    expect(a.versions.map((v: any) => v.draft)).toEqual([false, true]);
    expect((await ann.http("GET", own)).body.values).toEqual({ Nome: "Aria", hp: "5" });
    // the table shows the first one until one is picked
    expect((await master.http("GET", `${atTable}/values/${pdf}`)).body.values).toEqual({ Nome: "Aria", hp: "10" });
    expect((await master.http("GET", `${audit}/${character.id}/values/${pdf}?version=${a.versions[1].id}`)).body.values).toEqual({ Nome: "Aria", hp: "5" });
    a = (await master.http("POST", `${audit}/${character.id}/choice`, { asset: pdf, version: a.versions[1].id })).body;
    expect(a.choice).toEqual({ asset: pdf, version: a.versions[1].id });
    expect(a.versions.map((v: any) => v.draft)).toEqual([false, false]);
    expect((await ann.http("GET", `${atTable}/values/${pdf}`)).body.values).toEqual({ Nome: "Aria", hp: "5" });
    // a picked version stays: the next change is a new draft
    await ann.http("PATCH", own, { values: { hp: "1" } });
    expect((await master.http("GET", `${audit}/${character.id}`)).body.versions).toHaveLength(3);
    expect((await ann.http("GET", `${atTable}/values/${pdf}`)).body.values).toEqual({ Nome: "Aria", hp: "5" });
    // at the table only those who run it write, in the version it uses
    expect((await ann.http("PATCH", `${atTable}/values/${pdf}`, { values: { hp: "99" } })).status).toBe(403);
    expect((await master.http("PATCH", `${atTable}/values/${pdf}`, { values: { hp: "4" } })).body.values).toEqual({ Nome: "Aria", hp: "4" });
    expect((await ann.http("GET", own)).body.values).toEqual({ Nome: "Aria", hp: "1" });
    // the table sees only the file it uses; no file can be written over nor taken off
    expect((await ann.http("GET", atTable)).body.character).toMatchObject({ controlled: true, files: [{ id: pdf }] });
    expect((await ann.http("GET", `/api/characters/${character.id}/files/${pdf}/cloud`)).body.controlled).toBe(true);
    expect((await ann.http("POST", `/api/characters/${character.id}/files/${pdf}/replaced`)).status).toBe(403);
    expect((await ann.http("DELETE", `/api/characters/${character.id}/files/${pdf}`)).status).toBe(403);
    expect((await ann.http("DELETE", `/api/characters/${character.id}/files/${other}`)).status).toBe(403);   // none, while a table controls it
    // someone else's version isn't one of this sheet's
    expect((await master.http("POST", `${audit}/${character.id}/choice`, { asset: pdf, version: 999999 })).status).toBe(404);
    expect((await gm.http("GET", `${audit}/999999`)).status).toBe(404);
  });
  it("lets an owner who runs every table controlling the character take its files off", async () => {
    const { gm, t, audit } = await controlled();
    await gm.http("PATCH", audit, { control: true });
    const { character } = (await gm.http("POST", "/api/characters", { name: unique("Gm") })).body;
    const pdf = await libraryItem(gm, "pdf", "Old"), other = await libraryItem(gm, "pdf", "New");
    for (const asset of [pdf, other]) await gm.http("POST", `/api/characters/${character.id}/files`, { asset });
    await gm.ack("token:add", { asset: image, name: "Gm", character: character.id });
    await flushScenes();
    await gm.http("POST", `${audit}/${character.id}/choice`, { asset: pdf, version: null });
    expect((await gm.http("DELETE", `/api/characters/${character.id}/files/${pdf}`)).status).toBe(200);
    expect((await gm.http("GET", `/api/session-character/${t}/${character.id}`)).body.character.files).toMatchObject([{ id: other }]);
  });
});

describe("a table's model sheet", () => {
  it("is given to its players' new characters, only when it's a file of someone who runs the table", async () => {
    const gm = await user("gm"), t = await table(gm), ann = await member(gm, t, "player"), bob = await user("bob");
    for (const p of [gm, ann]) await p.enter(t);
    const model = await libraryItem(gm, "pdf", "Model"), theirs = await libraryItem(bob, "pdf", "Private");
    const { character } = (await ann.http("POST", "/api/characters", { name: unique("Aria") })).body;
    const give = (asset: number, session: string | null = t) => ann.http("POST", `/api/characters/${character.id}/files`, { asset, session });
    const use = (asset: number) => gm.ack("settings:set", { system: { model: { asset, title: "Model.pdf", type: "pdf" } } });
    expect((await give(model)).status).not.toBe(200);              // not the table's model yet
    expect(await use(model)).toEqual({ ok: true });
    expect((await give(model, null)).status).not.toBe(200);   // said at which table
    const given = await give(model);
    expect(given.status).toBe(200);
    expect(given.body.character.files).toMatchObject([{ id: model }]);
    // a master can't hand out someone else's file by naming it
    expect(await use(theirs)).toEqual({ ok: true });
    expect((await give(theirs)).status).not.toBe(200);
  });
});
