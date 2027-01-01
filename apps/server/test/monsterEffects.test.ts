// A monster's own effects (its bestiary's) go on its token as it's placed; players don't see them, and damage goes by them all the same.
import { describe, expect, it } from "vitest";
import { member, table, useServer, user } from "./support/server";

useServer();

const image = { assetId: "a".repeat(64), name: "orc.png", mime: "image/png", size: 1234 };
const book = { put: [
  { name: "Weakness", mods: [], params: [{ name: "To", text: "fire" }, { name: "Value", default: 5 }] },
  { name: "Aura", mods: [] },
  { name: "Tough", mods: [], res: [] },
] };
const effects = [{ name: "Weakness", params: { To: "cold", Value: 3 } }, { name: "Aura", shown: true }];

describe("what a monster comes with", () => {
  it("is on its token from the start: players see only what's shown, also after a change", async () => {
    const gm = await user("gm"), t = await table(gm), ann = await member(gm, t, "player");
    for (const p of [gm, ann]) await p.enter(t);
    expect(await gm.ack("settings:set", { effects: book })).toEqual({ ok: true });
    expect(await gm.ack("token:add", { asset: image, name: "Ghost", kind: "monster", effects })).toEqual({ ok: true });
    const list = async (who: typeof gm) => (await who.ask("token:list", { session_id: t }, "token:all")).tokens as any[];
    const names = async (who: typeof gm) => (await list(who))[0].effects.map((e: any) => e.name);
    const ghost = (await list(gm))[0];
    expect(ghost.effects).toMatchObject([{ name: "Weakness", turns: null, secret: true, texts: { to: "cold" }, vars: { value: 3 } }, { name: "Aura", turns: null }]);
    expect(await names(ann)).toEqual(["Aura"]);

    const told = ann.next("token:updated");
    expect(await gm.ack("effect:add", { id: ghost.id, name: "Tough" })).toEqual({ ok: true });
    expect((await told as any).patch.effects.map((e: any) => e.name)).toEqual(["Aura", "Tough"]);
    expect(await names(gm)).toEqual(["Weakness", "Aura", "Tough"]);
    expect(await names(ann)).toEqual(["Aura", "Tough"]);
  });

  it("only from who runs the table", async () => {
    const gm = await user("gm"), t = await table(gm), ann = await member(gm, t, "player");
    for (const p of [gm, ann]) await p.enter(t);
    expect(await ann.ack("token:add", { asset: image, name: "Ann", effects })).toEqual({ ok: true });
    expect((await gm.ask("token:list", { session_id: t }, "token:all") as any).tokens[0].effects ?? []).toEqual([]);
  });
});
