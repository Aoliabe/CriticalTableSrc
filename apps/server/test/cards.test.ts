// Public player cards: saving yours, and who gets to see it.
import { describe, expect, it } from "vitest";
import { Person, befriend, invite, query, table, useServer, user } from "./support/server";

useServer();

const save = (p: Person, body: object) => p.http("POST", "/api/card", body);
const see = (viewer: Person, owner: Person, path = "") => viewer.http("GET", `/api/card/${owner.id}${path}`);
const hours = "1".repeat(24) + "0".repeat(144);

describe("your card", () => {
  it("starts with your account's language, seen by friends and table mates", async () => {
    const a = await user();
    const { body } = await a.http("GET", "/api/card");
    expect(body.fields).toMatchObject({ bio: "", iAm: null, seenBy: ["friends", "played"], looking: false });
    expect(body.fields.hours).toHaveLength(168);
  });

  it("saves cleaned up, with the characters you pick", async () => {
    const a = await user();
    const ch = (await a.http("POST", "/api/characters", { name: "Rook" })).body.character.id;
    const r = await save(a, {
      bio: "Hi!\r\n\n\n\nI like dice.", iAm: "both", languages: ["en", "xx", "pt"], systems: " D&D 5e, Vampire,, D&D 5e ,Fate",
      hours, looking: true, seenBy: ["public", "nobody"], characters: [{ id: ch, note: "  A thief  " }, { id: 999999, note: "" }],
    });
    expect(r.status).toBe(200);
    const { body } = await a.http("GET", "/api/card");
    expect(body.fields).toEqual({ bio: "Hi!\n\nI like dice.", iAm: "both", languages: ["pt", "en"], systems: ["D&D 5e", "Vampire", "Fate"],
      hours, looking: true, seenBy: ["public"] });
    expect(body.characters.find((c: any) => c.id === ch)).toMatchObject({ onCard: true, note: "A thief" });
    const card = (await see(await user(), a)).body;
    expect(card.characters.map((c: any) => c.name)).toEqual(["Rook"]);
    expect(card.seenBy).toBeUndefined();
    expect(JSON.stringify(card)).not.toContain("@");
  });

  it("refuses odd hours, too many characters, and strangers' edits", async () => {
    const a = await user();
    expect((await save(a, { hours: "2".repeat(168) })).status).toBe(400);
    expect((await save(a, { characters: [1, 2, 3, 4, 5, 6, 7].map(id => ({ id })) })).status).toBe(400);
    expect((await new Person().http("POST", "/api/card", {})).status).toBe(401);
  });
});

describe("someone's card", () => {
  it("is seen by those it's shared with", async () => {
    const a = await user(), friend = await user(), mate = await user(), stranger = await user();
    await befriend(a, friend);
    const t = await table(a);
    await invite(a, mate, t, "player");
    await save(a, { seenBy: ["friends", "played"] });
    expect([(await see(friend, a)).status, (await see(mate, a)).status, (await see(stranger, a)).status]).toEqual([200, 200, 403]);
    await save(a, { seenBy: [] });
    expect([(await see(friend, a)).status, (await see(a, a)).status]).toEqual([403, 200]);
    await save(a, { seenBy: ["public"] });
    expect((await see(stranger, a)).status).toBe(200);
    expect((await see(stranger, a, "/picture")).status).toBe(404);     // shared, but no picture
  });

  it("is never seen by someone you blocked, nor its pictures", async () => {
    const a = await user(), b = await user();
    await save(a, { seenBy: ["public"] });
    await a.http("POST", "/api/friends/block", { user_id: b.id });
    expect([(await see(b, a)).status, (await see(b, a, "/picture")).status]).toEqual([403, 403]);
  });

  it("shows only the portraits of characters on it", async () => {
    const a = await user(), b = await user();
    const ch = (await a.http("POST", "/api/characters", { name: "Off" })).body.character.id;
    await save(a, { seenBy: ["public"] });
    expect((await see(b, a, `/characters/${ch}/portrait`)).status).toBe(404);
    expect((await query("SELECT on_card FROM user_characters WHERE character_id = ?", [ch]))[0].on_card).toBe(0);
  });

  it("of nobody is not found", async () => {
    const a = await user();
    expect((await a.http("GET", "/api/card/999999999")).status).toBe(404);
    expect((await a.http("GET", "/api/card/abc")).status).toBe(404);
  });
});
