// How far characters see: each player only gets the monsters within their own sight, or the party's.
import { describe, expect, it } from "vitest";
import { MOST_VISION, carriedLights, cleanEffectLight, cleanEffectVision, cellsSeen, cleanVision, DEFAULT_GRID, effectZones, inSight, lightAt } from "@criticaltable/shared";
import { flushScenes, Person, guest, member, pause, query, table, useServer, user } from "./support/server";

useServer();

const image = { assetId: "a".repeat(64), name: "orc.png", mime: "image/png", size: 1234 };
const tokens = async (p: Person, t: string) => (await p.ask("token:list", { session_id: t }, "token:all")).tokens as any[];
const names = async (p: Person, t: string) => (await tokens(p, t)).map(x => x.name).sort();
const fightNames = async (p: Person, t: string, all: any[]) =>
  ((await p.ask("fight:get", { session_id: t }, "fight:state")) as any).order.map((f: any) => all.find(x => x.id === f.id)?.name);
const light = (p: Person, l: unknown) => p.ack("map:light", { light: l });
/** Cells are 70 px and 5 ft. */
async function put(p: Person, t: string, name: string, cell: number) {
  expect(await p.ack("token:add", { asset: image, name, x: cell * 70, y: 0 })).toEqual({ ok: true });
  return (await tokens(p, t)).find(k => k.name === name) as any;
}
const see = (p: Person, id: string, dark: number | null, twilight: number | null = null) => p.ack("token:update", { id, patch: { vision: { normal: null, twilight, dark } } });

/** Ann's dwarf stands at cell 0, Bob's human at cell 20; monsters at 3, 10 and 22. */
async function party() {
  const gm = await user("gm"), t = await table(gm);
  const [ann, bob, watcher] = [await member(gm, t, "player"), await member(gm, t, "player"), await member(gm, t, "spectator")];
  for (const p of [gm, ann, bob, watcher]) await p.enter(t);
  const dwarf = await put(ann, t, "Dwarf", 0), human = await put(bob, t, "Human", 20);
  const rat = await put(gm, t, "Rat", 3), bat = await put(gm, t, "Bat", 10), owl = await put(gm, t, "Owl", 22);
  return { gm, t, ann, bob, watcher, dwarf, human, rat, bat, owl };
}
const EVERYONE = ["Bat", "Dwarf", "Human", "Owl", "Rat"];

describe("the rules", () => {
  it("from a token's edge on, in all directions, in the grid's unit", () => {
    const grid = { ...DEFAULT_GRID, width: 10, height: 10, perCell: 1.5, unit: "m" as const };
    expect(cellsSeen({ size: 2, vision: { normal: null, twilight: 9, dark: 0 } }, "twilight", grid)).toBe(7);
    expect([cellsSeen({ size: 1 }, "dark", grid), cellsSeen({ size: 1, vision: { normal: null, twilight: 9, dark: 0 } }, "dark", grid)]).toEqual([null, 0.5]);
    // the table's standard fills an empty box, and only an empty one
    const standard = { normal: null, twilight: 6, dark: 3 };
    expect([cellsSeen({ size: 1 }, "dark", grid, standard), cellsSeen({ size: 1, vision: { normal: null, twilight: 9, dark: null } }, "twilight", grid, standard), cellsSeen({ size: 1 }, "normal", grid, standard)]).toEqual([2.5, 6.5, null]);
    const eye = { id: "e", cells: 2.5 }, at = { x: 50, y: 50, size: 1 };
    const sees = (x: number, y: number, size = 1) => inSight([eye], id => (id === "e" ? at : undefined), grid, { x, y, size });
    expect([sees(70, 50), sees(80, 50), sees(50, 30), sees(70, 70), sees(80, 50, 1), sees(20, 20, 2)]).toEqual([true, false, true, false, false, false]);
    expect(sees(20, 40, 2)).toBe(true);                         // any cell of it
    expect([inSight(null, () => undefined, grid, at), inSight([], () => undefined, grid, at)]).toEqual([true, false]);
    expect(cleanVision({ normal: "30", twilight: -4, dark: "x", else: 1 })).toEqual({ normal: 30, twilight: 0, dark: null });
  });
  it("on diamonds and hexagons, in their cells", () => {
    const iso = { ...DEFAULT_GRID, type: "isometric" as const, width: 100, height: 50 }, at = { x: -50, y: 0, size: 1 };
    const sees = (g: typeof DEFAULT_GRID, x: number, y: number) => inSight([{ id: "e", cells: 1 }], () => at, g, { x, y, size: 1 });
    expect([sees(iso, 0, 25), sees(iso, 0, -25), sees(iso, 50, 0)]).toEqual([true, true, false]);    // along a side; across one
    const hex = { ...DEFAULT_GRID, type: "hex" as const, width: 60, height: 52 };
    expect([sees(hex, -50, 45), sees(hex, -50, 47)]).toEqual([true, false]);                          // the next hexagon down is 45 below
  });
});

describe("what players see", () => {
  it("is everything until a limit is set, and depends on the light of the map", async () => {
    const { gm, t, ann, bob, dwarf, human } = await party();
    expect(await names(ann, t)).toEqual(EVERYONE);
    expect(await see(gm, dwarf.id, 30, 50)).toEqual({ ok: true });
    expect(await see(gm, human.id, 5, 10)).toEqual({ ok: true });
    expect(await names(ann, t)).toEqual(EVERYONE);              // there's light
    const got = ann.next("sight:state"), gone = ann.listen("token:removed"), lit = gm.next("light:state");
    expect(await light(gm, "dark")).toEqual({ ok: true });
    expect(await lit).toEqual({ light: "dark" });
    expect((await got).eyes).toEqual([{ id: dwarf.id, cells: 6.5 }]);
    expect(await names(ann, t)).toEqual(["Dwarf", "Human", "Rat"]);      // other characters always
    expect(await names(bob, t)).toEqual(["Dwarf", "Human"]);
    expect(gone).toHaveLength(2);
    await light(gm, "twilight");
    expect(await names(ann, t)).toEqual(["Bat", "Dwarf", "Human", "Rat"]);
    expect(await names(bob, t)).toEqual(["Dwarf", "Human", "Owl"]);
    await light(gm, "normal");
    expect(await names(bob, t)).toEqual(EVERYONE);
    expect(await names(gm, t)).toEqual(EVERYONE);
  });

  it("changes as they, or the monsters, move; nothing of the rest reaches them", async () => {
    const { gm, t, ann, bob, dwarf, human, rat, bat } = await party();
    await see(gm, dwarf.id, 30);
    await see(gm, human.id, 10);
    await light(gm, "dark");
    await pause();
    const all = { ann: [] as any[], bob: [] as any[] };
    ann.socket.onAny((e, d) => all.ann.push([e, d]));
    bob.socket.onAny((e, d) => all.bob.push([e, d]));
    const came = ann.next("token:added");
    await gm.ack("token:update", { id: bat.id, patch: { x: 5 * 70 } });
    expect(await came).toMatchObject({ name: "Bat", x: 350 });
    await gm.ack("token:update", { id: bat.id, patch: { x: 6 * 70, name: "Big bat" } });
    await gm.socket.emit("token:measure", { id: bat.id, points: [{ x: 1, y: 1 }, { x: 2, y: 2 }] });
    await gm.ack("effect:add", { id: rat.id, name: "blind", turns: null });
    await pause();
    expect(JSON.stringify(all.ann)).toContain("Big bat");
    expect(all.ann.map(x => x[0])).toContain("token:measured");
    for (const x of [bat.id, rat.id]) expect(all.bob.filter(([e]) => e !== "chat:message").map(x => JSON.stringify(x)).join()).not.toContain(x);
    const left = ann.next("token:removed");
    await ann.ack("token:update", { id: dwarf.id, patch: { x: -20 * 70 } });
    expect(await left).toMatchObject({ id: rat.id });
    expect(await names(ann, t)).toEqual(["Dwarf", "Human"]);
    // what they don't see isn't there for them
    expect(await ann.ack("effect:add", { id: rat.id, name: "x", turns: null })).toEqual({ ok: false, error: "That token is gone" });
    expect(await ann.ack("chat:send", { text: "/r effect:@Rat:burning" })).toMatchObject({ ok: false });
  });

  it("goes for the turn order too; what nobody in the party sees is only told to those who run the table", async () => {
    const { gm, t, ann, bob, watcher, dwarf, human, rat, bat, owl } = await party();
    await see(gm, dwarf.id, 30);
    await see(gm, human.id, 10);
    await light(gm, "dark");
    const all = await tokens(gm, t);
    for (const [id, init] of [[dwarf.id, 20], [rat.id, 15], [bat.id, 12], [owl.id, 10], [human.id, 5]]) await gm.ack("fight:set", { id, init });
    expect(await fightNames(ann, t, all)).toEqual(["Dwarf", "Rat", "Human"]);
    expect(await fightNames(bob, t, all)).toEqual(["Dwarf", "Owl", "Human"]);
    expect(await fightNames(watcher, t, all)).toEqual(["Dwarf", "Rat", "Owl", "Human"]);      // has no character: the party's
    expect(await fightNames(gm, t, all)).toHaveLength(5);
    const said = bob.listen("chat:message");
    await gm.ack("effect:add", { id: bat.id, name: "asleep", turns: null });
    await gm.ack("effect:add", { id: rat.id, name: "blind", turns: null });
    await pause();
    expect(said.map(m => m.body)).toEqual(["Rat: blind"]);
    const told = bob.next("fight:state");
    await gm.ack("token:update", { id: bat.id, patch: { x: 19 * 70 } });
    expect((await told).order.map((f: any) => all.find(x => x.id === f.id).name)).toEqual(["Dwarf", "Bat", "Owl", "Human"]);
  });

  it("is the whole party's when the master chooses so; also for those without a character there", async () => {
    const { gm, t, ann, bob, watcher, dwarf, human } = await party();
    await see(gm, dwarf.id, 30);
    await see(gm, human.id, 10);
    await light(gm, "dark");
    expect(await names(watcher, t)).toEqual(["Dwarf", "Human", "Owl", "Rat"]);
    const chosen = gm.next("settings:state");
    expect(await gm.ack("settings:set", { sharedSight: true })).toEqual({ ok: true });
    expect(await chosen).toMatchObject({ sharedSight: true });
    for (const p of [ann, bob]) expect(await names(p, t)).toEqual(["Dwarf", "Human", "Owl", "Rat"]);
    await gm.ack("settings:set", { sharedSight: false });
    expect(await names(bob, t)).toEqual(["Dwarf", "Human", "Owl"]);
    await bob.ack("token:remove", { id: human.id });
    expect(await names(bob, t)).toEqual(["Dwarf", "Rat"]);
  });

  it("spectators see the party's, or all that isn't hidden or fogged when the master chooses so", async () => {
    const { gm, t, ann, watcher, dwarf, human } = await party();
    await see(gm, dwarf.id, 30);
    await see(gm, human.id, 10);
    await light(gm, "dark");
    expect(await names(watcher, t)).toEqual(["Dwarf", "Human", "Owl", "Rat"]);
    const told = watcher.next("sight:state");
    expect(await gm.ack("settings:set", { spectatorsSeeAll: true })).toEqual({ ok: true });
    expect(await told).toEqual({ eyes: null });
    expect(await names(watcher, t)).toEqual(EVERYONE);
    expect(await names(ann, t)).toEqual(["Dwarf", "Human", "Rat"]);      // players keep their own sight
    expect(await ann.ack("settings:set", { spectatorsSeeAll: false })).toMatchObject({ ok: false });
    await gm.ack("settings:set", { spectatorsSeeAll: false });
    expect(await names(watcher, t)).toEqual(["Dwarf", "Human", "Owl", "Rat"]);
  });

  it("the fog still hides, also within sight; and going to another map", async () => {
    const { gm, t, ann, bob, dwarf, human } = await party();
    await see(gm, dwarf.id, 30);
    await see(gm, human.id, 10);
    await light(gm, "dark");
    const on = { cols: 300, rows: 100, cw: 10, ch: 10, x0: -500, y0: 0 };
    await gm.ack("fog:draw", { op: { kind: "all", cover: true, on } });
    expect(await names(ann, t)).toEqual(["Dwarf", "Human"]);
    await gm.ack("fog:draw", { op: { kind: "all", cover: false } });
    expect(await names(ann, t)).toEqual(["Dwarf", "Human", "Rat"]);
    const entered = [ann, bob].map(p => p.next("map:enter"));
    await gm.ack("map:add", { name: "Cave" });
    await light(gm, "dark");
    await put(gm, t, "Troll", 2);
    const { maps } = await gm.ask("room:join", { session_id: t }, "map:list");
    const cave = maps.find((m: any) => m.name === "Cave");
    expect(await gm.ack("map:show", { map: cave.id, tokens: [dwarf.id], at: { x: 35, y: 35 } })).toEqual({ ok: true });
    const [a, b] = await Promise.all(entered);
    expect(a).toMatchObject({ light: "dark", eyes: [{ id: dwarf.id, cells: 6.5 }] });
    expect(a.tokens.map((x: any) => x.name).sort()).toEqual(["Dwarf", "Troll"]);
    expect(b.tokens.map((x: any) => x.name).sort()).toEqual(["Dwarf", "Troll"]);      // without a character there: the party's
  });
});

describe("who sets it", () => {
  it("only those who run the table, and only for characters; it's kept", async () => {
    const { gm, t, ann, dwarf, human, rat } = await party();
    const no = { ok: false, error: "Only the owner, an admin or the master can do that" };
    expect(await see(ann, dwarf.id, 999)).toEqual(no);
    expect(await light(ann, "dark")).toEqual(no);
    expect(await ann.ack("settings:set", { sharedSight: true })).toEqual(no);
    expect(await see(gm, rat.id, 30)).toEqual({ ok: false, error: "That's only for characters" });
    for (const bad of [null, "bright", 7, {}]) expect(await light(gm, bad)).toMatchObject({ ok: false });
    const gus = await guest(gm, t);
    await gus.enter(t);
    expect(await light(gus, "dark")).toEqual(no);
    await see(gm, dwarf.id, 60, 0);
    await see(gm, human.id, 5, 5);
    await light(gm, "twilight");
    await gm.ack("settings:set", { sharedSight: true });
    await flushScenes();
    const [m] = await query("SELECT light, tokens FROM session_maps WHERE session_id = ?", [t]);
    const kept = (typeof m.tokens === "string" ? JSON.parse(m.tokens) : m.tokens).find((x: any) => x.name === "Dwarf");
    expect([m.light, kept.vision]).toEqual(["twilight", { normal: null, twilight: 0, dark: 60 }]);
    const [s] = await query("SELECT settings FROM session_scenes WHERE session_id = ?", [t]);
    expect(typeof s.settings === "string" ? JSON.parse(s.settings) : s.settings).toMatchObject({ sharedSight: true });
    // a spectator from now on: still that player's character, and their screen still follows
    await gm.socket.emit("members:setRole", { session_id: t, key: `u:${ann.id}`, role: "spectator" });
    await pause();
    const told = ann.next("sight:state");
    await see(gm, dwarf.id, 60, 10);
    expect((await told).eyes).toEqual([{ id: dwarf.id, cells: 2.5 }, { id: human.id, cells: 1.5 }]);
  });
});

describe("lights", () => {
  it("a light lets those who see it see what's in it, as far as they see in its light", async () => {
    const { gm, t, ann, rat, bat, dwarf, human } = await party();
    await see(gm, dwarf.id, 0, 0);
    await see(gm, human.id, 0, 0);
    await light(gm, "dark");
    expect(await names(ann, t)).toEqual(["Dwarf", "Human"]);
    // a lantern over the rat: 10 ft (2 cells) of normal light; Ann's dwarf sees without limit in it
    const told = ann.next("lights:state");
    expect(await gm.ack("map:lights", { lights: [{ id: "lantern", x: 3 * 70 + 35, y: 35, range: 10, level: "normal" }, { id: "bad", x: "?", y: 0, range: 5, level: "normal" }] })).toEqual({ ok: true });
    expect((await told).lights).toEqual([{ id: "lantern", x: 245, y: 35, range: 10, level: "normal" }]);
    expect(await names(ann, t)).toEqual(["Dwarf", "Human", "Rat"]);
    // in twilight, as far as one sees in twilight: the bat, 10 cells off, stays dark to a dwarf who sees 5 ft in it
    await gm.ack("map:lights", { lights: [{ id: "glow", x: 10 * 70 + 35, y: 35, range: 5, level: "twilight" }] });
    await see(gm, dwarf.id, 0, 5);
    expect(await names(ann, t)).toEqual(["Dwarf", "Human"]);
    await see(gm, dwarf.id, 0, 60);
    expect(await names(ann, t)).toEqual(["Bat", "Dwarf", "Human"]);
    expect(await gm.ack("map:lights", { lights: [] })).toEqual({ ok: true });
    expect((await ann.ack("map:lights", { lights: [] })) as any).not.toEqual({ ok: true });
    await flushScenes();
    const [m] = await query("SELECT lights FROM session_maps WHERE session_id = ?", [t]);
    expect(m.lights).toBeNull();
    void rat; void bat;
  });
});

describe("lights effects give, and lights for the whole scene", () => {
  it("a torch goes where its bearer goes; a whole-scene light reaches everywhere but behind walls", async () => {
    const { gm, t, ann, rat, dwarf, human } = await party();
    await see(gm, dwarf.id, 0, 0);
    await see(gm, human.id, 0, 0);
    await light(gm, "dark");
    expect(await gm.ack("settings:set", { effects: { put: [{ name: "Torch", mods: [], light: { level: "normal", range: 20 } }] } })).toEqual({ ok: true });
    expect(await names(ann, t)).toEqual(["Dwarf", "Human"]);
    // the rat carries it: 4 cells of light around it
    expect(await gm.ack("effect:add", { id: rat.id, name: "torch", turns: null })).toEqual({ ok: true });
    expect(await names(ann, t)).toEqual(["Dwarf", "Human", "Rat"]);
    // the dwarf carries it instead: the rat, 3 cells off, is in it; the bat, 10 off, isn't
    await gm.ack("effect:remove", { id: rat.id, effect: (await tokens(gm, t)).find(x => x.id === rat.id).effects[0].id });
    expect(await names(ann, t)).toEqual(["Dwarf", "Human"]);
    await gm.ack("effect:add", { id: dwarf.id, name: "Torch", turns: null });
    expect(await names(ann, t)).toEqual(["Dwarf", "Human", "Rat"]);
    // a whole-scene light: everything, until a wall stands in between
    await gm.ack("effect:remove", { id: dwarf.id, effect: (await tokens(gm, t)).find(x => x.id === dwarf.id).effects[0].id });
    await gm.ack("map:lights", { lights: [{ id: "sun", x: 35, y: 35, range: 0, level: "normal", all: true }] });
    expect(await names(ann, t)).toEqual(EVERYONE);
    await gm.ack("map:lights", { lights: [] });
    expect(await names(ann, t)).toEqual(["Dwarf", "Human"]);
  });
});

describe("painted twilight and darkness", () => {
  it("characters see there as in that light; a brighter light still helps; undone per layer", async () => {
    const { gm, t, ann, dwarf } = await party();
    await see(gm, dwarf.id, 10);                                                       // 10 ft (2 cells) in the dark
    expect(await names(ann, t)).toEqual(EVERYONE);
    // darkness over cells 0 to 5: the rat, 3 cells off, is beyond the dwarf's dark vision
    const on = { cols: 30, rows: 2, cw: 70, ch: 70, x0: 0, y0: 0 };
    expect((await gm.ack("fog:draw", { op: { kind: "rect", cover: true, layer: "dark", a: { x: 0, y: 0 }, b: { x: 420, y: 70 }, on } })) as any).toMatchObject({ ok: true });
    expect(await names(ann, t)).toEqual(["Bat", "Dwarf", "Human", "Owl"]);
    // a lantern on the rat
    await gm.ack("map:lights", { lights: [{ id: "lantern", x: 3 * 70 + 35, y: 35, range: 5, level: "normal" }] });
    expect(await names(ann, t)).toEqual(EVERYONE);
    await gm.ack("map:lights", { lights: [] });
    expect(await names(ann, t)).toEqual(["Bat", "Dwarf", "Human", "Owl"]);
    await flushScenes();
    const [m] = await query("SELECT shades FROM session_maps WHERE session_id = ?", [t]);
    expect(JSON.parse(typeof m.shades === "string" ? m.shades : JSON.stringify(m.shades)).dark.cols).toBe(30);
    // the fog's undo doesn't touch it; the darkness's does
    expect((await gm.ack("fog:undo", {})) as any).not.toEqual({ ok: true });
    expect((await gm.ack("fog:undo", { layer: "dark" })) as any).toMatchObject({ ok: true });
    expect(await names(ann, t)).toEqual(EVERYONE);
  });
});

describe("light, twilight and darkness from effects", () => {
  it("a kept area's effect overrules the map's light; darkness around a bearer; the darkest wins", () => {
    const grid = { ...DEFAULT_GRID, width: 70, height: 70, perCell: 5 };
    const book = [{ name: "Daylight", light: { level: "normal" as const, range: 0 } }, { name: "Gloom", light: { level: "dark" as const, range: 10 } }];
    const area = { kind: "circle" as const, points: [{ x: 350, y: 35 }, { x: 490, y: 35 }], effects: ["daylight"] };
    const lit = effectZones([area], [], book, grid);
    expect([lightAt("dark", null, { x: 350, y: 35 }, lit), lightAt("dark", null, { x: 700, y: 35 }, lit)]).toEqual(["normal", "dark"]);
    // a dwarf at cell 0 who sees nothing in the dark (`lit`, as the server gives it): the rat in the area's light, at cell 5, it sees
    const eye = [{ id: "d", cells: MOST_VISION, lit: { dark: 0.5 } }], dwarf = { x: 0, y: 0, size: 1 }, rat = { x: 350, y: 0, size: 1 };
    const sees = (base: "normal" | "dark", zones: ReturnType<typeof effectZones>) => inSight(eye, () => dwarf, grid, rat, [], [], base, null, zones);
    expect(sees("dark", lit)).toBe(true);
    // darkness around the rat on a lit map: it's gone; with both, the darkness wins
    const dark = effectZones([], [{ id: "r", ...rat, effects: [{ name: "Gloom" }] } as any], book, grid);
    expect(dark.length).toBe(1);
    expect(sees("normal", dark)).toBe(false);
    expect(lightAt("normal", null, { x: 385, y: 35 }, effectZones([area], [{ id: "r", ...rat, effects: [{ name: "Gloom" }] } as any], book, grid))).toBe("dark");
  });

  it("where they meet, the stronger wins, and the darker of equals; a strong light carried into darkness brightens it", () => {
    const grid = { ...DEFAULT_GRID, width: 70, height: 70, perCell: 5 }, rat = { x: 350, y: 0, size: 1 }, at = { x: 385, y: 35 };
    const L = (level: "normal" | "dark", range: number, strength?: number) => ({ light: { level, range, ...(strength ? { strength } : {}) } });
    const book = [{ name: "Torch", ...L("normal", 20) }, { name: "Darkness", ...L("dark", 15, 2) }, { name: "Glow", ...L("normal", 60, 2) }, { name: "Daylight", ...L("normal", 60, 3) }];
    const area = (name: string) => ({ kind: "circle" as const, points: [{ x: 385, y: 35 }, { x: 595, y: 35 }], effects: [name] });
    const at2 = (...names: string[]) => lightAt("normal", null, at, effectZones(names.map(area), [], book, grid));
    expect([at2("Darkness", "Torch"), at2("Darkness", "Glow"), at2("Darkness", "Daylight"), at2("Daylight", "Darkness")]).toEqual(["dark", "dark", "normal", "normal"]);
    // the rat stands in darkness; someone beside it carries a light
    const eye = [{ id: "d", cells: MOST_VISION, lit: { dark: 0.5 } }], zones = effectZones([area("Darkness")], [], book, grid);
    const sees = (...names: string[]) => {
      const bearer = { id: "b", x: 280, y: 0, size: 1, effects: names.map(name => ({ name })) } as any;
      return inSight(eye, () => ({ x: 0, y: 0, size: 1 }), grid, rat, [], carriedLights([bearer], book, grid), "normal", null, zones);
    };
    expect([sees(), sees("Torch"), sees("Glow"), sees("Daylight"), sees("Torch", "Daylight")]).toEqual([false, false, false, true, true]);
    expect(cleanEffectLight({ level: "dark", range: 10, strength: 99 })).toEqual({ level: "dark", range: 10, strength: 20 });
    expect(cleanEffectLight({ level: "dark", range: 10, strength: 0 })).toEqual({ level: "dark", range: 10 });
  });

  it("an effect lets its bearer see farther, never less far", () => {
    const grid = { ...DEFAULT_GRID, perCell: 5 }, book = [{ name: "Darkvision", vision: { twilight: 30, dark: 60 } }], effects = [{ name: "darkvision" }] as any;
    const far = (vision: any, l: "normal" | "twilight" | "dark", standard?: any) => cellsSeen({ size: 1, vision, effects }, l, grid, standard, book);
    expect([far({ twilight: 10, dark: 90 }, "twilight"), far({ twilight: 10, dark: 90 }, "dark"), far(undefined, "dark"), far(undefined, "dark", { normal: null, twilight: null, dark: 5 }), far({ normal: 20 }, "normal")]).toEqual([6.5, 18.5, null, 12.5, 4.5]);
    expect([cleanEffectVision({ twilight: "30", dark: 0, x: 3 }), cleanEffectVision({}), cleanEffectVision(null)]).toEqual([{ twilight: 30 }, undefined, undefined]);
  });
});
