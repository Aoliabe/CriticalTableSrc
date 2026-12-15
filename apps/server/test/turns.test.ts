// The turn economy (System -> Turn economy): what a token may do each turn, counted, warned about or stopped.
import { describe, expect, it } from "vitest";
import { DEFAULT_TURNS, DEFAULT_GRID, cellsBetween, cleanActionRules, cleanTurnChanges, cleanTurns, countedParts, costsOf, economyOf, leftOf, spend as spendPlan, turnPlan, type Spent, type TurnEconomy, type TurnPlan, type TurnUse, type MoveStep } from "@criticaltable/shared";
import { Person, member, pause, table, useServer, user } from "./support/server";

/** Spending by an economy's built-in plan, or by a plan already made. */
const spend = (e: TurnEconomy | TurnPlan, s: Spent | undefined, use: TurnUse, own: boolean, step?: MoveStep) => spendPlan("parts" in e ? e : turnPlan(e), s, use, own, step);
/** Each counted part's number, by id. */
const counts = (p: TurnPlan) => Object.fromEntries(countedParts(p).map(x => [x.id, x.n]));
const left = (e: TurnEconomy, s: Spent | undefined) => Object.fromEntries(leftOf(turnPlan(e), s).map(x => [x.id, x.left]));

describe("spending", () => {
  const e: TurnEconomy = { ...DEFAULT_TURNS, mode: "count" };

  it("a move lasts until the token acts", () => {
    let s = spend(e, undefined, "move", true);
    expect(s).toEqual({ spent: { m: 1, a: 0, r: 0, run: true }, over: null });
    s = spend(e, s.spent, "move", true);                                       // still the same move
    expect(s.over).toBeNull();
    s = spend(e, s.spent, "action", true);
    expect(s).toEqual({ spent: { m: 1, a: 1, r: 0 }, over: null });
    expect(spend(e, s.spent, "move", true).over).toBe("move");
    expect(spend(e, s.spent, "action", true).over).toBe("action");
  });

  it("converts what's left when the master allows it", () => {
    const both = { ...e, movesAsActions: true };
    let s = spend(both, undefined, "action", true);                              // the action
    s = spend(both, s.spent, "action", true);                                    // then the move, as an action
    expect(s).toEqual({ spent: { m: 1, a: 1, r: 0 }, over: null });
    const moving = spend(e, { m: 1, a: 0, r: 0 }, "move", true);              // a second move, from the action
    expect(moving).toEqual({ spent: { m: 1, a: 1, r: 0, run: true }, over: null });
    expect(spend({ ...e, actionsAsMoves: false }, { m: 1, a: 0, r: 0 }, "move", true).over).toBe("move");
  });

  it("out of its turn, acting is a reaction and moving isn't allowed", () => {
    const s = spend(e, undefined, "action", false);
    expect(s).toEqual({ spent: { m: 0, a: 0, r: 1 }, over: null });
    expect(spend(e, s.spent, "action", false).over).toBe("reaction");
    expect(spend(e, undefined, "move", false).over).toBe("turn");
    expect(left(e, s.spent)).toEqual({ move: 1, action: 1, bonus: 0, reaction: 0 });
  });

  it("a bonus action, a reaction on its own turn, and a free one", () => {
    const b = { ...e, bonus: 1 };
    let s = spend(b, undefined, "bonus", true);
    expect(s).toEqual({ spent: { m: 0, a: 0, b: 1, r: 0 }, over: null });
    expect(spend(b, s.spent, "bonus", true).over).toBe("bonus");
    expect(spend(e, undefined, "bonus", true).over).toBe("bonus");            // none by default
    s = spend(b, s.spent, "reaction", true);
    expect(s.spent).toEqual({ m: 0, a: 0, b: 1, r: 1 });
    expect(spend(b, s.spent, "free", true)).toEqual({ spent: s.spent, over: null });
  });

  it("by distance: going past the token's movement spends the next move, then an action", () => {
    const far = (cells: number) => ({ cells, speed: 6 });                   // Deslocamento 9 m, 1.5 m cells
    let s = spend(e, undefined, "move", true, far(4));
    expect(s).toEqual({ spent: { m: 1, a: 0, r: 0, run: true, d: 4, p: 1 }, over: null });
    s = spend(e, s.spent, "move", true, far(2));                             // 6 cells: still one move
    expect(s.spent).toMatchObject({ m: 1, a: 0, d: 6, p: 1 });
    s = spend(e, s.spent, "move", true, far(1));                             // 7: the action becomes a move
    expect(s).toMatchObject({ spent: { m: 1, a: 1, d: 7, p: 2 }, over: null });
    s = spend(e, s.spent, "move", true, far(6));                             // 13: nothing left
    expect(s).toMatchObject({ spent: { m: 1, a: 1, p: 3 }, over: "move" });
    expect(spend(e, s.spent, "move", true, far(1)).over).toBeNull();          // said once
    expect(spend(e, undefined, "move", true, { cells: 20, speed: null }).over).toBeNull();      // unknown movement: any length
  });

  it("measures a step by the grid's diagonals", () => {
    const g = { ...DEFAULT_GRID, width: 70, height: 70 };
    expect(cellsBetween({ ...g, diagonals: "one" }, { x: 0, y: 0 }, { x: 210, y: 140 })).toBe(3);
    expect(cellsBetween({ ...g, diagonals: "double" }, { x: 0, y: 0 }, { x: 210, y: 140 })).toBe(5);
    expect(cellsBetween({ ...g, diagonals: "alternate" }, { x: 0, y: 0 }, { x: 210, y: 140 })).toBe(4);
  });

  it("split movement: acting doesn't end the move", () => {
    const split = { ...e, splitMoves: true };
    let s = spend(split, undefined, "move", true);
    s = spend(split, s.spent, "action", true);
    expect(s).toEqual({ spent: { m: 1, a: 1, r: 0, run: true }, over: null });
    expect(spend(split, s.spent, "move", true).over).toBeNull();               // the rest of the same move
  });

  it("two- and three-action activities", () => {
    const pf = { ...e, moves: 0, actions: 3, actionsAsMoves: true };
    let s = spend(pf, undefined, "action2", true);
    expect(s).toEqual({ spent: { m: 0, a: 2, r: 0 }, over: null });
    expect(spend(pf, s.spent, "action2", true).over).toBe("action");
    s = spend(pf, s.spent, "move", true);                                      // a move, from the last action
    expect(s.spent.a).toBe(3);
    const mb = { ...e, movesAsActions: true };                                  // 1 move + 1 action: a full-round action
    expect(spend(mb, undefined, "action2", true)).toEqual({ spent: { m: 1, a: 1, r: 0 }, over: null });
    expect(spend(mb, undefined, "action3", true).over).toBe("action");
  });

  it("is cleaned", () => {
    expect(cleanTurns({ mode: "x", moves: 40, actions: -2, reactions: "a", movesAsActions: "yes" }))
      .toEqual({ ...DEFAULT_TURNS, moves: 9, actions: -1 });
    expect(cleanTurns(undefined)).toEqual(DEFAULT_TURNS);
  });
});

describe("effects on the turn", () => {
  const e: TurnEconomy = { ...DEFAULT_TURNS, mode: "count" };
  const book = [
    { name: "Hasted", turn: [{ part: "actions" as const, value: 1 }, { part: "moves" as const, value: 1 }] },
    { name: "Slowed", turn: [{ part: "actions" as const, value: -1 }, { part: "reactions" as const, value: -3 }] },
    { name: "Paralyzed", turn: [{ part: "actions" as const, value: 0, set: true }, { part: "moves" as const, value: 0, set: true }] },
    { name: "Dazed", turn: [{ part: "actions" as const, value: 1, set: true }] },
  ];
  it("adds, then sets (the lowest), within 0 and 9", () => {
    expect(counts(economyOf(turnPlan(e), [{ name: "hasted" }], book))).toMatchObject({ move: 2, action: 2, reaction: 1 });
    expect(counts(economyOf(turnPlan(e), [{ name: "Slowed" }], book))).toMatchObject({ action: 0, reaction: 0 });
    expect(counts(economyOf(turnPlan(e), [{ name: "Hasted" }, { name: "Paralyzed" }], book))).toMatchObject({ move: 0, action: 0 });
    expect(counts(economyOf(turnPlan(e), [{ name: "Dazed" }, { name: "Paralyzed" }], book)).action).toBe(0);
    const plain = turnPlan(e);
    expect(economyOf(plain, [{ name: "Blind" }], book)).toBe(plain);
    const hasted = economyOf(turnPlan(e), [{ name: "Hasted" }], book);
    let s = spend(hasted, undefined, "action", true);
    expect(spend(hasted, s.spent, "action", true).over).toBeNull();          // the extra action
  });
  it("is cleaned", () => {
    expect(cleanTurnChanges([{ part: "actions", value: 3 }, { part: "action", value: 1 }, { part: "moves", value: 0 }, { part: "", value: 1 },
      { part: "bonus", value: -40 }, { part: "reactions", value: -2, set: true }, { part: "Padrão", value: 1 }]))
      .toEqual([{ part: "action", value: 3 }, { part: "bonus", value: -9 }, { part: "reaction", value: -1, set: true }, { part: "Padrão", value: 1 }]);
    expect(cleanTurnChanges([{ part: "moves", value: 0, set: true }])).toEqual([{ part: "move", value: 0, set: true }]);
  });
});

describe("unlimited (−1)", () => {
  const e: TurnEconomy = { ...DEFAULT_TURNS, mode: "block", reactions: -1, actions: -1 };
  it("is kept by cleanTurns and never runs out", () => {
    expect(cleanTurns({ reactions: -1, moves: -7 })).toMatchObject({ reactions: -1, moves: -1 });
    let s = spend(e, undefined, "reaction", false).spent;
    for (let i = 0; i < 20; i++) { const r = spend(e, s, "reaction", false); expect(r.over).toBeNull(); s = r.spent; }
    expect(spend(e, s, "action3", true).over).toBeNull();
    expect(left(e, s)).toMatchObject({ reaction: -1, action: -1, move: 1 });
  });
  it("stays unlimited with effects, unless one sets a number", () => {
    const book = [{ name: "Slowed", turn: [{ part: "reactions" as const, value: -3 }] }, { name: "Frozen", turn: [{ part: "reactions" as const, value: 0, set: true }] },
      { name: "Alert", turn: [{ part: "moves" as const, value: -1, set: true }] }];
    expect(counts(economyOf(turnPlan(e), [{ name: "Slowed" }], book)).reaction).toBe(-1);
    expect(counts(economyOf(turnPlan(e), [{ name: "Frozen" }], book)).reaction).toBe(0);
    expect(counts(economyOf(turnPlan(e), [{ name: "Alert" }], book)).move).toBe(-1);
    expect(counts(economyOf(turnPlan(e), [{ name: "Alert" }, { name: "Frozen" }], book))).toMatchObject({ move: -1, reaction: 0 });
  });
});

describe("a turn list (Tormenta20's)", () => {
  const actions = cleanActionRules({ lists: [{ name: "Execução", options: [
    { name: "Padrão", value: 1 },
    { name: "Movimento", value: 1, turn: { role: "move", or: "Padrão" } },
    { name: "Completa", turn: { takes: [{ name: "Padrão" }, { name: "Movimento" }] } },
    { name: "Livre" },
    { name: "Reação", turn: { role: "reaction" } },
  ] }] });
  const e: TurnEconomy = { ...DEFAULT_TURNS, mode: "count", list: "execução" };
  const plan = turnPlan(e, actions);
  it("its options are the parts", () => {
    expect(plan.custom).toBe(true);
    expect(counts(plan)).toEqual({ Padrão: 1, Movimento: 1, Livre: -1, Reação: -1 });
    expect(costsOf(plan).map(p => p.id)).toEqual(["Padrão", "Completa", "Livre", "Reação", "free"]);
    expect(turnPlan({ ...e, list: "nenhuma" }, actions).custom).toBe(false);
  });
  it("spends them by name, falls back, takes others", () => {
    let s = spend(plan, undefined, "Padrão", true);
    expect(s).toEqual({ spent: { m: 0, a: 0, r: 0, u: { Padrão: 1 } }, over: null });
    expect(spend(plan, s.spent, "padrão", true).over).toBe("Padrão");
    s = spend(plan, undefined, "move", true);
    s = spend(plan, s.spent, "move", true, { cells: 99, speed: 1 });         // past its movement: the standard action becomes a move
    expect(s.spent.u).toEqual({ Movimento: 1, Padrão: 1 });
    expect(spend(plan, undefined, "Completa", true)).toEqual({ spent: { m: 0, a: 0, r: 0, u: { Padrão: 1, Movimento: 1 } }, over: null });
    expect(spend(plan, { m: 0, a: 0, r: 0, u: { Padrão: 1 } }, "Completa", true).over).toBe("Padrão");
    expect(spend(plan, { m: 0, a: 0, r: 0, u: { Movimento: 1 } }, "Completa", true).over).toBe("Movimento");
    expect(spend(plan, undefined, "Livre", true).over).toBeNull();
    expect(spend(plan, undefined, "Padrão", false).spent.u).toEqual({ Reação: 1 });      // out of turn: a reaction
  });
  it("effects change its options", () => {
    const book = [{ name: "Lento", turn: [{ part: "padrão", value: 0, set: true }] }];
    expect(counts(economyOf(plan, [{ name: "Lento" }], book)).Padrão).toBe(0);
  });
});

useServer();

const image = { assetId: "a".repeat(64), name: "orc.png", mime: "image/png", size: 1234 };
const tokens = async (p: Person, t: string) => (await p.ask("token:list", { session_id: t }, "token:all")).tokens as any[];
const fight = async (p: Person, t: string) => await p.ask("fight:get", { session_id: t }, "fight:state") as any;
async function put(p: Person, t: string, name: string) {
  const before = new Set((await tokens(p, t)).map(x => x.id));
  expect(await p.ack("token:add", { asset: image, name })).toEqual({ ok: true });
  return (await tokens(p, t)).find(x => !before.has(x.id)) as any;
}
/** A goblin (20) and ann's Nortella (15), fighting, with the turn economy in that mode. */
async function fighting(mode: string) {
  const gm = await user("gm");
  const t = await table(gm);
  const ann = await member(gm, t, "player");
  for (const p of [gm, ann]) await p.enter(t);
  const goblin = await put(gm, t, "Goblin"), nortella = await put(ann, t, "Nortella");
  expect(await gm.ack("settings:set", { system: { turns: { mode } } })).toEqual({ ok: true });
  for (const [x, init] of [[goblin, 20], [nortella, 15]] as const) expect(await gm.ack("fight:set", { id: x.id, init })).toEqual({ ok: true });
  expect(await gm.ack("fight:next", { turn: null })).toEqual({ ok: true });
  const next = async () => gm.ack("fight:next", { turn: (await fight(gm, t)).turn });
  const move = (p: Person, id: string, x: number) => p.ack("token:update", { id, patch: { x } });
  return { t, gm, ann, goblin, nortella, next, move };
}

describe("on the table", () => {
  it("blocks a player's move out of turn and a second move; never the master", async () => {
    const f = await fighting("block");
    expect(await f.move(f.ann, f.nortella.id, 70)).toMatchObject({ ok: false, error: "It isn't this token's turn" });
    expect(await f.move(f.gm, f.nortella.id, 70)).toEqual({ ok: true });       // the master moving her: not counted
    await f.next();
    expect(await f.move(f.ann, f.nortella.id, 140)).toEqual({ ok: true });
    expect(await f.move(f.ann, f.nortella.id, 210)).toEqual({ ok: true });     // the same move, dragged on
    expect((await fight(f.ann, f.t)).spent[f.nortella.id]).toMatchObject({ m: 1, a: 0, r: 0 });
    await f.next();                                                            // the goblin's turn
    expect(await f.move(f.gm, f.goblin.id, 70)).toEqual({ ok: true });
    expect(await f.move(f.gm, f.goblin.id, 140)).toEqual({ ok: true });
    expect((await fight(f.gm, f.t)).spent?.[f.goblin.id]).toBeUndefined();    // the master's monster: not counted
    await f.next();                                                            // hers again: a fresh turn
    expect((await fight(f.gm, f.t)).spent?.[f.nortella.id]).toBeUndefined();
  });

  it("warns once when a token goes over, and lets it", async () => {
    const f = await fighting("warn");
    const said = f.gm.next("chat:message");
    expect(await f.move(f.ann, f.nortella.id, 70)).toEqual({ ok: true });
    expect((await said).body).toMatch(/^Nortella /);
    expect(await f.move(f.ann, f.nortella.id, 140)).toEqual({ ok: true });
    await pause(100);
    const all = (await f.gm.ask("chat:history", { session_id: f.t }, "chat:history")).messages as any[];
    expect(all.filter(m => m.body.startsWith("Nortella "))).toHaveLength(1);
  });

  it("a roll on targets costs what its picker says", async () => {
    const f = await fighting("block");
    await f.next();                                                            // Nortella's turn
    const hp = (await f.gm.ask("resources:list", { session_id: f.t }, "resources:data")).resources[0].id as number;
    const roll = (cost?: string) => f.ann.ack("chat:target", { way: "hurt", dice: "1d4", targets: [f.goblin.id], resources: [hp], roller: f.nortella.id, ...(cost ? { cost } : {}) });
    expect(await roll("bonus")).toMatchObject({ ok: false, error: "No bonus action left this turn" });
    expect(await roll("free")).toEqual({ ok: true });
    expect(await roll()).toEqual({ ok: true });                                // an action
    expect((await fight(f.ann, f.t)).spent[f.nortella.id]).toMatchObject({ a: 1 });
  });

  it("a save may cost a reaction, once", async () => {
    const f = await fighting("block");                                         // the goblin's turn
    expect(await f.ann.ack("fight:react", { id: f.nortella.id })).toEqual({ ok: true });
    expect((await fight(f.ann, f.t)).spent[f.nortella.id]).toMatchObject({ r: 1 });
    expect(await f.ann.ack("fight:react", { id: f.nortella.id })).toMatchObject({ ok: false, error: "No reaction left this round" });
    expect(await f.ann.ack("fight:react", { id: f.goblin.id })).toMatchObject({ ok: false });   // not hers
  });

  it("an effect on the token changes what it may do", async () => {
    const f = await fighting("block");
    expect(await f.gm.ack("settings:set", { system: { turns: { mode: "block" } }, effects: { put: [{ name: "Hasted", mods: [], turn: [{ part: "moves", value: 1 }] }] } })).toEqual({ ok: true });
    expect(await f.gm.ack("effect:add", { id: f.nortella.id, name: "Hasted", turns: null })).toEqual({ ok: true });
    await f.next();                                                            // Nortella's turn
    expect(await f.move(f.ann, f.nortella.id, 140)).toEqual({ ok: true });
    expect(await f.ann.ack("fight:react", { id: f.nortella.id })).toEqual({ ok: true });   // ends the move
    expect(await f.move(f.ann, f.nortella.id, 210)).toEqual({ ok: true });     // a second move, from Hasted (the action stays)
    expect((await fight(f.ann, f.t)).spent[f.nortella.id]).toMatchObject({ m: 2, a: 0 });
  });

  it("counts nothing when it's off", async () => {
    const f = await fighting("off");
    expect(await f.move(f.ann, f.nortella.id, 70)).toEqual({ ok: true });
    expect((await fight(f.gm, f.t)).spent).toBeUndefined();
  });
});
