// Hidden tokens: whoever runs the table hides and reveals them, and nobody else gets a trace of them.
import { describe, expect, it } from "vitest";
import { shown } from "../src/features/fight/fight.rules";
import { Person, guest, member, pause, query, table, useServer, user } from "./support/server";

useServer();

const image = (n: string) => ({ assetId: n.repeat(64), name: `${n}-secret-file.png`, mime: "image/png", size: 1234 });
const tokens = async (p: Person, t: string) => (await p.ask("token:list", { session_id: t }, "token:all")).tokens as any[];
const fight = async (p: Person, t: string) => await p.ask("fight:get", { session_id: t }, "fight:state") as any;
const messages = async (p: Person, t: string) => (await p.ask("chat:history", { session_id: t }, "chat:history")).messages as any[];
const say = (p: Person, text: string) => p.ack("chat:send", { text });
const names = async (p: Person, t: string) => (await tokens(p, t)).map(x => x.name);
async function put(p: Person, t: string, name: string, extra: object = {}, picture = "a") {
  expect(await p.ack("token:add", { asset: image(picture), name, ...extra })).toEqual({ ok: true });
  return (await tokens(p, t)).find(x => x.name === name) as any;
}
const hide = (p: Person, id: string, hidden: boolean) => p.ack("token:update", { id, patch: { hidden } });
/** Everything the server sends them. */
function record(p: Person) {
  const all: [string, unknown][] = [];
  p.socket.onAny((event, ...data) => all.push([event, data]));
  return all;
}
async function party() {
  const gm = await user("gm");
  const t = await table(gm);
  const [admin, master, ann, watcher] = [await member(gm, t, "admin"), await member(gm, t, "master"), await member(gm, t, "player"), await member(gm, t, "spectator")];
  const gus = await guest(gm, t);
  for (const p of [gm, admin, master, ann, watcher, gus]) await p.enter(t);
  return { t, gm, admin, master, ann, watcher, gus };
}

describe("hiding", () => {
  it("is for owner, admin and master, on the tokens they bring", async () => {
    const { t, gm, admin, master, ann, watcher, gus } = await party();
    const ogre = await put(master, t, "Ogre"), nortella = await put(ann, t, "Nortella");
    for (const p of [gm, admin, master]) {
      expect(await hide(p, ogre.id, true)).toEqual({ ok: true });
      for (const x of [gm, admin, master]) expect(await names(x, t)).toEqual(["Ogre", "Nortella"]);
      for (const x of [ann, watcher, gus]) expect(await names(x, t)).toEqual(["Nortella"]);
      expect(await hide(p, ogre.id, false)).toEqual({ ok: true });
      for (const x of [ann, watcher, gus]) expect(await names(x, t)).toEqual(["Ogre", "Nortella"]);
    }
    for (const p of [ann, watcher, gus]) expect(await hide(p, ogre.id, true)).toMatchObject({ ok: false });
    expect(await hide(ann, nortella.id, true)).toMatchObject({ ok: false });
    expect(await hide(gm, nortella.id, true)).toEqual({ ok: false, error: "A player's token can't be hidden" });
    await put(ann, t, "Rat", { hidden: true });                                     // a player can't bring one hidden
    expect(await names(gus, t)).toContain("Rat");
  });

  it("makes it vanish, and revealing makes it appear, at once", async () => {
    const { t, gm, admin, ann } = await party();
    const ogre = await put(gm, t, "Ogre", { x: 70, notes: "club" });
    const gone = ann.next("token:removed"), changed = admin.next("token:updated");
    await hide(gm, ogre.id, true);
    expect(await gone).toEqual({ id: ogre.id });
    expect(await changed).toEqual({ id: ogre.id, patch: { hidden: true } });
    await gm.ack("token:update", { id: ogre.id, patch: { x: 140 } });
    const back = ann.next("token:added");
    await hide(gm, ogre.id, false);
    expect(await back).toMatchObject({ id: ogre.id, name: "Ogre", x: 140, hidden: false });
  });

  it("is kept", async () => {
    const { t, gm, ann } = await party();
    const saved = { id: "abc", asset: image("b"), name: "Ogre", size: 1, x: 0, y: 0, res: {}, crop: { scale: 1, x: 0, y: 0 }, notes: "", owner: `u:${gm.id}`, hidden: true };
    const t2 = await table(gm);
    await query("INSERT INTO session_invites (user_id, session_id, role, status) VALUES (?, ?, 'player', 'accepted')", [ann.id, t2]);
    await query("INSERT INTO session_maps (map_id, session_id, name, tokens, fight) VALUES (UUID(), ?, 'Old', ?, ?)", [t2, JSON.stringify([saved]), JSON.stringify({ order: [{ id: "abc", init: 5 }], turn: "abc", round: 1 })]);
    await gm.enter(t2); await ann.enter(t2);
    expect(await names(gm, t2)).toEqual(["Ogre"]);
    expect(await names(ann, t2)).toEqual([]);
    expect(await fight(ann, t2)).toEqual({ order: [], turn: null, round: 0 });
    expect(t).not.toBe(t2);
  });
});

describe("players get no trace of it", () => {
  it("while it's brought, moved, changed, rolled for, affected, fights and leaves", async () => {
    const { t, gm, admin, ann, watcher, gus } = await party();
    const nortella = await put(ann, t, "Nortella");
    await say(ann, "/r initiative:@Nortella:10");
    await gm.ack("fight:next", { turn: null });
    await pause(150);
    const heard = [ann, watcher, gus].map(p => [p, record(p)] as const);

    const ogre = await put(gm, t, "Xanathar", { hidden: true, notes: "eye tyrant" }, "c");
    const update = (patch: object) => gm.ack("token:update", { id: ogre.id, patch });
    for (const patch of [{ x: 70, y: 70 }, { name: "Xanathar II" }, { notes: "eye tyrant!" }, { asset: image("d") }, { size: 2 }]) expect(await update(patch)).toEqual({ ok: true });
    gm.socket.emit("token:measure", { id: ogre.id, points: [{ x: 0, y: 0 }, { x: 70, y: 0 }] });
    gm.socket.emit("token:measure", { id: ogre.id, points: [] });
    expect(await say(gm, "/r initiative:@Xanathar II+3")).toEqual({ ok: true });
    expect(await admin.ack("fight:set", { id: ogre.id, init: 20 })).toEqual({ ok: true });
    expect(await say(gm, "/r effect:@Xanathar II:hasted:1")).toEqual({ ok: true });
    expect(await gm.ack("effect:add", { id: ogre.id, name: "flying", turns: null })).toEqual({ ok: true });
    await gm.ack("fight:move", { id: ogre.id, before: null });
    const next = async () => gm.ack("fight:next", { turn: (await fight(gm, t)).turn });
    for (let i = 0; i < 4; i++) expect(await next()).toEqual({ ok: true });
    await gm.ack("fight:back", { turn: (await fight(gm, t)).turn });
    const flying = (await tokens(gm, t)).find(x => x.id === ogre.id).effects.find((e: any) => e.name === "flying");
    await gm.ack("effect:remove", { id: ogre.id, effect: flying.id });
    // the others try their luck with its id
    for (const p of [ann, gus]) {
      for (const [e, d] of [["token:update", { patch: { x: 1 } }], ["token:remove", {}], ["fight:roll", { roll: "+1" }], ["fight:set", { init: 1 }],
        ["effect:add", { name: "found you", turns: 1 }], ["effect:remove", { effect: flying.id }]] as const) {
        const r = await p.ack(e, { id: ogre.id, ...d }) as any;
        if (e !== "token:remove") expect(r, e).toEqual({ ok: false, error: "That token is gone" });
      }
      p.socket.emit("token:measure", { id: ogre.id, points: [{ x: 0, y: 0 }, { x: 70, y: 0 }] });
      expect(await say(p, "/r effect:@Xanathar II:found:1")).toEqual({ ok: false, error: "Nobody here is called Xanathar II" });
    }
    for (const p of [ann, watcher, gus]) { await tokens(p, t); await fight(p, t); await messages(p, t); }
    expect((await tokens(gm, t)).some(x => x.id === ogre.id)).toBe(true);
    await gm.ack("fight:remove", { id: ogre.id });
    await say(gm, "/r initiative:@Xanathar II:15");
    expect(await gm.ack("token:remove", { id: ogre.id })).toEqual({ ok: true });
    await pause();

    for (const [p, all] of heard) {
      const text = JSON.stringify(all);
      for (const trace of [ogre.id, "Xanathar", "eye tyrant", "c".repeat(64), "d".repeat(64), "hasted", "flying"])
        expect(text.includes(trace), `${p.name} got "${trace}"`).toBe(false);
      expect(text).toContain(nortella.id);                                           // they did get the rest
      expect(new Set(all.map(([e]) => e).filter(e => e.startsWith("token:")))).toEqual(new Set(["token:all"]));
    }
    // and those who run it had it all, also in the history
    expect((await messages(admin, t)).filter(m => m.private).map(m => m.body)).toEqual(expect.arrayContaining(
      [expect.stringContaining("initiative Xanathar II"), "Xanathar II: hasted (1)", "Xanathar II: hasted ended", "Xanathar II: flying"]));
    expect((await messages(ann, t)).filter(m => m.private)).toEqual([]);
  });

  it("nor of its sheet", async () => {
    const { t, gm, ann } = await party();
    const made = await gm.http("POST", "/api/characters", { name: "Villain" });
    const id = made.body.character.id;
    await gm.http("PATCH", `/api/characters/${id}`, { publicSheet: true });
    const villain = await put(gm, t, "Villain", { character: id, hidden: true });
    const sheet = () => ann.http("GET", `/api/session-character/${t}/${id}`);
    const closed = (await sheet()).status;
    await hide(gm, villain.id, false);
    const open = (await sheet()).status;
    expect([closed, open]).toEqual([404, 200]);
  });

  it("and a name they may mention isn't given away", async () => {
    const { t, gm, ann } = await party();
    await put(gm, t, "Ogre", { hidden: true });
    const got = gm.next("chat:message");
    await say(ann, "@Ogre, are you there?");
    expect((await got).mentions).toEqual([]);
  });
});

describe("secret rolls", () => {
  it("reach only those who run the table, now and in the history", async () => {
    const { t, gm, admin, master, ann, watcher, gus } = await party();
    const heard = [ann, watcher, gus].map(record), got = [admin, master].map(p => p.listen("chat:message"));
    expect(await say(gm, "/gm 1d20+5 stealth")).toEqual({ ok: true });
    expect(await gm.ack("chat:send", { text: "/r 2d6 trap", secret: true })).toEqual({ ok: true });
    expect(await gm.ack("chat:send", { text: "hello", secret: true })).toEqual({ ok: true });      // only rolls
    await pause(150);
    for (const g of got) expect(g.map(m => [m.body, !!m.private])).toEqual([["1d20+5 stealth", true], ["2d6 trap", true], ["hello", false]]);
    for (const p of [ann, watcher, gus]) expect((await messages(p, t)).map(m => m.body)).toEqual(["hello"]);
    expect(JSON.stringify(heard)).not.toMatch(/stealth|trap/);
    for (const p of [ann, watcher, gus]) {
      expect(await say(p, "/gm 1d20")).toEqual({ ok: false, error: "Only the owner, an admin or the master can roll in secret" });
      expect(await p.ack("chat:send", { text: "/r 1d20", secret: true })).toMatchObject({ ok: false });
    }
  });
});

describe("the turn order for players", () => {
  it("leaves hidden ones out, lights nobody during their turn, and shows them when revealed", async () => {
    const { t, gm, ann } = await party();
    const ogre = await put(gm, t, "Ogre", { hidden: true }), nortella = await put(ann, t, "Nortella");
    await gm.ack("fight:set", { id: ogre.id, init: 20 });
    await ann.ack("fight:set", { id: nortella.id, init: 10 });
    const next = async () => gm.ack("fight:next", { turn: (await fight(gm, t)).turn });
    const order = [{ id: nortella.id, init: 10 }];
    await next();                                                                    // the ogre's
    expect(await fight(gm, t)).toMatchObject({ turn: ogre.id, round: 1 });
    expect(await fight(ann, t)).toEqual({ order, turn: null, round: 0 });
    expect(await ann.ack("fight:next", { turn: null })).toEqual({ ok: false, error: "Only the owner, an admin or the master can do that" });
    await next();
    expect(await fight(ann, t)).toEqual({ order, turn: nortella.id, round: 1 });
    const seen = ann.next("fight:state");
    await gm.ack("fight:next", { turn: nortella.id });
    expect(await seen).toEqual({ order, turn: null, round: 1 });                     // the ogre's again
    const revealed = ann.next("fight:state");
    await hide(gm, ogre.id, false);
    expect(await revealed).toEqual({ order: [{ id: ogre.id, init: 20 }, ...order], turn: ogre.id, round: 2 });
  });

  it("counts a round once someone they see acts in it", () => {
    const order = ["h1", "a", "h2", "b", "h3"].map(id => ({ id, init: 1 })), hidden = (id: string) => id.startsWith("h");
    const at = (turn: string | null, round: number) => { const f = shown({ order, turn, round }, hidden); return [f.turn, f.round]; };
    expect([at(null, 0), at("h1", 1), at("a", 1), at("h2", 1), at("b", 1), at("h3", 1), at("h1", 2), at("a", 2)])
      .toEqual([[null, 0], [null, 0], ["a", 1], [null, 1], ["b", 1], [null, 1], [null, 1], ["a", 2]]);
    expect(shown({ order: [{ id: "h", init: 1 }], turn: "h", round: 3 }, hidden)).toEqual({ order: [], turn: null, round: 0 });
  });

  it("numbers the same name alike for everyone", async () => {
    const { t, gm, ann } = await party();
    const put2 = async (hidden: boolean) => { await gm.ack("token:add", { asset: image("a"), name: "Goblin", hidden }); return (await tokens(gm, t)).at(-1).id as string; };
    const lurking = await put2(true), one = await put2(false), two = await put2(false);
    await say(ann, "/r effect:@Goblin#2:marked");
    await say(gm, "/r effect:@Goblin#1:slow");
    await say(gm, "/r effect:@Goblin#3:quiet");
    const by = Object.fromEntries((await tokens(gm, t)).map(x => [x.id, (x.effects ?? []).map((e: any) => e.name)]));
    expect(by).toEqual({ [lurking]: ["quiet"], [one]: ["slow"], [two]: ["marked"] });
    expect(await say(ann, "/r effect:@Goblin#3:boo")).toMatchObject({ ok: false });
    expect(await say(ann, "/r effect:@Goblin:boo")).toEqual({ ok: false, error: "There are 2 called Goblin: use @Goblin#1, @Goblin#2" });
  });
});

describe("a new role", () => {
  it("shows or takes away what's hidden, at once", async () => {
    const { t, gm, master, ann } = await party();
    const ogre = await put(gm, t, "Ogre", { hidden: true });
    const demoted = master.next("role:changed"), promoted = ann.next("role:changed");
    gm.socket.emit("members:setRole", { session_id: t, key: `u:${master.id}`, role: "player" });
    gm.socket.emit("members:setRole", { session_id: t, key: `u:${ann.id}`, role: "master" });
    await Promise.all([demoted, promoted]);
    const before = record(master);
    const seen = ann.next("token:updated");
    await gm.ack("token:update", { id: ogre.id, patch: { x: 5 } });
    expect(await seen).toEqual({ id: ogre.id, patch: { x: 5 } });
    expect(await names(master, t)).toEqual([]);
    expect(await names(ann, t)).toEqual(["Ogre"]);
    expect(JSON.stringify(before)).not.toContain(ogre.id);
    expect(await master.ack("token:update", { id: ogre.id, patch: { x: 9 } })).toEqual({ ok: false, error: "That token is gone" });
  });

  it("of whoever brought it doesn't give it away", async () => {
    const { t, gm, master, gus } = await party();
    const ogre = await put(master, t, "Ogre", { hidden: true });
    const out = master.next("role:changed");
    gm.socket.emit("members:setRole", { session_id: t, key: `u:${master.id}`, role: "player" });
    await out;
    const all = record(gus);
    await gm.ack("fight:set", { id: ogre.id, init: 1 });
    await gm.ack("fight:next", { turn: null });                                      // not called to its turn
    await pause(150);
    expect(JSON.stringify(all)).not.toContain("Ogre");
    expect(await names(gm, t)).toEqual(["Ogre"]);
    expect(await hide(gm, ogre.id, false)).toMatchObject({ ok: true });             // it can always be revealed
  });
});
