// A bestiary: one file with many monsters, each a character's sheet by its name.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Person, flushScenes, libraryItem, member, query, table, unique, useServer, user } from "./support/server";

useServer();

const goblin = { format: "criticaltable-sheet", title: "Goblin", sections: [{ title: "Combat", fields: [{ name: "HP", value: "7" }] }] };
const file = (names = ["Goblin", "Orc"]) => JSON.stringify({ format: "criticaltable-bestiary", version: 1, name: "Test monsters",
  monsters: names.map(name => ({ name, keywords: ["CR 1"], sheet: { ...goblin, title: name } })) });
const WEB = "https://example.com/bestiary.json";

let served = "", asked = 0;
const realFetch = globalThis.fetch;
beforeEach(() => {
  served = file(); asked = 0;
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input: any, init?: any) => {
    const url = String(input?.url ?? input);
    if (url.startsWith("http://127.0.0.1")) return realFetch(input, init);
    asked++;
    return new Response(served, { headers: { "Content-Type": "application/json" } });
  });
});
afterEach(() => { vi.restoreAllMocks(); });

const character = async (p: Person, name = unique("Goblin")) => (await p.http("POST", "/api/characters", { name, forToken: true })).body.character.id as number;
/** A bestiary in a person's own cloud. */
async function own(p: Person) {
  await query("INSERT INTO user_authorizations (user_id, provider, access_token, refresh_token, expires_at) VALUES (?, 'onedrive', 'a', 'r', NOW() + INTERVAL 60 MINUTE)", [p.id]);
  const id = await libraryItem(p, "json", "Mine");
  await query("UPDATE user_assets SET provider = 'onedrive', link = ? WHERE asset_id = ?", [unique("b"), id]);
  return id;
}

describe("a bestiary on the web", () => {
  const read = (p: Person, link = WEB, more = "") => p.http("GET", `/api/bestiary?link=${encodeURIComponent(link)}${more}`);
  it("is read once for a while, and again when asked", async () => {
    const p = await user(), link = `${WEB}?${unique("a")}`;
    expect((await read(p, link)).body).toMatchObject({ name: "Test monsters", monsters: [{ name: "Goblin" }, { name: "Orc" }] });
    served = file(["Troll"]);
    expect((await read(p, link)).body.monsters).toHaveLength(2);
    expect(asked).toBe(1);
    expect((await read(p, link, "&fresh=1")).body.monsters).toMatchObject([{ name: "Troll" }]);
  });
  it("says so when it isn't one, isn't a link, or nobody is logged in", async () => {
    const p = await user(), link = `${WEB}?${unique("b")}`;
    served = '{"format":"criticaltable-system"}';
    expect(await read(p, link)).toMatchObject({ status: 502, body: { error: "That file isn't a bestiary" } });
    served = file();
    expect((await read(p, link)).status).toBe(200);            // the failure wasn't remembered
    expect((await read(p, "goblins")).status).toBe(400);
    expect((await read(new Person())).status).toBe(401);
  });
});

describe("a monster's sheet", () => {
  it("is that monster's alone, by its name", async () => {
    const p = await user(), asset = await own(p), id = await character(p);
    const r = await p.http("POST", `/api/characters/${id}/files`, { asset, part: "orc" });
    expect(r.body.character.files).toMatchObject([{ id: asset, part: "orc" }]);
    expect((await p.http("GET", `/api/characters/${id}/files/${asset}`)).body).toMatchObject({ title: "Orc" });
    const other = await user("other");
    expect((await other.http("GET", `/api/characters/${id}/files/${asset}`)).status).toBe(404);
  });
  it("says so when the bestiary no longer has it", async () => {
    const p = await user(), asset = await own(p), id = await character(p);
    await p.http("POST", `/api/characters/${id}/files`, { asset, part: "Dragon" });
    expect(await p.http("GET", `/api/characters/${id}/files/${asset}`)).toMatchObject({ status: 404, body: "Dragon is no longer in the bestiary" });
  });
});

describe("a table's bestiary from a library", () => {
  it("is for those who run the table; its players neither read nor take it", async () => {
    const gm = await user("gm"), t = await table(gm), ann = await member(gm, t, "player"), asset = await own(gm);
    for (const p of [gm, ann]) await p.enter(t);
    expect(await gm.ack("settings:set", { system: { bestiaryFile: { asset, title: "Mine" } } })).toEqual({ ok: true });
    expect((await gm.http("GET", `/api/session-bestiary/${t}?asset=${asset}`)).body.monsters).toHaveLength(2);
    expect((await ann.http("GET", `/api/session-bestiary/${t}?asset=${asset}`)).status).toBe(403);
    const id = await character(ann);
    expect((await ann.http("POST", `/api/characters/${id}/files`, { asset, session: t, part: "Orc" })).status).toBe(400);
  });
  it("can't be someone else's private file", async () => {
    const gm = await user("gm"), t = await table(gm), bob = await user("bob"), asset = await own(bob);
    await gm.enter(t);
    await gm.ack("settings:set", { system: { ownBestiaries: [{ link: WEB }, { asset, title: "His" }] } });
    expect((await gm.http("GET", `/api/session-bestiary/${t}?asset=${asset}`)).status).toBe(404);
  });
});

describe("a bestiary on the shelf", () => {
  const share = (id: number, rule: string) => query("UPDATE user_assets SET share_rule = ?, json_kind = 'bestiary' WHERE asset_id = ?", [rule, id]);
  async function shelved() {
    const bob = await user("bob"), gm = await user("gm"), t = await table(gm), asset = await own(bob);
    await share(asset, "all");
    await gm.enter(t);
    await gm.ack("settings:set", { system: { bestiaries: [{ asset, title: "His" }] } });
    return { bob, gm, t, asset };
  }
  it("is read and placed by whoever runs the table, while it's shared", async () => {
    const { gm, t, asset } = await shelved(), id = await character(gm);
    const read = () => gm.http("GET", `/api/session-bestiary/${t}?asset=${asset}`), sheet = () => gm.http("GET", `/api/characters/${id}/files/${asset}`);
    expect((await read()).body.monsters).toHaveLength(2);
    expect((await gm.http("POST", `/api/characters/${id}/files`, { asset, session: t, part: "Orc" })).status).toBe(200);
    expect((await sheet()).body).toMatchObject({ title: "Orc" });
    await share(asset, "private");
    expect(await read()).toMatchObject({ status: 404, body: { error: "This bestiary is no longer shared" } });
    expect((await sheet()).status).toBe(404);
    expect((await gm.http("GET", `/api/media/asset/${asset}/preview`)).status).toBe(404);      // nor the whole file, for having one of its monsters
    const other = await character(gm);
    expect((await gm.http("POST", `/api/characters/${other}/files`, { asset, session: t, part: "Orc" })).status).toBe(400);
  });
  it("isn't the players'", async () => {
    const { gm, t, asset } = await shelved(), ann = await member(gm, t, "player"), id = await character(ann);
    await ann.enter(t);
    expect((await ann.http("GET", `/api/session-bestiary/${t}?asset=${asset}`)).status).toBe(403);
    expect((await ann.http("POST", `/api/characters/${id}/files`, { asset, session: t, part: "Orc" })).status).toBe(400);
    expect((await ann.http("GET", `/api/bestiary-states?assets=${asset}&session=${t}`)).status).toBe(403);
  });
  it("says how each stands", async () => {
    const { bob, gm, t, asset } = await shelved(), mine = await own(gm);
    const states = async (p: Person, more = "") => (await p.http("GET", `/api/bestiary-states?assets=${asset},${mine},x${more}`)).body.states;
    expect(await states(gm)).toEqual([{ asset, shelf: true, open: true, mine: false }, { asset: mine, shelf: false, open: false, mine: true }]);
    expect(await states(gm, `&session=${t}`)).toMatchObject([{ open: true }, { shelf: false, open: true }]);
    await share(asset, "friends");
    expect(await states(gm, `&session=${t}`)).toMatchObject([{ shelf: false, open: false }, { open: true }]);
    expect(await states(bob)).toMatchObject([{ open: false, mine: true }, { mine: false }]);
  });
  it("a co-master's private file keeps working for the other's monsters", async () => {
    const gm = await user("gm"), t = await table(gm), co = await member(gm, t, "master"), asset = await own(gm), id = await character(co);
    for (const p of [gm, co]) await p.enter(t);
    await gm.ack("settings:set", { system: { ownBestiaries: [{ asset, title: "Mine" }] } });
    expect((await co.http("POST", `/api/characters/${id}/files`, { asset, session: t, part: "Orc" })).status).toBe(200);
    await co.ack("token:add", { asset: { assetId: "a".repeat(64), name: "a", mime: "image/png", size: 1 }, character: id });
    expect((await co.http("GET", `/api/session-character/${t}/${id}/file/${asset}`)).body).toMatchObject({ title: "Orc" });
    await flushScenes();
    expect((await co.http("GET", `/api/characters/${id}/files/${asset}`)).body).toMatchObject({ title: "Orc" });      // in the profile too
  });
});

describe("our own bestiaries, and monsters' ids", () => {
  const OURS = "https://raw.githubusercontent.com/Aoliabe/CriticalTableSrc/main/docs/examples/dnd5e-2024-bestiary.json";
  it("are read from this server, not from GitHub", async () => {
    const p = await user(), r = await p.http("GET", `/api/bestiary?link=${encodeURIComponent(OURS)}`);
    expect(r.body.monsters.length).toBeGreaterThan(300);
    expect(r.body.monsters[0]).toMatchObject({ id: "aboleth", name: "Aboleth" });
    expect(asked).toBe(0);
  });
  it("and the shelves' examples, by name, for who is signed in", async () => {
    const p = await user();
    expect((await p.http("GET", "/api/media/example/dnd5e-system.json")).body.format).toBe("criticaltable-system");
    expect((await p.http("GET", "/api/media/example/..%2Fpackage.json")).status).toBe(404);
    expect((await new Person().http("GET", "/api/media/example/dnd5e-system.json")).status).toBe(401);
    expect(asked).toBe(0);
  });
  it("a renamed monster is still found by its id, one without an id by its name", async () => {
    const p = await user(), link = `${WEB}?${unique("i")}`;
    const text = (name: string) => JSON.stringify({ ...JSON.parse(file([name])), monsters: [{ ...JSON.parse(file([name])).monsters[0], id: "goblin" }] });
    served = text("Goblin");
    const asset = (await p.http("POST", "/api/media/add", { provider: "link", link, file_type: "json", share_rule: "private", title: "B", file_extension: "json" })).body.asset_id;
    const c = await character(p), old = await character(p);
    await p.http("POST", `/api/characters/${c}/files`, { asset, part: "Goblin", partId: "goblin" });
    await p.http("POST", `/api/characters/${old}/files`, { asset, part: "Goblin" });
    served = text("Goblin Warrior");
    await p.http("GET", `/api/bestiary?link=${encodeURIComponent(link)}&fresh=1`);
    expect((await p.http("GET", `/api/characters/${c}/files/${asset}`)).body).toMatchObject({ title: "Goblin Warrior" });
    expect((await p.http("GET", `/api/characters/${old}/files/${asset}`)).status).not.toBe(200);
  });
  it("Reload has a pace", async () => {
    const p = await user(), codes: number[] = [];
    for (let i = 0; i < 12; i++) codes.push((await p.http("GET", `/api/bestiary?link=${encodeURIComponent(WEB)}&fresh=1`)).status);
    expect(codes[0]).toBe(200);
    expect(codes.at(-1)).toBe(429);
  });
});

describe("how much an account may keep", () => {
  it("refuses more once its sheets are full, but lets fields be emptied", async () => {
    const p = await user(), asset = await libraryItem(p, "json", "S"), id = (await p.http("POST", "/api/characters", { name: "Big" })).body.character.id;
    await p.http("POST", `/api/characters/${id}/files`, { asset });
    const save = (values: object) => p.http("PATCH", `/api/characters/${id}/values/${asset}`, { values });
    expect((await save({ a: "1" })).status).toBe(200);
    const other = await libraryItem(p, "json", "Full");
    await p.http("POST", `/api/characters/${id}/files`, { asset: other });
    await query("INSERT INTO character_sheet_shadows (character_id, asset_id, sheet, made_by) VALUES (?, ?, REPEAT('x', 14000000), 'x')", [id, other]);
    await query("INSERT INTO character_sheet_shadows (character_id, asset_id, sheet, made_by) VALUES (?, ?, REPEAT('x', 14000000), 'x')", [id, asset]);
    const q = await user();                                   // counted anew: another account isn't touched
    expect((await q.http("POST", "/api/characters", { name: "Other" })).status).toBe(200);
    vi.setSystemTime(Date.now() + 120_000);
    const full = await save({ b: "2" });
    vi.useRealTimers();
    expect(full.status).toBe(400);
    expect(full.body.error).toMatch(/up to 25 MB/);
    expect((await save({ a: null })).status).toBe(200);
  });
  it("up to 100 tables; those there already stay", async () => {
    const p = await user();
    await query(`INSERT INTO sessions (session_id, name, user_id) VALUES ${Array.from({ length: 100 }, () => `(UUID(), 'T', ${p.id})`).join(",")}`);
    expect((await p.attempt("session:create", { name: "One more" })).error).toMatch(/up to 100 tables/);
    expect((await query("SELECT COUNT(*) AS n FROM sessions WHERE user_id = ?", [p.id]))[0].n).toBe(100);
  });
});
