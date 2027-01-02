// What using an action takes from its token's own sheet (ammo, charges, a potion): taken with the roll, given back by an undo.
import { describe, expect, it } from "vitest";
import { Person, member, pause, table, useServer, user } from "./support/server";

useServer();

const OK = { ok: true }, image = { assetId: "a".repeat(64), name: "orc.png", mime: "image/png", size: 1234 };
const ARROWS = "Gear/Arrows|c:Charges", POTION = "Gear/Potion|c:Quantity";
const SHEET = { format: "criticaltable-sheet", version: 1, name: "Hero", sections: [{ title: "Gear", kind: "Item", addable: true,
  fields: [{ name: "Quantity", type: "number", blank: 1 }, { name: "Charges", type: "number" }], entries: [{ label: "Arrows", cells: { Charges: 20 } }, { label: "Potion" }] }] };
const tokens = async (p: Person, t: string) => (await p.ask("token:list", { session_id: t }, "token:all")).tokens as any[];
async function put(p: Person, t: string, name: string) {
  const before = new Set((await tokens(p, t)).map(x => x.id));
  expect(await p.ack("token:add", { asset: image, name, x: 100, y: 100 })).toEqual(OK);
  return (await tokens(p, t)).find(x => !before.has(x.id)).id as string;
}

async function party(spending?: string) {
  const gm = await user("gm"), t = await table(gm), ann = await member(gm, t, "player");
  for (const p of [gm, ann]) await p.enter(t);
  if (spending) expect(await gm.ack("settings:set", { system: { actions: { lists: [], kinds: [], library: [], spending } } })).toEqual(OK);
  const orc = await put(gm, t, "Orc"), nor = await put(ann, t, "Nortella");
  const ch = (await ann.http("POST", "/api/characters", { name: "Nortella" })).body.character.id;
  const hp = (await gm.ask("resources:list", { session_id: t }, "resources:data")).resources[0].id as number;
  const file = (await ann.http("POST", `/api/character-sheets/${ch}`, { sheet: SHEET })).body.character.files[0].id as number;
  expect(await ann.ack("token:update", { id: nor, patch: { character: ch } })).toEqual(OK);
  const url = `/api/characters/${ch}/values/${file}`;
  const values = async () => (await ann.http("GET", `/api/characters/${ch}/values/${file}`)).body.values as Record<string, unknown>;
  const type = (v: object) => ann.http("PATCH", url, { values: v });
  const arrows = (n: number) => ({ file, key: ARROWS, name: "Arrows", n, had: 20 });
  const potion = (more = {}) => ({ file, key: POTION, name: "Potion", n: 1, had: 1, ...more });
  const shoot = async (spend: unknown[], p = ann, roller = nor) => {
    const said = gm.next("chat:message"), ack = await p.ack("chat:target", { way: "hurt", dice: "1", targets: [orc], resources: [hp], roller, spend });
    return { ack, m: ack.ok ? await said : undefined };
  };
  const entries = async () => { const heard = gm.listen("log:state"); gm.socket.emit("log:get", {}); await pause(250); return (heard.at(-1) as any).entries as any[]; };
  return { gm, ann, t, orc, nor, values, type, arrows, potion, shoot, entries };
}

describe("ammo and charges", () => {
  it("a shot takes one, an undo gives it back, done again takes it again", async () => {
    const { gm, values, arrows, shoot } = await party();
    const { m } = await shoot([arrows(1)]);
    expect(m!.result.targeted.spent).toMatchObject([{ name: "Arrows", n: 1, took: 1, left: 19 }]);
    expect(Number((await values())[ARROWS])).toBe(19);
    await shoot([arrows(1)]);
    expect(Number((await values())[ARROWS])).toBe(18);
    expect(await gm.ack("chat:apply", { id: m!.id, on: false })).toEqual(OK);
    expect(Number((await values())[ARROWS])).toBe(19);
    expect(await gm.ack("chat:apply", { id: m!.id, on: false })).toEqual(OK);                  // undone already: nothing more comes back
    expect(Number((await values())[ARROWS])).toBe(19);
    expect(await gm.ack("chat:apply", { id: m!.id, on: true })).toEqual(OK);
    expect(Number((await values())[ARROWS])).toBe(18);
  });

  it("warns by default: takes what there is, never below 0", async () => {
    const { type, values, arrows, shoot } = await party();
    await type({ [ARROWS]: "1" });
    expect((await shoot([arrows(3)])).m!.result.targeted.spent).toMatchObject([{ n: 3, took: 1, left: 0 }]);
    expect(Number((await values())[ARROWS])).toBe(0);
  });

  it("blocked: a player can't without enough, those who run the table can", async () => {
    const { gm, nor, type, values, arrows, shoot } = await party("block");
    await type({ [ARROWS]: "1" });
    expect((await shoot([arrows(2)])).ack).toEqual({ ok: false, error: "Not enough left: Arrows" });
    expect(Number((await values())[ARROWS])).toBe(1);
    expect((await shoot([arrows(1)])).ack).toEqual(OK);
    expect((await shoot([arrows(1)])).ack).toMatchObject({ ok: false });
    expect((await shoot([arrows(1)], gm, nor)).ack).toEqual(OK);
  });

  it("off takes nothing; neither does a token with no sheet", async () => {
    const off = await party("off");
    expect((await off.shoot([off.arrows(1)])).m!.result.targeted.spent).toBeUndefined();
    expect((await off.values())[ARROWS]).toBeUndefined();
    const on = await party();
    expect((await on.shoot([on.arrows(1)], on.gm, on.orc)).m!.result.targeted.spent).toBeUndefined();
    expect((await on.values())[ARROWS]).toBeUndefined();
  });

  it("a use with no roll pays too, on the log, and leaves the empty flask", async () => {
    const { gm, ann, nor, orc, values, potion, entries } = await party();
    const id = "Gear/+abc123", leaves = { key: `${id}|c:Quantity`, name: "Flask", had: 0, row: { [`${id}|new`]: "", [`${id}|label`]: "Flask" } };
    expect(await ann.ack("sheet:spend", { token: orc, spend: [potion()] })).toMatchObject({ ok: false });
    expect(await ann.ack("sheet:spend", { token: nor, spend: [potion({ leaves })] })).toEqual(OK);
    expect(await values()).toMatchObject({ [POTION]: "0", [`${id}|label`]: "Flask", [`${id}|c:Quantity`]: "1" });
    const [e] = await entries();
    expect(e).toMatchObject({ kind: "change", names: ["Nortella"], what: "-1 Potion → 0, +1 Flask" });
    expect(await gm.ack("log:undo", { id: e.id })).toEqual(OK);
    const back = await values();
    expect(Number(back[POTION])).toBe(1);
    expect(Object.keys(back).filter(k => k.startsWith(id))).toEqual([]);                      // the entry made for it goes too
    expect(await gm.ack("log:redo", { id: e.id })).toEqual(OK);
    expect(await values()).toMatchObject({ [POTION]: "0", [`${id}|c:Quantity`]: "1" });
  });
});
