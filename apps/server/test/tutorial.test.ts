import fs from "fs";
import os from "os";
import path from "path";
import { describe, expect, it } from "vitest";
import { siteSource } from "../src/features/cloud/files";
import { createTutorialService, mapFor, readyMade } from "../src/features/tutorial/tutorial.service";

describe("tutorial copy of a map", () => {
  const map: any = {
    id: "m1", name: "Fazenda", background: null, pictures: [], walls: [{ id: "w1" }], entrance: null, grid: null, fight: { order: [{ id: "t1", init: 3 }, { id: "t2", init: 9 }], turn: "t2", round: 2 }, fog: null, light: "normal",
    tokens: [
      { id: "t1", name: "Galinha", owner: "u:1", res: { "10": { value: 5, max: 5 }, "11": { value: 2 } }, effects: [{ id: "e", name: "Escudo", turns: 2, by: "u:1", gave: { "10": 3 }, upkeep: { "12": 1 } }] },
      { id: "t2", name: "Porta", owner: "u:12", res: {} },
    ],
    drawings: [{ id: "d", owner: "u:1", aim: { msg: 1, wait: [], res: [10, 99] } }],
  };
  const ids = new Map([[10, 50], [11, 51], [12, 52]]);
  const c = mapFor(map, ids, "u:1", "u:7");

  it("gets a new id and keeps the rest", () => {
    expect(c.id).not.toBe("m1");
    expect(c.walls).toEqual([{ id: "w1" }]);
    expect(map.tokens[0].owner).toBe("u:1");          // the template is untouched
  });
  it("drops a left-behind token from the turn order", () => {
    expect(c.fight).toEqual({ order: [{ id: "t1", init: 3 }], turn: null, round: 0 });
  });
  it("renumbers resources on tokens, effects and areas", () => {
    expect(c.tokens[0]!.res).toEqual({ "50": { value: 5, max: 5 }, "51": { value: 2 } });
    expect(c.tokens[0]!.effects![0]).toMatchObject({ gave: { "50": 3 }, upkeep: { "52": 1 } });
    expect((c.drawings[0] as any).aim[0].res).toEqual([50]);
  });
  it("gives the template owner's things to the master, and leaves players' tokens", () => {
    expect(c.tokens[0]!.owner).toBe("u:7");
    expect(c.tokens[0]!.effects![0]!.by).toBe("u:7");
    expect(c.tokens.map(t => t.name)).toEqual(["Galinha"]);     // a player's token stays behind
    expect((c.drawings[0] as any).owner).toBe("u:7");
  });
});

describe("a guest's ready-made character", () => {
  const map: any = {
    id: "m1", name: "Fazenda", background: null, pictures: [], walls: [], entrance: null, grid: null, fight: null, fog: null, light: "normal", drawings: [],
    tokens: [
      { id: "t1", name: "Lobo", owner: "u:1", kind: "monster", character: 39, res: {} },
      { id: "t2", name: "Arqueira", owner: "u:1", kind: "pc", character: 40, res: {} },
      { id: "t3", name: "Guerreiro", owner: "u:1", kind: "pc", character: 42, res: {} },
    ],
  };
  it("is the first PC with a sheet on the map the table opens on", () => {
    expect(readyMade({ maps: [{ ...map, id: "m0", tokens: [] }, map], active: "m1" }, "u:1")?.name).toBe("Arqueira");
    expect(readyMade({ maps: [map], active: null }, "u:2")).toBeNull();
  });
  it("is the guest's, with their own copy of the character; the rest stays the master's", () => {
    const c = mapFor(map, new Map(), "u:1", "u:7", { key: "g:abc", token: "t2", character: 41 });
    expect(c.tokens.map(t => [t.name, t.owner, t.character])).toEqual([["Lobo", "u:7", 39], ["Arqueira", "g:abc", 41], ["Guerreiro", "u:7", 42]]);
  });
});

describe("the site's own files (the tutorial library's)", () => {
  const dir = path.join(os.tmpdir(), `ct-site-${process.pid}`);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "Hero.json"), '{"format":"criticaltable-sheet"}');
  const site = siteSource(dir);

  it("gives a file of its folder, typed by its ending", async () => {
    expect(await site.check(0, "Hero.json")).toBe(true);
    const r = await site.open(0, "Hero.json");
    expect(r.headers.get("content-type")).toBe("application/json");
    expect(await r.text()).toContain("criticaltable-sheet");
  });
  it("gives nothing outside it, nor a file it doesn't serve", async () => {
    for (const bad of ["../Hero.json", "sub/Hero.json", "..", ".env", "Hero.exe", ""]) expect(await site.check(0, bad)).toBe(false);
    expect((await site.open(0, "../../package.json")).status).toBe(404);
  });
});

describe("taking a tutorial library file", () => {
  const items: any[] = [{ id: 1, owner: 7, provider: "site", link: "Hero.json", type: "json", title: "Hero", extension: "json", takenDown: false }];
  const library: any = {
    find: async (id: number) => items.find(i => i.id === id) ?? null,
    findFile: async (owner: number, provider: string, link: string) => items.find(i => i.owner === owner && i.provider === provider && i.link === link) ?? null,
    add: async (i: any) => { items.push({ ...i, id: items.length + 1 }); return items.length; },
    remove: async () => true,
  };
  const repo: any = { setting: async (n: string) => (n === "tutorial_master" ? "7" : null) };
  const tutorial = createTutorialService({ repo, library, dir: ".", maps: {} as any, store: {} as any, access: {} as any, log: async () => {} });

  it("makes the player's own copy once", async () => {
    const id = await tutorial.take(3, 1);
    expect(items.find(i => i.id === id)).toMatchObject({ owner: 3, provider: "site", link: "Hero.json", type: "json" });
    expect(await tutorial.take(3, 1)).toBe(id);
  });
  it("takes only the tutorial account's site files", async () => {
    items.push({ id: 9, owner: 5, provider: "site", link: "Other.json", type: "json", title: "x", extension: "json", takenDown: false });
    await expect(tutorial.take(3, 9)).rejects.toThrow();
    await expect(tutorial.take(3, 2)).rejects.toThrow();          // the player's copy isn't the tutorial's
  });
});

describe("trying the tutorial as a guest", () => {
  const made: any[] = [];
  const repo: any = {
    setting: async (n: string) => ({ tutorial_master: "7", tutorial_table: "tpl" } as any)[n] ?? null,
    table: async () => ({ session_id: "tpl", user_id: 2, name: "T", tutorial_for: null }),
    copyRows: async (_from: string, to: string, _owner: number, player: any) => { made.push({ to, player }); return new Map(); },
    copyOfGuest: async (id: string) => made.find(m => m.player.guest?.id === id)?.to ?? null,
    removeCopy: async () => {},
  };
  const maps: any = { load: async () => ({ maps: [] }), saveMap: async () => {}, saveTable: async () => {} };
  const tutorial = createTutorialService({ repo, maps, library: {} as any, dir: ".", store: { flushOne: async () => {}, forget: () => {} }, access: {} as any, log: async () => {} });

  it("makes a copy the guest plays, and gives the same one back to them", async () => {
    const first = await tutorial.tryAsGuest(undefined, "Ana");
    expect(first.guest.name).toBe("Ana");
    expect(made).toEqual([{ to: first.sessionId, player: { guest: first.guest } }]);
    expect(await tutorial.tryAsGuest(first.guest, "x")).toEqual(first);
    expect(made).toHaveLength(1);
  });
  it("names a guest who gave no name, and makes a new one for a guest of another table", async () => {
    const other = await tutorial.tryAsGuest({ id: "g-elsewhere", name: "Bo" }, "");
    expect(other.guest.name).toBe("Guest");
    expect(other.guest.id).not.toBe("g-elsewhere");
  });
});
