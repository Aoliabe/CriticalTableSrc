// A bestiary: one file with many monsters, each a character's sheet by its name.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Person, libraryItem, member, query, table, unique, useServer, user } from "./support/server";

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
    expect((await gm.http("GET", `/api/session-bestiary/${t}`)).body.monsters).toHaveLength(2);
    expect((await ann.http("GET", `/api/session-bestiary/${t}`)).status).toBe(403);
    const id = await character(ann);
    expect((await ann.http("POST", `/api/characters/${id}/files`, { asset, session: t, part: "Orc" })).status).toBe(400);
  });
  it("can't be someone else's private file", async () => {
    const gm = await user("gm"), t = await table(gm), bob = await user("bob"), asset = await own(bob);
    await gm.enter(t);
    await gm.ack("settings:set", { system: { bestiaryFile: { asset, title: "His" } } });
    expect((await gm.http("GET", `/api/session-bestiary/${t}`)).status).toBe(404);
  });
});
