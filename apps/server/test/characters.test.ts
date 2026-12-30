// Characters belong to their user; at a table, some people may open their sheet.
import { describe, expect, it, vi } from "vitest";
import { LIMITS } from "@criticaltable/shared";
import { flushScenes, Person, guest, libraryItem, member, pause, query, table, useServer, user } from "./support/server";

useServer();

const create = async (p: Person, name = "Aria") => (await p.http("POST", "/api/characters", { name })).body.character;
const patch = (p: Person, id: number, body: object) => p.http("PATCH", `/api/characters/${id}`, body);
const mine = async (p: Person) => (await p.http("GET", "/api/characters")).body.characters as any[];

describe("your own characters", () => {
  it("can be made, listed, renamed and deleted", async () => {
    const p = await user();
    const c = await create(p, "  Aria <b>  ");
    expect(c).toEqual({ id: expect.any(Number), name: "Aria b", portrait: null, portraitCrop: { scale: 1, x: 0, y: 0 },
      publicSheet: false, forToken: false, favorite: false, played: null, system: null, files: [], sessions: [] });
    expect(await mine(p)).toEqual([c]);
    expect((await patch(p, c.id, { name: "Bela" })).body.character.name).toBe("Bela");
    expect((await p.http("DELETE", `/api/characters/${c.id}`)).status).toBe(200);
    expect(await mine(p)).toEqual([]);
  });

  it("are favourites when marked, or on the player card", async () => {
    const p = await user(), c = await create(p);
    const favorite = async () => (await mine(p))[0].favorite, card = (on: 0 | 1) => query("UPDATE user_characters SET on_card = ? WHERE character_id = ?", [on, c.id]);
    expect((await patch(p, c.id, { favorite: true })).body.character.favorite).toBe(true);
    expect((await patch(p, c.id, { favorite: false })).body.character.favorite).toBe(false);
    await card(1);
    expect(await favorite()).toBe(true);
    await patch(p, c.id, { favorite: false });
    expect(await favorite()).toBe(false);
  });

  it("need a name", async () => {
    const p = await user();
    expect((await p.http("POST", "/api/characters", { name: "   " })).status).toBe(400);
    const c = await create(p);
    expect((await patch(p, c.id, { name: "" })).status).toBe(400);
  });

  it("need a login", async () => {
    const nobody = new Person();
    expect((await nobody.http("GET", "/api/characters")).status).toBe(401);
    expect((await nobody.http("POST", "/api/characters", { name: "X" })).status).toBe(401);
  });

  it("stop at the limit", async () => {
    const p = await user();
    await query("INSERT INTO user_characters (user_id, name) VALUES ?", [Array.from({ length: LIMITS.characters }, (_, i) => [p.id, `c${i}`])]);
    const r = await p.http("POST", "/api/characters", { name: "One too many" });
    expect(r.status).toBe(400);
    expect(r.body.error).toContain(`up to ${LIMITS.characters}`);
    expect((await p.http("POST", "/api/characters", { name: "Orc 1", forToken: true })).status).toBe(200);      // a monster's isn't among them
  });

  it("can't be touched by anyone else", async () => {
    const p = await user(), other = await user();
    const c = await create(p);
    const asset = await libraryItem(other, "pdf");
    expect((await patch(other, c.id, { name: "Stolen" })).status).toBe(404);
    expect((await other.http("POST", `/api/characters/${c.id}/files`, { asset })).status).toBe(404);
    expect((await other.http("DELETE", `/api/characters/${c.id}`)).status).toBe(404);
    expect(await mine(p)).toEqual([c]);
    expect(await mine(other)).toEqual([]);
  });
});

describe("the picture", () => {
  it("is an image or video from your own library", async () => {
    const p = await user(), other = await user();
    const c = await create(p);
    const [own, pdf, foreign] = [await libraryItem(p), await libraryItem(p, "pdf"), await libraryItem(other)];
    expect((await patch(p, c.id, { portrait: own })).body.character.portrait).toBe(own);
    expect((await patch(p, c.id, { portrait: pdf })).status).toBe(400);
    expect((await patch(p, c.id, { portrait: foreign })).status).toBe(400);
    expect((await patch(p, c.id, { portrait: null })).body.character.portrait).toBeNull();
  });

  it("keeps its framing within limits, and a new picture starts unframed", async () => {
    const p = await user();
    const c = await create(p);
    const [one, two] = [await libraryItem(p), await libraryItem(p)];
    const framed = await patch(p, c.id, { portrait: one, portraitCrop: { scale: 9, x: 99, y: -99 } });
    expect(framed.body.character.portraitCrop).toEqual({ scale: 4, x: 10, y: -10 });
    const renamed = await patch(p, c.id, { name: "Aria II" });
    expect(renamed.body.character.portraitCrop).toEqual({ scale: 4, x: 10, y: -10 });
    const changed = await patch(p, c.id, { portrait: two });
    expect(changed.body.character.portraitCrop).toEqual({ scale: 1, x: 0, y: 0 });
  });
});

describe("sheet files", () => {
  it("are PDFs or images from your own library; the same one only once", async () => {
    const p = await user(), other = await user();
    const c = await create(p);
    const add = (asset: number) => p.http("POST", `/api/characters/${c.id}/files`, { asset });
    const [pdf, video, foreign] = [await libraryItem(p, "pdf", "Sheet"), await libraryItem(p, "video"), await libraryItem(other, "pdf")];
    expect((await add(pdf)).body.character.files).toEqual([{ id: pdf, title: "Sheet", type: "pdf" }]);
    expect((await add(pdf)).body.character.files).toHaveLength(1);
    expect((await add(video)).status).toBe(400);
    expect((await add(foreign)).status).toBe(400);
    expect((await p.http("DELETE", `/api/characters/${c.id}/files/${pdf}`)).body.character.files).toEqual([]);
  });

  it("stop at 10", async () => {
    const p = await user();
    const c = await create(p);
    for (let i = 0; i < 10; i++) await p.http("POST", `/api/characters/${c.id}/files`, { asset: await libraryItem(p, "pdf") });
    expect((await p.http("POST", `/api/characters/${c.id}/files`, { asset: await libraryItem(p, "pdf") })).status).toBe(400);
  });
});

describe("opening a sheet at a table", () => {
  /** Ann's character stands on the table as a token; everyone else is around. */
  async function scene() {
    const owner = await user();
    const t = await table(owner);
    const [master, ann, bob] = [await member(owner, t, "master"), await member(owner, t, "player"), await member(owner, t, "player")];
    const c = await create(ann);
    await ann.enter(t);
    await ann.ack("token:add", { asset: { assetId: "a".repeat(64), name: "a", mime: "image/png", size: 1 }, character: c.id });
    const token = (await ann.ask("token:list", { session_id: t }, "token:all")).tokens[0];
    const open = async (p: Person) => (await p.http("GET", `/api/session-character/${t}/${c.id}`)).status;
    return { t, owner, master, ann, bob, c, token, open };
  }

  it("private: its owner, and who runs the table", async () => {
    const s = await scene();
    expect(await s.open(s.ann)).toBe(200);
    expect(await s.open(s.owner)).toBe(200);
    expect(await s.open(s.master)).toBe(200);
    expect(await s.open(s.bob)).toBe(403);
    expect(await s.open(await guest(s.owner, s.t))).toBe(403);
    expect(await s.open(await user())).toBe(403);           // not at the table
  });

  it("public: everyone at the table, and nobody outside", async () => {
    const s = await scene();
    await patch(s.ann, s.c.id, { publicSheet: true });
    expect(await s.open(s.bob)).toBe(200);
    expect(await s.open(await guest(s.owner, s.t))).toBe(200);
    expect(await s.open(await user())).toBe(403);
  });

  it("the table's choice wins, both ways", async () => {
    const s = await scene();
    await s.master.enter(s.t);
    const share = (v: boolean | null) => s.master.ack("token:update", { id: s.token.id, patch: { sheetShared: v } });
    await share(true);
    expect(await s.open(s.bob)).toBe(200);
    await patch(s.ann, s.c.id, { publicSheet: true });
    await share(false);
    expect(await s.open(s.bob)).toBe(403);
    expect(await s.open(s.ann)).toBe(200);
    await share(null);
    expect(await s.open(s.bob)).toBe(200);
  });

  it("only while it stands on that table", async () => {
    const s = await scene();
    await patch(s.ann, s.c.id, { publicSheet: true });
    await s.ann.ack("token:remove", { id: s.token.id });
    expect(await s.open(s.bob)).toBe(404);
    expect(await s.open(s.master)).toBe(404);
    expect(await s.open(s.ann)).toBe(200);
  });

  it("files follow the same rule, and only files of that sheet", async () => {
    const s = await scene();
    const foreign = await libraryItem(s.ann, "pdf");
    const file = (p: Person, id: number) => p.http("GET", `/api/session-character/${s.t}/${s.c.id}/file/${id}`);
    expect((await file(s.bob, foreign)).status).toBe(403);
    expect((await file(s.master, foreign)).status).toBe(404);
  });

  it("counts as played when its owner comes to the table, for them alone", async () => {
    const s = await scene();
    await query("UPDATE user_characters SET played_at = NULL WHERE character_id = ?", [s.c.id]);
    await s.bob.enter(s.t);
    expect((await mine(s.ann))[0].played).toBeNull();
    await s.ann.enter(s.t);
    await vi.waitFor(async () => expect((await mine(s.ann))[0].played).toEqual(expect.any(String)));
    await patch(s.ann, s.c.id, { favorite: true, publicSheet: true });
    const seen = (await s.bob.http("GET", `/api/session-character/${s.t}/${s.c.id}`)).body.character;
    expect(seen).toMatchObject({ favorite: false, played: null });
  });

  it("tells the profile which tables a character is on", async () => {
    const s = await scene();
    await flushScenes();
    expect((await mine(s.ann))[0].sessions).toEqual([{ id: s.t, name: "Test table" }]);
  });
});

describe("a character's picture, from its token", () => {
  const picture = (n: string, lib?: number) => ({ assetId: n.repeat(64), name: "a", mime: "image/png", size: 1, ...(lib ? { lib } : {}) });
  const portrait = async (p: Person, id: number) => (await mine(p)).find(c => c.id === id).portrait;
  async function setup() {
    const owner = await user(), t = await table(owner), ann = await member(owner, t, "player");
    await ann.enter(t);
    return { t, ann, own: await libraryItem(ann), others: await libraryItem(owner) };
  }

  it("is taken when a token with a picture from its owner's library is placed or linked, while it has none", async () => {
    const { t, ann, own, others } = await setup();
    const placed = await create(ann, "Placed");
    await ann.ack("token:add", { asset: picture("a", own), character: placed.id, crop: { scale: 2, x: 0.1, y: 0 } });
    expect((await mine(ann)).find(c => c.id === placed.id)).toMatchObject({ portrait: own, portraitCrop: { scale: 2, x: 0.1, y: 0 } });

    const linked = await create(ann, "Linked");
    await ann.ack("token:add", { asset: picture("b", own) });
    const token = (await ann.ask("token:list", { session_id: t }, "token:all")).tokens.find((x: any) => !x.character);
    await ann.ack("token:update", { id: token.id, patch: { character: linked.id } });
    expect(await portrait(ann, linked.id)).toBe(own);

    // one it has already stays; someone else's picture isn't taken
    const other = await libraryItem(ann);
    await ann.ack("token:add", { asset: picture("c", other), character: placed.id });
    expect(await portrait(ann, placed.id)).toBe(own);
    const theirs = await create(ann, "Theirs");
    await ann.ack("token:add", { asset: picture("d", others), character: theirs.id });
    expect(await portrait(ann, theirs.id)).toBe(null);
  });

  it("is taken once a dropped picture reaches its owner's library", async () => {
    const { ann, own } = await setup();
    const c = await create(ann);
    await ann.ack("token:add", { asset: picture("e"), character: c.id });
    expect(await portrait(ann, c.id)).toBe(null);
    ann.socket.emit("asset:source", { assetId: "e".repeat(64), lib: own });
    await vi.waitFor(async () => expect(await portrait(ann, c.id)).toBe(own));
  });
});

describe("a monster's character", () => {
  const asset = { assetId: "1".repeat(64), name: "orc.png", mime: "image/png", size: 1234 };
  const orc = async (p: Person) => (await p.http("POST", "/api/characters", { name: "Orc", forToken: true })).body.character.id as number;
  const tokens = async (p: Person, t: string) => (await p.ask("token:list", { session_id: t }, "token:all")).tokens as any[];
  const ids = async (p: Person) => (await mine(p)).map(c => c.id);
  async function lair(count = 1) {
    const gm = await user(), t = await table(gm);
    await gm.enter(t);
    const characters: number[] = [];
    for (let i = 0; i < count; i++) {
      characters.push(await orc(gm));
      expect(await gm.ack("token:add", { asset, name: `Orc ${i}`, x: 0, y: 0, kind: "monster", character: characters[i] })).toEqual({ ok: true });
    }
    return { gm, t, characters, all: await tokens(gm, t) };
  }

  /** Ten more tokens deleted: the ones before them can't come back any more (undo.service.ts). */
  async function forgotten(gm: Person, t: string) {
    for (let i = 0; i < 10; i++) expect(await gm.ack("token:add", { asset, name: `Rat ${i}`, x: 0, y: 0, kind: "monster" })).toEqual({ ok: true });
    for (const rat of (await tokens(gm, t)).filter(x => x.name.startsWith("Rat"))) expect(await gm.ack("token:remove", { id: rat.id })).toEqual({ ok: true });
  }

  it("goes with its token, once that can't be undone any more, and an ordinary one stays", async () => {
    const { gm, t, characters } = await lair();
    const aria = await create(gm);
    await gm.ack("token:add", { asset, name: "Aria", x: 0, y: 0, kind: "monster", character: aria.id });
    expect(await gm.ack("token:removeMany", { ids: (await tokens(gm, t)).map(x => x.id) })).toEqual({ ok: true });
    await pause(100);
    expect((await ids(gm)).sort()).toEqual([...characters, aria.id].sort());
    await forgotten(gm, t);
    await vi.waitFor(async () => expect(await ids(gm)).toEqual([aria.id]));
  });

  it("stays while a copied map still has it, and goes with that map", async () => {
    const { gm, t, all, characters } = await lair();
    const maps = async () => (await gm.ask("room:join", { session_id: t }, "map:list")).maps as any[];
    const [first] = await maps();
    await gm.ack("map:copy", { map: first.id });
    await gm.ack("token:remove", { id: all[0].id });
    await pause(100);
    expect(await ids(gm)).toEqual(characters);
    expect(await gm.ack("map:remove", { map: (await maps()).find(m => m.id !== first.id).id })).toEqual({ ok: true });
    await forgotten(gm, t);
    await vi.waitFor(async () => expect(await ids(gm)).toEqual([]));
  });

  it("goes with its table", async () => {
    const { gm, t, all } = await lair(2);
    expect(await gm.ack("token:remove", { id: all[0].id })).toEqual({ ok: true });       // the one deleted before, too
    await gm.ask("session:delete", { session_id: t }, "session:delete:success");
    expect(await ids(gm)).toEqual([]);
  });

  it("is kept once it's unlinked, or its token becomes a player character's", async () => {
    const { gm, all, characters } = await lair(2);
    await gm.ack("token:update", { id: all[0].id, patch: { character: null } });
    await gm.ack("token:update", { id: all[1].id, patch: { kind: "pc" } });
    await gm.ack("token:removeMany", { ids: all.map(x => x.id) });
    await pause(100);
    expect((await mine(gm)).map(c => [c.id, c.forToken]).sort()).toEqual(characters.map(c => [c, false]).sort());
  });
});

describe("a character's system", () => {
  const SHEET = { format: "criticaltable-sheet", version: 1, name: "Hero", sections: [{ title: "Skills", entries: [{ label: "Stealth", roll: "1d20+2" }] }] };
  const EXAMPLE = "https://raw.githubusercontent.com/Aoliabe/CriticalTableSrc/main/docs/examples/character-sheet.json";
  const copy = (p: Person, id: number, body: object) => p.http("POST", `/api/character-sheets/${id}`, body);
  const kept = async (asset: number) => (await query("SELECT COUNT(*) AS n FROM asset_sheets WHERE asset_id = ?", [asset]))[0].n;

  it("is a JSON file of their own library, or a table they're at; it can be changed and cleared", async () => {
    const p = await user(), other = await user(), t = await table(other);
    const mineToo = await libraryItem(p, "json", "Pulp.json"), theirs = await libraryItem(other, "json", "Theirs"), pdf = await libraryItem(p, "pdf");
    const c = (await p.http("POST", "/api/characters", { name: "Aria", system: { asset: mineToo } })).body.character;
    expect(c.system).toEqual({ asset: mineToo, title: "Pulp.json" });
    expect((await patch(p, c.id, { name: "Bela" })).body.character.system).toEqual(c.system);
    for (const system of [{ asset: theirs }, { asset: pdf }, { session: t }, { session: "nope" }]) expect((await patch(p, c.id, { system })).status).not.toBe(200);
    const ann = await member(other, t, "player"), hers = await create(ann);
    expect((await patch(ann, hers.id, { system: { session: t } })).body.character.system).toMatchObject({ session: t });
    expect((await patch(ann, hers.id, { system: null })).body.character.system).toBeNull();
    // taken off the library, the file is only hidden: the character still has it
    await p.http("POST", "/api/media/delete", { asset_id: mineToo });
    expect((await mine(p))[0].system).toEqual(c.system);
  });

  it("gives a sheet of the character's own: read and written like any other, and gone with it", async () => {
    const p = await user(), other = await user(), c = await create(p);
    const { status, body } = await copy(p, c.id, { sheet: SHEET, title: "Hero" });
    expect(status).toBe(200);
    const [f] = body.character.files;
    expect(f).toEqual({ id: expect.any(Number), title: "Hero", type: "json", copy: true });
    for (const url of [`/api/characters/${c.id}/files/${f.id}`, `/api/media/asset/${f.id}/preview`]) {
      const got = await p.http("GET", url);
      expect([url, got.status, got.body]).toEqual([url, 200, SHEET]);
      expect((await other.http("GET", url)).status).not.toBe(200);
    }
    const values = `/api/characters/${c.id}/values/${f.id}`;
    expect((await p.http("PATCH", values, { values: { x: "y" } })).body.values).toEqual({ x: "y" });
    expect((await copy(other, c.id, { sheet: SHEET })).status).toBe(404);
    // it's no file of the library, nor another character's
    const second = await create(p);
    expect((await p.http("POST", `/api/characters/${second.id}/files`, { asset: f.id })).status).not.toBe(200);
    expect((await p.http("POST", "/api/media/add", { provider: "copy", link: "x", file_type: "json", title: "x" })).status).not.toBe(200);
    expect((await p.http("DELETE", `/api/characters/${c.id}/files/${f.id}`)).body.character.files).toEqual([]);
    expect(await kept(f.id)).toBe(0);
    const again = (await copy(p, c.id, { sheet: SHEET })).body.character.files[0].id;
    expect(await kept(again)).toBe(1);
    await p.http("DELETE", `/api/characters/${c.id}`);
    expect(await kept(again)).toBe(0);
  });

  it("only takes sheets, of a size", async () => {
    const p = await user(), c = await create(p);
    for (const sheet of [null, "x", {}, { format: "criticaltable-sheet" }]) expect((await copy(p, c.id, { sheet })).status).toBe(400);
    const big = await copy(p, c.id, { sheet: { ...SHEET, notes: "x".repeat(LIMITS.copiedSheet) } });
    expect([big.status, big.body.error]).toEqual([400, `That sheet is too big: up to ${LIMITS.copiedSheet / 1000} KB`]);
  });

  it("a table's: its rules and its sheet for characters, for those at it", async () => {
    const gm = await user("gm"), t = await table(gm), ann = await member(gm, t, "player"), out = await user(), c = await create(ann);
    await gm.enter(t);
    expect((await copy(ann, c.id, { session: t })).status).toBe(404);                 // it has none yet
    const asset = await libraryItem(gm, "json", "Model");
    await query("UPDATE user_assets SET link = ? WHERE asset_id = ?", [EXAMPLE, asset]);
    expect(await gm.ack("settings:set", { system: { model: { asset, title: "Model.json", type: "json" } } })).toEqual({ ok: true });
    expect((await ann.http("GET", `/api/session-rules/${t}`)).body).toMatchObject({ sheet: "Model.json", rules: { kinds: expect.any(Array) } });
    expect((await out.http("GET", `/api/session-rules/${t}`)).status).toBe(403);
    const made = (await copy(ann, c.id, { session: t })).body.character;
    expect(made.files).toMatchObject([{ title: "Model.json", copy: true }]);
    expect((await ann.http("GET", `/api/characters/${c.id}/files/${made.files[0].id}`)).body.format).toBe("criticaltable-sheet");
    expect((await copy(out, (await create(out)).id, { session: t })).status).toBe(403);
  });
});
