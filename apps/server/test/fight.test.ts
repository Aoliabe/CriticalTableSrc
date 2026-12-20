// The turn order, effects on tokens, the "/r" commands behind them, and mentions in the chat.
import { describe, expect, it } from "vitest";
import { flushScenes, Person, guest, member, pause, query, table, useServer, user } from "./support/server";

useServer();

const image = { assetId: "a".repeat(64), name: "orc.png", mime: "image/png", size: 1234 };
const tokens = async (p: Person, t: string) => (await p.ask("token:list", { session_id: t }, "token:all")).tokens as any[];
const fight = async (p: Person, t: string) => await p.ask("fight:get", { session_id: t }, "fight:state") as any;
const messages = async (p: Person, t: string) => (await p.ask("chat:history", { session_id: t }, "chat:history")).messages as any[];
const say = (p: Person, text: string) => p.ack("chat:send", { text });
async function put(p: Person, t: string, name: string) {
  const before = new Set((await tokens(p, t)).map(x => x.id));
  expect(await p.ack("token:add", { asset: image, name })).toEqual({ ok: true });
  return (await tokens(p, t)).find(x => !before.has(x.id)) as any;
}
/** An owner with a goblin, ann with Nortella, bob with Boris, and a spectator. */
async function party() {
  const gm = await user("gm");
  const t = await table(gm);
  const [ann, bob, watcher] = [await member(gm, t, "player"), await member(gm, t, "player"), await member(gm, t, "spectator")];
  for (const p of [gm, ann, bob, watcher]) await p.enter(t);
  const goblin = await put(gm, t, "Goblin"), nortella = await put(ann, t, "Nortella"), boris = await put(bob, t, "Boris");
  return { t, gm, ann, bob, watcher, goblin, nortella, boris };
}
type Party = Awaited<ReturnType<typeof party>>;
/** Goblin 20, Nortella 15, Boris 10, and it has begun. */
async function fighting(): Promise<Party> {
  const p = await party();
  for (const [x, init] of [[p.boris, 10], [p.goblin, 20], [p.nortella, 15]] as const)
    expect(await p.gm.ack("fight:set", { id: x.id, init })).toEqual({ ok: true });
  expect(await p.gm.ack("fight:next", { turn: null })).toEqual({ ok: true });
  return p;
}
const next = async (by: Person, p: Party) => by.ack("fight:next", { turn: (await fight(by, p.t)).turn });
const effects = async (p: Party, id: string) => ((await tokens(p.gm, p.t)).find(x => x.id === id).effects ?? []).map((e: any) => [e.name, e.turns]);

describe("initiative", () => {
  it("is rolled in the chat, and goes into the order; everyone sees both", async () => {
    const { t, gm, ann, nortella, watcher } = await party();
    const seen = watcher.next("fight:state"), said = gm.next("chat:message");
    expect(await say(ann, "/r initiative:@Nortella+8")).toEqual({ ok: true });
    const state = await seen, m = await said;
    expect(m).toMatchObject({ kind: "roll", author: `u:${ann.id}`, body: "1d20+8 initiative Nortella", result: { expression: "1d20+8", label: "Initiative: Nortella" } });
    expect(state).toEqual({ order: [{ id: nortella.id, init: m.result.total }], turn: null, round: 0 });
    expect(m.result.total).toBeGreaterThan(8);
    expect((await tokens(gm, t)).find(x => x.id === nortella.id).initRoll).toBe("1d20+8");
  });

  it("is written in several ways", async () => {
    const { t, gm, ann, nortella } = await party();
    for (const [text, expression] of [
      ["/r initiative:@nortella", "1d20"], ["/R INIT : Nortella - 1", "1d20-1"], ["/roll initiative+3", "1d20+3"], ["/r init", "1d20"],
      ["/r initiative:@Nortella:2d6+1", "2d6+1"], ["/r initiative:@Nortella+1d4+2", "1d20+1d4+2"]]) {
      const said = gm.next("chat:message");
      expect(await say(ann, text!), text).toEqual({ ok: true });
      expect((await said).result.expression).toBe(expression);
    }
    expect((await fight(ann, t)).order).toHaveLength(1);                         // again: not twice
    const said = gm.next("chat:message");
    expect(await say(gm, "/r initiative:@Nortella:15")).toEqual({ ok: true });
    expect(await said).toMatchObject({ kind: "event", body: "Nortella: initiative 15", result: null });
    expect((await fight(ann, t)).order).toEqual([{ id: nortella.id, init: 15 }]);
  });

  it("is only for those you control, and says what's wrong", async () => {
    const { t, gm, ann, watcher, goblin } = await party();
    for (const [p, text, error] of [
      [ann, "/r initiative:@Goblin+1", "You don't have a Goblin to roll for"], [ann, "/r initiative:@Nobody+1", "You don't have a Nobody to roll for"],
      [watcher, "/r initiative:@Goblin", "You don't have a Goblin to roll for"], [gm, "/r initiative:", undefined],
      [ann, "/r initiative:@Nortella+x", undefined], [ann, "/r initiative:@Nortella 8", undefined], [ann, "/r initiative:@Nort+1", undefined]] as const) {
      const r = await say(p, text);
      expect(r.ok && text, text).toBe(text === "/r initiative:" ? text : false);      // the owner's only token
      if (error) expect(r.error).toBe(error);
    }
    expect((await fight(gm, t)).order.map((f: any) => f.id)).toEqual([goblin.id]);
    expect(await ann.ack("fight:roll", { id: goblin.id, roll: "+1" })).toMatchObject({ ok: false });
    expect(await ann.ack("fight:set", { id: goblin.id, init: 1 })).toMatchObject({ ok: false });
  });

  it("tells apart those with the same name", async () => {
    const { t, gm, goblin } = await party();
    const second = await put(gm, t, "goblin");
    expect(await say(gm, "/r initiative:@goblin+1")).toEqual({ ok: false, error: "There are 2 called Goblin: use @Goblin#1, @goblin#2" });
    expect(await say(gm, "/r initiative:@Goblin#2:7")).toEqual({ ok: true });
    expect((await fight(gm, t)).order).toEqual([{ id: second.id, init: 7 }]);
    expect(await say(gm, "/r initiative:@goblin#1:9")).toEqual({ ok: true });
    expect((await fight(gm, t)).order.map((f: any) => f.id)).toEqual([goblin.id, second.id]);
  });

  it("from the panel: a modifier (with its sign or not), or a roll", async () => {
    const { t, ann, nortella } = await party();
    for (const [roll, expression] of [["+8", "1d20+8"], ["8", "1d20+8"], [" 0 ", "1d20+0"], ["-2", "1d20-2"], ["", "1d20"], ["3d6", "3d6"]]) {
      const said = ann.next("chat:message");
      expect(await ann.ack("fight:roll", { id: nortella.id, roll })).toEqual({ ok: true });
      expect((await said).result.expression).toBe(expression);
    }
    const said = ann.next("chat:message");
    expect(await ann.ack("fight:roll", { id: nortella.id, roll: "30" })).toEqual({ ok: true });
    const { result } = await said;
    expect(result.total).toBeGreaterThan(30);                                     // the die is rolled too
    expect((await fight(ann, t)).order).toEqual([{ id: nortella.id, init: result.total }]);
  });

  it("sorts the highest first, ties after, none last; a guest too", async () => {
    const p = await party(), g = await (await guest(p.gm, p.t)).enter(p.t);
    const mouse = await put(g, p.t, "Mouse");
    await p.gm.ack("fight:set", { id: p.goblin.id, init: 10 });
    await p.gm.ack("fight:set", { id: p.boris.id, init: null });
    await p.ann.ack("fight:set", { id: p.nortella.id, init: 12 });
    expect(await say(g, "/r initiative:@Mouse:10")).toEqual({ ok: true });
    expect((await fight(g, p.t)).order.map((f: any) => f.id)).toEqual([p.nortella.id, p.goblin.id, mouse.id, p.boris.id]);
  });
});

describe("the turns", () => {
  it("go round, and count rounds", async () => {
    const p = await fighting();
    const seen = [];
    for (let i = 0; i < 4; i++) { const f = await fight(p.gm, p.t); seen.push([f.turn, f.round]); await next(p.gm, p); }
    expect(seen).toEqual([[p.goblin.id, 1], [p.nortella.id, 1], [p.boris.id, 1], [p.goblin.id, 2]]);
  });

  it("call the player by name, and nobody for the master's", async () => {
    const p = await fighting();
    const said = p.bob.next("chat:message");
    await next(p.gm, p);
    expect(await said).toMatchObject({ kind: "event", author: "", body: "@Nortella, it's your turn!", mentions: [{ name: "Nortella", key: `u:${p.ann.id}` }] });
    await next(p.gm, p);
    await next(p.gm, p);
    await pause(100);
    expect((await messages(p.gm, p.t)).map(m => m.body)).toEqual(["@Nortella, it's your turn!", "@Boris, it's your turn!"]);
    expect((await messages(p.gm, p.t))[0].mentions).toHaveLength(1);                 // kept
  });

  it("are ended by who runs the table, or by the player on their own token's turn; and only once", async () => {
    const p = await fighting();
    expect(await next(p.ann, p)).toMatchObject({ ok: false, error: "You can only end your own turn" });   // the goblin's
    expect(await next(p.gm, p)).toEqual({ ok: true });
    expect(await next(p.bob, p)).toMatchObject({ ok: false });                         // Nortella's, not his
    expect(await next(p.watcher, p)).toMatchObject({ ok: false });
    expect(await p.ann.ack("fight:next", { turn: p.boris.id })).toMatchObject({ ok: false });   // not hers, by name
    expect(await next(p.ann, p)).toEqual({ ok: true });                                // her own turn
    expect((await fight(p.gm, p.t)).turn).toBe(p.boris.id);
    // pressed twice at the same moment, by him and the master
    const both = { turn: p.boris.id };
    expect(await Promise.all([p.bob.ack("fight:next", both), p.gm.ack("fight:next", both)])).toEqual([{ ok: true }, { ok: true }]);
    expect(await fight(p.gm, p.t)).toMatchObject({ turn: p.goblin.id, round: 2 });
  });

  it("begin, go back and end only by who runs the table", async () => {
    const p = await party();
    expect(await p.gm.ack("fight:next", { turn: null })).toMatchObject({ ok: false });      // nobody's in
    await p.ann.ack("fight:set", { id: p.nortella.id, init: 5 });
    expect(await p.ann.ack("fight:next", { turn: null })).toMatchObject({ ok: false });
    await p.gm.ack("fight:next", { turn: null });
    for (const e of ["fight:back", "fight:end", "fight:remove", "fight:move"])
      expect(await p.ann.ack(e, { id: p.nortella.id, turn: p.nortella.id, before: null }), e).toMatchObject({ ok: false });
    expect(await p.gm.ack("fight:back", { turn: p.nortella.id })).toEqual({ ok: true });
    expect(await fight(p.gm, p.t)).toMatchObject({ turn: null, round: 0 });
    expect(await p.gm.ack("fight:end", {})).toEqual({ ok: true });
    expect(await fight(p.gm, p.t)).toEqual({ order: [], turn: null, round: 0 });
  });

  it("follow the order as it's changed", async () => {
    const p = await fighting();
    await p.gm.ack("fight:move", { id: p.boris.id, before: p.nortella.id });
    expect((await fight(p.gm, p.t)).order.map((f: any) => f.id)).toEqual([p.goblin.id, p.boris.id, p.nortella.id]);
    await p.gm.ack("fight:move", { id: p.goblin.id, before: null });
    expect(await fight(p.gm, p.t)).toMatchObject({ turn: p.goblin.id, round: 1 });           // still the goblin's
    await p.gm.ack("fight:remove", { id: p.goblin.id });                                      // the last one: a new round
    expect(await fight(p.gm, p.t)).toMatchObject({ turn: p.boris.id, round: 2 });
  });

  it("pass on when the token leaves the table", async () => {
    const p = await fighting();
    const said = p.ann.next("chat:message");
    await p.gm.ack("token:remove", { id: p.goblin.id });
    expect(await fight(p.gm, p.t)).toMatchObject({ turn: p.nortella.id, round: 1, order: [{ id: p.nortella.id }, { id: p.boris.id }] });
    expect((await said).body).toBe("@Nortella, it's your turn!");
    for (const x of [p.nortella, p.boris]) await p.gm.ack("token:remove", { id: x.id });
    expect(await fight(p.gm, p.t)).toEqual({ order: [], turn: null, round: 0 });
  });

  it("are kept", async () => {
    const p = await fighting();
    await flushScenes();
    const [row] = await query("SELECT fight FROM session_maps WHERE session_id = ?", [p.t]);
    expect(typeof row.fight === "string" ? JSON.parse(row.fight) : row.fight).toEqual(await fight(p.gm, p.t));
  });

  it("belong to one table", async () => {
    const p = await fighting(), other = await user();
    const t = await table(other);
    await other.enter(t);
    const seen = other.listen("fight:state");
    for (const e of ["fight:roll", "fight:set", "fight:remove", "effect:add"]) await other.ack(e, { id: p.goblin.id, init: 1, roll: "", name: "x" });
    other.socket.emit("fight:get", { session_id: p.t });
    await pause();
    expect(seen.filter(f => f.order.length)).toEqual([]);
    expect((await fight(p.gm, p.t)).order).toHaveLength(3);
  });
});

describe("effects", () => {
  it("are put on anyone by anyone who plays; everyone sees it, and it's said", async () => {
    const p = await party();
    const seen = p.watcher.next("token:updated"), said = p.gm.next("chat:message");
    expect(await say(p.ann, "/r effect:@goblin:blind:1")).toEqual({ ok: true });
    expect(await seen).toMatchObject({ id: p.goblin.id, patch: { effects: [{ name: "blind", turns: 1, by: `u:${p.ann.id}` }] } });
    expect(await said).toMatchObject({ kind: "event", author: `u:${p.ann.id}`, body: "Goblin: blind (1)" });
    expect(await say(p.ann, "/r effect:@Nortella: mage armor ")).toEqual({ ok: true });
    expect(await effects(p, p.nortella.id)).toEqual([["mage armor", null]]);
    expect(await p.ann.ack("effect:add", { id: p.goblin.id, name: "Blind", turns: 3 })).toEqual({ ok: true });       // starts over
    expect(await effects(p, p.goblin.id)).toEqual([["Blind", 3]]);
    expect(await say(p.watcher, "/r effect:@goblin:happy")).toMatchObject({ ok: false });
    for (const bad of ["/r effect:@goblin", "/r effect:@troll:blind:1", "/r effect:@goblin:blind:soon", "/r effect"])
      expect(await say(p.ann, bad), bad).toMatchObject({ ok: false });
  });

  it("count their bearer's turns, not the one they began in", async () => {
    const p = await fighting();                                                     // the goblin's turn
    await say(p.ann, "/r effect:@Boris:slow:2");
    await say(p.gm, "/r effect:@Goblin:shield:1");                                  // on itself, now
    await next(p.gm, p);
    expect(await effects(p, p.goblin.id)).toEqual([["shield", 1]]);
    await next(p.gm, p); await next(p.gm, p);
    expect(await effects(p, p.boris.id)).toEqual([["slow", 1]]);
    await next(p.gm, p);
    expect(await effects(p, p.goblin.id)).toEqual([]);
    await next(p.gm, p); await next(p.gm, p);
    expect(await effects(p, p.boris.id)).toEqual([]);
    expect((await messages(p.gm, p.t)).map(m => m.body)).toEqual(expect.arrayContaining(["Goblin: shield ended", "Boris: slow ended"]));
  });

  it("come back when the turn is taken back, as they were", async () => {
    const p = await fighting();
    await say(p.gm, "/r effect:@Nortella:slow:2");
    await say(p.gm, "/r effect:@Nortella:blind:1");
    await next(p.gm, p);                                                            // Nortella's turn
    await next(p.gm, p);                                                           // ends it
    expect(await effects(p, p.nortella.id)).toEqual([["slow", 1]]);
    await say(p.gm, "/r effect:@Nortella:cursed");
    await p.gm.ack("fight:back", { turn: p.boris.id });
    expect(await effects(p, p.nortella.id)).toEqual([["slow", 2], ["blind", 1], ["cursed", null]]);
  });

  it("are taken off by whoever put them, has the token, or runs the table", async () => {
    const p = await party();
    const add = async (by: Person, id: string, name: string) => {
      await by.ack("effect:add", { id, name, turns: null });
      return (await tokens(p.gm, p.t)).find(x => x.id === id).effects.find((e: any) => e.name === name).id;
    };
    const e = await add(p.ann, p.goblin.id, "blind");
    expect(await p.bob.ack("effect:remove", { id: p.goblin.id, effect: e })).toMatchObject({ ok: false });
    expect(await p.ann.ack("effect:remove", { id: p.goblin.id, effect: e })).toEqual({ ok: true });
    const f = await add(p.gm, p.boris.id, "cursed");
    expect(await p.bob.ack("effect:remove", { id: p.boris.id, effect: f })).toEqual({ ok: true });
    expect(await p.bob.ack("effect:remove", { id: p.boris.id, effect: f })).toEqual({ ok: true });      // twice is fine
    expect(await effects(p, p.goblin.id)).toEqual([]);
  });

  it("can't be slipped in with the token, and are kept within limits", async () => {
    const p = await party();
    await p.ann.ack("token:update", { id: p.nortella.id, patch: { effects: [{ id: "x", name: "god", turns: null, by: "" }], initRoll: "99d99" } });
    expect((await tokens(p.gm, p.t)).find(x => x.id === p.nortella.id)).not.toHaveProperty("effects");
    await p.ann.ack("effect:add", { id: p.nortella.id, name: "<b>" + "x".repeat(50), turns: 5000 });
    expect(await effects(p, p.nortella.id)).toEqual([["b" + "x".repeat(39), 99]]);
    for (let i = 0; i < 99; i++) {                              // the gm too, and waiting when told to slow down
      const by = i % 2 ? p.gm : p.ann;
      let r = await by.ack("effect:add", { id: p.nortella.id, name: "e" + i, turns: null });
      while (r.ok === false && /slow down/i.test(r.error ?? "")) { await pause(1000); r = await by.ack("effect:add", { id: p.nortella.id, name: "e" + i, turns: null }); }
      expect(r).toEqual({ ok: true });
    }
    await pause(4000);
    expect(await p.ann.ack("effect:add", { id: p.nortella.id, name: "one more", turns: null })).toMatchObject({ ok: false });
    expect(await p.ann.ack("effect:add", { id: p.nortella.id, name: " ", turns: 1 })).toMatchObject({ ok: false });
  });

  it("that count turns end with the fight", async () => {
    const p = await fighting();
    await say(p.gm, "/r effect:@Goblin:blind:5");
    await say(p.gm, "/r effect:@Goblin:cursed");
    await p.gm.ack("fight:end", {});
    expect(await effects(p, p.goblin.id)).toEqual([["cursed", null]]);
  });
});

describe("mentions", () => {
  it("know whose name it is: a character's, or a person's", async () => {
    const p = await party();
    const got = p.bob.next("chat:message");
    await say(p.gm, `@nortella, watch out! @${p.bob.name} too, and @Nobody, me@Boris.com`);
    expect((await got).mentions).toEqual([
      { name: "Nortella", key: `u:${p.ann.id}` }, { name: p.bob.name, key: `u:${p.bob.id}` }, { name: "Boris", key: `u:${p.bob.id}` }]);
    const plain = p.bob.next("chat:message");
    await say(p.gm, "Nortella");
    expect((await plain).mentions).toEqual([]);
  });
});
