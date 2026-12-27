// The last changes at a table: undone and done again by those who run it, never over a newer change.
import { describe, expect, it } from "vitest";
import { Person, member, pause, table, useServer, user } from "./support/server";

useServer();

const image = { assetId: "a".repeat(64), name: "orc.png", mime: "image/png", size: 1234 };
const tokens = async (p: Person, t: string) => (await p.ask("token:list", { session_id: t }, "token:all")).tokens as any[];
/** As it stands once what's on its way arrived: each change tells it too. */
const log = async (p: Person) => {
  const heard = p.listen("log:state");
  p.socket.emit("log:get", {});
  await pause(200);
  return (heard[heard.length - 1] as any).entries as any[];
};
const OK = { ok: true };
/** Past the time in which changes go together. */
const apart = () => pause(1050);

async function party() {
  const gm = await user("gm"), t = await table(gm), ann = await member(gm, t, "player");
  for (const p of [gm, ann]) await p.enter(t);
  const res = (await gm.ask("resources:list", { session_id: t }, "resources:data")).resources[0].id as number;
  const put = async (p: Person, name: string, more = {}) => {
    const before = new Set((await tokens(p, t)).map(x => x.id));
    expect(await p.ack("token:add", { asset: image, name, x: 100, y: 100, ...more })).toEqual(OK);
    const id = (await tokens(p, t)).find(x => !before.has(x.id)).id as string;
    expect(await p.ack("token:update", { id, patch: { res: { [res]: { v: 20, m: 20 } } }, auto: true })).toEqual(OK);
    return id;
  };
  const orc = await put(gm, "Orc"), nor = await put(ann, "Nortella");
  const at = async (id: string) => (await tokens(gm, t)).find(x => x.id === id);
  const set = (p: Person, id: string, v: number, more = {}) => p.ack("token:update", { id, patch: { res: { [res]: { v, m: 20 } } }, ...more });
  const flip = (id: number, on: boolean, p = gm) => p.ack(on ? "log:redo" : "log:undo", { id });
  return { gm, ann, t, res, orc, nor, put, at, set, flip };
}

describe("the last changes", () => {
  it("a move goes back and again; not once it moved again, and only for those who run the table", async () => {
    const { gm, ann, orc, nor, at, flip } = await party();
    expect(await log(gm)).toEqual([]);                                             // filled in by itself: nobody's change
    expect(await ann.ack("token:update", { id: nor, patch: { x: 300, y: 200 } })).toEqual(OK);
    const [e] = await log(gm);
    expect(e).toMatchObject({ kind: "move", done: true, names: ["Nortella"] });
    expect(await flip(e.id, false, ann)).toMatchObject({ ok: false });
    const annHears = ann.next("token:updated");
    expect(await flip(e.id, false)).toEqual(OK);
    expect(await annHears).toMatchObject({ id: nor, patch: { x: 100, y: 100 } });
    expect(await at(nor)).toMatchObject({ x: 100, y: 100 });
    expect((await log(gm))[0].done).toBe(false);
    expect(await flip(e.id, false)).toEqual(OK);                                   // twice: nothing more
    expect(await flip(e.id, true)).toEqual(OK);
    expect(await at(nor)).toMatchObject({ x: 300, y: 200 });
    expect(await ann.ack("token:update", { id: nor, patch: { x: 500 } })).toEqual(OK);
    expect(await flip(e.id, false)).toEqual({ ok: false, error: "Nortella moved again since then" });
    expect(await at(nor)).toMatchObject({ x: 500, y: 200 });
    expect((await at(orc)).x).toBe(100);
  });

  it("several at once are one, all back or none", async () => {
    const { gm, orc, put, at, flip } = await party(), wolf = await put(gm, "Wolf");
    await Promise.all([orc, wolf].map(id => gm.ack("token:update", { id, patch: { x: 400, y: 400 } })));
    let all = await log(gm);
    expect(all).toHaveLength(1);
    expect(all[0].names.sort()).toEqual(["Orc", "Wolf"]);
    await apart();
    expect(await gm.ack("token:update", { id: wolf, patch: { x: 600 } })).toEqual(OK);
    all = await log(gm);
    expect(all).toHaveLength(2);
    expect(await flip(all[1].id, false)).toMatchObject({ ok: false });
    expect((await at(orc)).x).toBe(400);
    expect(await flip(all[0].id, false)).toEqual(OK);
    expect(await flip(all[1].id, false)).toEqual(OK);
    expect([(await at(orc)).x, (await at(wolf)).x]).toEqual([100, 100]);
  });

  it("a resource by hand, and into the sheet with it; what changed since stays", async () => {
    const { gm, orc, res, at, set, flip } = await party();
    const ch = (await gm.http("POST", "/api/characters", { name: "Orc" })).body.character.id;
    expect(await gm.ack("token:update", { id: orc, patch: { character: ch } })).toEqual(OK);
    expect(await set(gm, orc, 12)).toEqual(OK);
    const [e] = await log(gm);
    expect(e).toMatchObject({ kind: "change", names: ["Orc"], what: "HP 20 → 12" });
    let sheet = gm.next("token:sheet");
    expect(await flip(e.id, false)).toEqual(OK);
    expect(await sheet).toEqual({ id: orc, change: { [res]: { v: 8 } } });
    expect((await at(orc)).res[res]).toEqual({ v: 20, m: 20 });
    sheet = gm.next("token:sheet");
    expect(await flip(e.id, true)).toEqual(OK);
    expect(await sheet).toEqual({ id: orc, change: { [res]: { v: -8 } } });
    await apart();
    expect(await set(gm, orc, 7)).toEqual(OK);
    expect(await flip(e.id, false)).toEqual({ ok: false, error: "Orc changed again since then" });
    expect((await at(orc)).res[res].v).toBe(7);
  });

  it("an effect put on or taken off by hand", async () => {
    const { gm, orc, at, flip } = await party(), names = async () => ((await at(orc)).effects ?? []).map((x: any) => x.name);
    expect(await gm.ack("effect:add", { id: orc, name: "Burning", turns: 3 })).toEqual(OK);
    const [on] = await log(gm);
    expect(on).toMatchObject({ kind: "change", names: ["Orc"], what: "+ Burning (3)" });
    await apart();
    expect(await gm.ack("effect:remove", { id: orc, effect: (await at(orc)).effects[0].id })).toEqual(OK);
    const [off] = await log(gm);
    expect(off.what).toBe("− Burning");
    expect(await flip(on.id, false)).toMatchObject({ ok: false });                 // it's gone already
    expect(await flip(off.id, false)).toEqual(OK);
    expect(await names()).toEqual(["Burning"]);
    expect(await flip(on.id, false)).toEqual(OK);
    expect(await names()).toEqual([]);
  });

  it("a roll goes through its own undo, from here or from the chat", async () => {
    const { gm, orc, res, at, flip } = await party(), hp = async () => (await at(orc)).res[res].v;
    const said = gm.next("chat:message");
    expect(await gm.ack("chat:target", { way: "hurt", dice: "3", label: "Claw", targets: [orc], resources: [res] })).toEqual(OK);
    const m = await said, [e] = await log(gm);
    expect(e).toMatchObject({ kind: "roll", names: ["Orc"], done: true });
    expect(await flip(e.id, false)).toEqual(OK);
    expect([await hp(), (await log(gm))[0].done]).toEqual([20, false]);
    expect(await gm.ack("chat:apply", { id: m.id, on: true })).toEqual(OK);
    expect([await hp(), (await log(gm))[0].done]).toEqual([17, true]);
    expect(await log(gm)).toHaveLength(1);
  });

  it("deleted tokens come back as they were, with their place in the turn order and their character", async () => {
    const { gm, ann, t, orc, nor, at, flip } = await party();
    const ch = (await gm.http("POST", "/api/characters", { name: "Orc", forToken: true })).body.character.id;
    const kept = async () => ((await gm.http("GET", "/api/characters")).body.characters as any[]).filter(c => c.id === ch).length;
    expect(await gm.ack("token:update", { id: orc, patch: { character: ch } })).toEqual(OK);
    expect(await gm.ack("fight:set", { id: orc, init: 14 })).toEqual(OK);
    expect(await gm.ack("effect:add", { id: orc, name: "Burning", turns: 3 })).toEqual(OK);
    const was = await at(orc);
    expect(await gm.ack("token:removeMany", { ids: [orc, nor] })).toEqual(OK);
    expect(await tokens(gm, t)).toEqual([]);
    const [e] = await log(gm);
    expect(e).toMatchObject({ kind: "gone", names: ["Orc", "Nortella"] });
    expect(await flip(e.id, false)).toEqual(OK);
    expect(await at(orc)).toEqual(was);
    expect((await gm.ask("fight:get", { session_id: t }, "fight:state") as any).order).toEqual([{ id: orc, init: 14 }]);
    expect((await tokens(ann, t)).map(x => x.id)).toContain(nor);
    expect(await flip(e.id, true)).toEqual(OK);
    expect(await tokens(gm, t)).toEqual([]);
    expect(await kept()).toBe(1);
    expect(await flip(e.id, false)).toEqual(OK);
    expect(await tokens(gm, t)).toHaveLength(2);
  });

  it("keeps the last ten", async () => {
    const { gm, orc, nor, set } = await party();
    for (let i = 0; i < 6; i++) {                                                  // one kind after the other: none go together
      expect(await set(gm, orc, 19 - i)).toEqual(OK);
      expect(await gm.ack("token:update", { id: nor, patch: { x: 200 + i } })).toEqual(OK);
    }
    const all = await log(gm);
    expect(all).toHaveLength(10);
    expect(all[0].kind).toBe("move");
    expect(all[9].what).toBe("HP 19 → 18");
  });

  it("belongs to its table, and nonsense is refused", async () => {
    const a = await party(), b = await party();
    expect(await a.set(a.gm, a.orc, 5)).toEqual(OK);
    const [e] = await log(a.gm);
    expect(await log(b.gm)).toEqual([]);
    for (const id of [e.id, 0, "1", null, { a: 1 }]) expect(await b.gm.ack("log:undo", { id })).toMatchObject({ ok: false });
    expect((await a.at(a.orc)).res[a.res].v).toBe(5);
  });
});
