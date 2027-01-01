// fight.service.ts — the turn order of a table and the effects on its tokens. Both are part of the scene, so they're kept.
import crypto from "crypto";
import {
  LIMITS, diceText, costsWithin, turnsOf, canActFor, eachTurn, sheetChange, type SheetChange, endsWithFight, isUntil, putWith, takeOff, withValues, effectResText, canAddEffects, canRemoveEffect, canRunFight, clampNumber, effectText, handlesOf, identityOf, initiativeRoll, mainDice,
  noFight, personKey, readName, runsTable, seesHidden, unseen, spend, economyOf, turnPlan, cellsBetween, cleanGrid,
  type ChatMessage, type Command, type Effect, type MonsterEffect, type TableEffect, type Fight, type Handle, type Identity, type Roll, type Token, type TokenPatch, type Resource, type Bearer, type TurnUse, type TurnOver, type Point, type MoveStep, type Spent,
  playEffects, turnDamage, isSpent, type TargetRules, withParams, withTexts, cleanVars, cleanTexts, textsIn, fire, stepCount, triggered, usesName, USES_PER, USES_MAX, type UsesPer, type EffectCounted, type EffectWhen, recount, holdNamed, sizedBy, resBefore,
} from "@criticaltable/shared";
import { nameLine, textOf } from "../../core/clean";
import { roll } from "../chat/dice";
import { forbidden, invalid, notFound } from "../../core/errors";
import type { Live } from "../../core/live";
import type { Seat } from "../../core/socket";
import type { Scene, SceneStore } from "../scene/scene.store";
import type { SightService } from "../scene/sight.service";
import type { Hooks } from "../../core/hooks";
import type { Access } from "../sessions/access";
import type { TokenViews } from "../tokens/tokens.view";
import type { Asking } from "../chat/targets.service";
import { afterTurn, backward, beforeTurn, forward, moved, placed, without } from "./fight.rules";

/** What to say in the chat about what someone did. */
export type Said = Pick<ChatMessage, "kind" | "body" | "result" | "private">;
type Lent = Pick<Token, "sizeGave" | "sizeTook">;
const lentOf = (t: Token): Lent => ({ sizeGave: { ...t.sizeGave }, sizeTook: { ...t.sizeTook } });
/** A turn that ended, to take it back. */
type Step = { id: string; was: Effect[]; ended: Effect[];
  /** the resources its effects changed (each turn, and what ended), as they were before */
  res?: Token["res"];
  /** and what its size had lent them */
  lent?: Lent;
  /** the next token's, changed by its effects as its turn began, as they were before */
  next?: { id: string; res: Token["res"]; lent?: Lent; effects?: Effect[] };
  /** what ended on other tokens with what kept it going */
  released?: Released[];
  /** its effects acted by themselves as it ended: the ones they put on it (ids) */
  put?: string[];
  /** the saving throws its effects, and the next token's, asked for in the chat (messages' ids) */
  asked?: number[] };
/** What a token's effects did by themselves: what to say, what ended, and the saving throws they ask for. */
type Acted = { said: string[]; offs: Effect[]; asks: Asking[] };
/** Effects that ended with what kept them going, and on which token. */
type Released = { map: string; token: string; effects: Effect[] };

export type FightNeeds = {
  scenes: SceneStore;
  access: Access;
  live: Live;
  roll(expression: string): Roll;
  views: Pick<TokenViews, "tell" | "resourcesOf">;
  sight: Pick<SightService, "fightOf" | "tellFight" | "sees" | "partySees" | "lit">;
  /** says something in the chat that nobody wrote */
  announce(sessionId: string, body: string, more?: Partial<Pick<ChatMessage, "mentions" | "private">>): Promise<void>;
  /** told whose turn began, when the players may know */
  hooks?: Pick<Hooks, "emit">;
  /** the table's resources, for effects that change them */
  resources?(sessionId: string): Promise<Resource[]>;
  /** takes away a kept area whose upkeep ended */
  dropArea?(sessionId: string, scene: Scene, id: string): Promise<void>;
  /** asks in the chat for the saving throws effects ask for (their messages' ids), and takes them back */
  ask?(sessionId: string, scene: Scene, list: Asking[]): Promise<number[]>;
  unask?(sessionId: string, ids: number[]): Promise<void>;
};

const MAX_STEPS = 50;
/** Why a player can't (System -> Turn economy: Block), and what the chat says when they did anyway (Warn). */
const REFUSED: Record<string, string> = { turn: "It isn't this token's turn", move: "No movement left this turn", action: "No action left this turn", bonus: "No bonus action left this turn", reaction: "No reaction left this round" };
const WENT_OVER: Record<string, string> = { turn: "moved out of turn", move: "moved with no movement left", action: "acted with no action left", bonus: "took a bonus action with none left", reaction: "reacted with no reaction left" };
/** Why it couldn't, said: a turn list's part by its name. */
const refused = (over: TurnOver, custom: boolean) => (!custom || over === "turn" ? REFUSED[over] : undefined) ?? `No ${over} left this turn`;
const wentOver = (over: TurnOver, custom: boolean) => (!custom || over === "turn" ? WENT_OVER[over] : undefined) ?? `used ${over} with none left`;
const nameOf = (t: Token) => t.name.trim() || "Token";

export function createFightService({ scenes, access, live, roll, views, sight, announce, hooks, resources, dropArea, ask, unask }: FightNeeds) {
  const steps = new Map<string, Step[]>();
  /** The table's resources; with `t`, as that token's kind has them. */
  const kinds = async (sessionId: string, t?: Token) => (!resources ? [] : t ? (await views.resourcesOf(sessionId)).named(t) : resources(sessionId));
  /** A step of `t`'s move to `to`: its length in cells, and how far one move goes by its resource named `speed` (unknown: null). */
  const stepOf = async (sessionId: string, scene: Scene, t: Token, to: Point, speed: string): Promise<MoveStep> => {
    const r = (await kinds(sessionId, t)).find(k => k.name.toLowerCase() === speed.toLowerCase()), far = r ? t.res?.[String(r.id)]?.v ?? null : null;
    return { cells: cellsBetween(scene.grid, t, to), speed: far !== null && far > 0 ? far / cleanGrid(scene.grid).perCell : null };
  };

  // ---------------------------------------------------------------- who, and which token
  function runner(seat: Seat | null): Seat {
    if (!seat || !canRunFight(seat.role)) throw forbidden("Only the owner, an admin or the master can do that");
    return seat;
  }
  async function tokenAt(seat: Seat | null, id: unknown): Promise<{ seat: Seat; scene: Scene; token: Token }> {
    if (!seat) throw forbidden("You're not at this table");
    const scene = await scenes.at(seat), token = scene.tokens.get(textOf(id));
    if (!token || !sight.sees(seat, scene, token)) throw notFound("That token is gone");
    return { seat, scene, token };
  }
  const actsFor = (seat: Seat, t: Token) => canActFor(seat.role, personKey(seat.who), t);
  /** A player's token: what its effects do to its resources may be said to everyone. */
  const playersOwn = async (sessionId: string, t: Token) => { const role = await access.roleOf(sessionId, identityOf(t.owner)); return !!role && !runsTable(role); };

  // ---------------------------------------------------------------- telling the table
  const isShown = async (sessionId: string, scene: Scene) => (await scenes.table(sessionId)).active === scene.id;
  /** `said` about a token: private when no player sees it, or on a map the players aren't at. */
  const about = async (sessionId: string, scene: Scene, t: Token, said: Said): Promise<Said> =>
    (!sight.partySees(sessionId, scene, t) || !(await isShown(sessionId, scene)) ? { ...said, private: true } : said);
  const event = (sessionId: string, scene: Scene, t: Token, body: string) => about(sessionId, scene, t, { kind: "event", body, result: null });
  function set(sessionId: string, scene: Scene, fight: Fight) {
    const before = scene.fight;
    scene.fight = fight;
    scenes.saveSoon(sessionId, scene);
    live.onMap(sessionId, scene.id).toRunners.emit("fight:state", fight);
    sight.tellFight(sessionId, scene);                        // those for whom it's the same don't hear of it at all
    const now = fight.turn ? scene.tokens.get(fight.turn) : null;
    return now && (fight.turn !== before.turn || fight.round !== before.round) ? now : null;
  }
  /** `sheet`: what of it goes into the token's character sheet too. */
  async function change(sessionId: string, scene: Scene, t: Token, patch: TokenPatch, sheet?: SheetChange) {
    const relight = patch.effects ? await sight.lit(sessionId, scene, t, patch.effects) : null;      // a torch came or went
    if (patch.effects) { const { system } = await scenes.table(sessionId); Object.assign(patch, sizedBy(t, patch, system.actions, playEffects(system), await kinds(sessionId))); }
    Object.assign(t, patch);
    scenes.saveSoon(sessionId, scene);
    await views.tell(sessionId, scene.id, t, patch, sheet, sheet ? await kinds(sessionId) : []);
    await relight?.();
  }
  /** Calls a player's character to its turn. */
  /** Sets a token's effects and resources, as a bearer of effects changed them. */
  const bear = (sessionId: string, scene: Scene, t: Token, b: Bearer, sheet?: SheetChange) =>
    change(sessionId, scene, t, { effects: b.effects, ...(b.res !== t.res ? { res: b.res } : {}) }, sheet);
  /** Takes off the effects `off` picks, giving back what they gave. */
  async function strip(sessionId: string, scene: Scene, t: Token, off: (e: Effect) => boolean) {
    const gone = (t.effects ?? []).filter(off);
    if (!gone.length) return;
    await bear(sessionId, scene, t, takeOff({ res: t.res, effects: t.effects ?? [] }, off, await kinds(sessionId)));
    await dropped(sessionId, scene, gone);
  }
  /**
   * What casters kept going ended: its kept area goes with it (on whatever map it is), and what it kept on others. `say`: what that
   * ended is said there, instead of at once. Returns it, to take it back.
   */
  async function dropped(sessionId: string, scene: Scene, ended: Effect[], say?: Said[]): Promise<Released[]> {
    for (const e of ended) if ((e.upkeep || e.hold !== undefined) && e.area) {
      const at = (await scenes.table(sessionId)).maps.find(m => m.drawings.some(d => d.id === e.area)) ?? scene;
      await dropArea?.(sessionId, at, e.area);
    }
    return ended.some(e => e.hold !== undefined) ? release(sessionId, say) : [];
  }
  /** Ends the effects whose caster no longer keeps them going (no token at the table, on any map, has what held them). */
  async function release(sessionId: string, say?: Said[]): Promise<Released[]> {
    const { maps } = await scenes.table(sessionId), out: Released[] = [];
    const every = maps.flatMap(m => [...m.tokens.values()].flatMap(t => t.effects ?? []));
    if (!every.some(e => e.held)) return out;
    const alive = new Set(every.map(e => e.id)), all = await kinds(sessionId);
    const lines = new Map<string, { names: string[]; effect: string; private: boolean }>();       // one line for each effect, however many had it
    for (const m of maps) for (const t of [...m.tokens.values()]) {
      const over = (e: Effect) => !!e.held && !alive.has(e.held);
      if (!t.effects?.some(over)) continue;
      const off = takeOff({ res: t.res, effects: t.effects }, over, all);
      await bear(sessionId, m, t, off);
      out.push({ map: m.id, token: t.id, effects: off.off });
      // another area of the same cast's
      for (const e of off.off) if (e.hold !== undefined && e.area) await dropArea?.(sessionId, m, e.area);
      for (const e of off.off.filter(over)) {
        const hidden = !!(await event(sessionId, m, t, "")).private, k = `${hidden}:${e.name.toLowerCase()}`, line = lines.get(k);
        if (line) line.names.push(nameOf(t)); else lines.set(k, { names: [nameOf(t)], effect: e.name, private: hidden });
      }
    }
    for (const l of lines.values()) {
      const said: Said = { kind: "event", body: `${l.names.join(", ")}: ${l.effect} ended`, result: null, ...(l.private ? { private: true } : {}) };
      if (say) say.push(said); else await announce(sessionId, said.body, { private: said.private });
    }
    return out;
  }
  /**
   * What `t`'s effects do each turn to `res`, at the start of its turn or at its end: not one put on during it, nor one from a kept
   * area that works only inside while `t` is out of it. Adds to `turned` (resource id -> change) and `said`.
   */
  function tick(scene: Scene, t: Token, effects: Effect[], res: Token["res"], book: TableEffect[], rules: TargetRules, all: Resource[], start: boolean, turned: Record<string, number>, said: string[]) {
    const groupOf = (name: string) => book.find(x => x.name.toLowerCase() === name.toLowerCase())?.group;
    for (const e of effects) {
      const made = !e.fresh ? book.find(x => x.name.toLowerCase() === e.name.toLowerCase()) : undefined;
      if (!made?.res?.some(r => r.when === "turn") || !!made.start !== start) continue;
      if (e.within && !scene.drawings.find(d => d.id === e.within)?.inside?.includes(t.id)) continue;
      const r = eachTurn(res, textsIn(made, e.texts).res, all, undefined, e.vars, d => turnDamage(d, effects, rules, all, groupOf));
      res = r.res;
      for (const [id, n] of Object.entries(r.changed)) turned[id] = (turned[id] ?? 0) + n;
      for (const { id, n, type, dice } of r.lines) said.push(`${e.name}: ${n > 0 ? "+" : ""}${n} ${all.find(x => String(x.id) === id)?.name ?? ""}`.trim() + (type ? ` (${type})` : "") + (dice ? ` · ${dice}` : ""));
    }
    return res;
  }
  /** What `t`'s effects do by themselves (`when`), and what they put on it; `fresh`: in its own turn, so that one doesn't count. */
  function acts(t: Token, b: Bearer, when: EffectWhen, book: TableEffect[], all: Resource[], to: Acted, more: { damage?: number; fresh?: boolean; skip?: (e: Effect) => boolean } = {}): Bearer {
    const find = (n: string) => book.find(x => x.name.toLowerCase() === n.toLowerCase()), f = fire(b, when, find, all, more.skip);
    to.offs.push(...f.off); to.said.push(...f.said);
    to.asks.push(...f.asks.map(a => ({ bearer: t.id, saver: t.id, ask: a, ...(more.damage ? { damage: more.damage } : {}) })));
    let at: Bearer = f.was.length ? { res: f.res, effects: f.effects } : b;
    for (const p of f.put) {
      if (at.effects.filter(x => x.name.toLowerCase() !== p.name.toLowerCase()).length >= LIMITS.effects) continue;
      const e = triggered(p.name, p.from, find(p.name), crypto.randomUUID(), dice => roll(dice).total);
      if (e.turns !== null && more.fresh) e.fresh = true;
      const s = putWith(at, e, find, all, () => crypto.randomUUID(), undefined, LIMITS.effects);
      at = { res: s.res, effects: s.effects };
      to.offs.push(...s.off);
      to.said.push(s.put.length ? `+${effectText(e)}` : `immune to ${e.name}`, ...s.off.map(x => `${x.name} ended`));
    }
    return at;
  }
  /** How much a turn's changes hurt: what they took from resources rolls may target. */
  const hurtBy = (turned: Record<string, number>, all: Resource[]) => all.reduce((n, r) => n + (r.target ? Math.max(0, -(turned[String(r.id)] ?? 0)) : 0), 0);
  /** Asks for the saving throws of effects still there (or for what they put on), kept with the turn that ended to take them back. */
  async function askAll(sessionId: string, scene: Scene, asks: Asking[], step?: Step) {
    const list = asks.filter(a => a.ask.x.put || scene.tokens.get(a.bearer)?.effects?.some(e => e.id === a.ask.from.id));
    const ids = list.length && ask ? await ask(sessionId, scene, list) : [];
    if (ids.length && step) step.asked = [...(step.asked ?? []), ...ids];
  }
  /** `t`'s turn began: what its effects do at the start of each turn. `undo`: kept with the turn that just ended, to take it back. */
  async function begin(sessionId: string, scene: Scene, t: Token, undo: boolean, asks: Asking[]): Promise<Said | null> {
    const { system } = await scenes.table(sessionId), book = playEffects(system), madeOf = (e: Effect) => book.find(x => x.name.toLowerCase() === e.name.toLowerCase());
    // a reaction that raised its defense "until its next turn" ends now, and so do the uses of actions counted each round
    const orig = t.effects ?? [], guards = orig.filter(e => e.guard !== undefined || e.uses?.per === "round");
    if (guards.length) {
      const past = steps.get(scene.id) ?? [], last = past[past.length - 1];
      if (undo && last) last.next = { id: t.id, res: {}, effects: orig };
      await change(sessionId, scene, t, { effects: orig.filter(e => !guards.includes(e)) });
    }
    const was = t.effects ?? [];
    const gone = guards.filter(e => e.guard !== undefined).map(e => `${e.name} ended`);
    if (!was.some(e => madeOf(e)?.start || madeOf(e)?.turnRoll || (madeOf(e) ?? book.find(x => x.name.toLowerCase() === e.hold?.toLowerCase()))?.on?.some(x => x.when === "turn"))) return gone.length ? about(sessionId, scene, t, { kind: "event", body: `${nameOf(t)}: ${gone.join(", ")}`, result: null, ...(await playersOwn(sessionId, t) ? {} : { private: true }) }) : null;
    const all = await kinds(sessionId, t), turned: Record<string, number> = {}, said: string[] = [];
    let res = tick(scene, t, was, t.res, book, system.targets, all, true, turned, said);
    // its rolls each turn (its bearer's values in them): one at or over its number ends that effect
    const ends: Effect[] = [];
    for (const e of was) {
      const r = madeOf(e)?.turnRoll;
      if (!r || (e.within && !scene.drawings.find(d => d.id === e.within)?.inside?.includes(t.id))) continue;
      const look = (name: string, max: boolean) => { const k = all.find(x => x.name.toLowerCase() === name.toLowerCase()), v = k ? res[String(k.id)] : undefined; return v ? (max ? v.m : v.v ?? v.m) : null; };
      let thrown: Roll;
      try { thrown = roll(withValues(r.dice, look)); } catch { continue; }
      const { total } = thrown, shown = [...(thrown.math ? [thrown.expression] : []), diceText(thrown, undefined, 20)].join(" · ");
      const over = r.ends !== undefined && total >= r.ends;
      if (over) ends.push(e);
      said.push(`${e.name}: ${shown} = ${total}${over ? ", ended" : ""}`);
    }
    // each turn's changes go into the sheet; what ended effects give back doesn't
    const sheet = sheetChange(t.res, res, all), offs: Effect[] = [];
    let b: Bearer = { res, effects: was };
    // (and shields its damage emptied)
    const empty = was.filter(e => !ends.includes(e) && isSpent(e, res, all));
    if (ends.length || empty.length) { const o = takeOff(b, e => ends.includes(e) || empty.includes(e), all); b = o; offs.push(...o.off); said.push(...empty.map(e => `${e.name} ended`)); }
    // what its effects do by themselves as its turn starts: their counts move, they end, they put others on it
    // (hurt by what they did each turn first)
    const damage = hurtBy(turned, all), to: Acted = { said, offs, asks };
    if (damage) b = acts(t, b, "damage", book, all, to, { damage, fresh: true });
    b = acts(t, b, "turn", book, all, to, { fresh: true });
    said.unshift(...gone);
    if (!said.length) return null;
    const past = steps.get(scene.id) ?? [], last = past[past.length - 1], moved = b.effects !== was;
    const ids = new Set([...Object.keys(turned), ...offs.flatMap(e => Object.keys(e.gave ?? {})),
      ...Object.keys(b.res).filter(id => JSON.stringify(b.res[id]) !== JSON.stringify(t.res[id]))]);
    if (undo && last) last.next = { id: t.id, res: Object.fromEntries([...ids].filter(id => t.res[id]).map(id => [id, t.res[id]!])), lent: lentOf(t), ...(moved || guards.length ? { effects: orig } : {}) };
    await change(sessionId, scene, t, { ...(b.res !== t.res ? { res: b.res } : {}), ...(moved ? { effects: b.effects } : {}) }, sheet);
    const freed = await dropped(sessionId, scene, offs);
    if (undo && last && freed.length) last.released = [...(last.released ?? []), ...freed];
    return about(sessionId, scene, t, { kind: "event", body: `${nameOf(t)}: ${said.join(", ")}`, result: null, ...(await playersOwn(sessionId, t) ? {} : { private: true }) });
  }
  async function call(sessionId: string, scene: Scene, t: Token) {
    if (unseen(t) || !(await isShown(sessionId, scene))) return;
    hooks?.emit("turn", { sessionId, token: { id: t.id, name: nameOf(t), owner: t.owner } });
    const role = await access.roleOf(sessionId, identityOf(t.owner));
    if (role && !runsTable(role)) await announce(sessionId, `@${nameOf(t)}, it's your turn!`, { mentions: [{ name: nameOf(t), key: t.owner }] });
  }

  // ---------------------------------------------------------------- initiative
  /** Rolls (or sets) it and puts them in the order. */
  async function rollFor(sessionId: string, scene: Scene, t: Token, text: string): Promise<Said> {
    const expression = initiativeRoll(text.slice(0, LIMITS.initiativeRoll), mainDice((await scenes.table(sessionId)).system.rolls));
    const fixed = /^\d+$/.test(expression);
    const result = fixed ? null : roll(expression);
    if (result?.label) throw invalid("Write the modifier as a number, for example +8");
    const total = result?.total ?? Number(expression);
    if (!fixed) await change(sessionId, scene, t, { initRoll: expression });
    set(sessionId, scene, { ...scene.fight, order: placed(scene.fight.order, { id: t.id, init: limit(total) }) });
    return result ? about(sessionId, scene, t, { kind: "roll", body: `${result.expression} initiative ${nameOf(t)}`, result: { ...result, label: `Initiative: ${nameOf(t)}` } })
      : event(sessionId, scene, t, `${nameOf(t)}: initiative ${total}`);
  }
  const limit = (n: number) => clampNumber(Math.round(n), -LIMITS.initiative, LIMITS.initiative, 0);

  // ---------------------------------------------------------------- effects
  /** What the effect's parameters are told, as sent; the others stay at their defaults. */
  type Told = { vars?: unknown; texts?: unknown };
  async function affect(seat: Seat, scene: Scene, t: Token, rawName: unknown, rawTurns: unknown, hold?: string, told: Told = {}): Promise<Said> {
    if (!canAddEffects(seat.role)) throw forbidden("You can't do that at this table");
    const name = nameLine(rawName, LIMITS.effectName);
    if (!name) throw invalid("Give the effect a name");
    // turns: a number, or dice rolled now ("1d4"); "fight" or "scene": until then; none: until it's taken off
    const until = typeof rawTurns === "string" && isUntil(rawTurns.trim().toLowerCase()) ? rawTurns.trim().toLowerCase() as Effect["until"] : undefined;
    const turns = until ? null : turnsOf(rawTurns, dice => roll(dice).total);
    // the same one again: it starts over
    const others = (t.effects ?? []).filter(e => e.name.toLowerCase() !== name.toLowerCase());
    if (others.length >= LIMITS.effects) throw invalid("That's a lot of effects on one token");
    const e: Effect = { id: crypto.randomUUID(), name, turns, by: personKey(seat.who), ...(until ? { until } : {}), ...(hold ? { hold } : {}) };
    if (turns !== null && scene.fight.turn === t.id) e.fresh = true;
    const book = playEffects((await scenes.table(seat.sessionId)).system), find = (n: string) => book.find(x => x.name.toLowerCase() === n.toLowerCase());
    const picked = [find(name)], given = withParams(cleanVars(told.vars, (picked[0]?.params ?? []).filter(p => p.text === undefined).map(p => p.name)), picked);
    if (given) e.vars = given;
    const words = withTexts(cleanTexts(told.texts, picked), picked);
    if (words) e.texts = words;
    const once: SheetChange = {};
    const b = putWith({ res: t.res, effects: t.effects ?? [] }, e, find, await kinds(seat.sessionId, t), () => crypto.randomUUID(), once, LIMITS.effects);
    if (b.by) return event(seat.sessionId, scene, t, `${nameOf(t)}: immune to ${name} (${b.by.name})`);
    await bear(seat.sessionId, scene, t, b, once);
    await dropped(seat.sessionId, scene, b.off);
    const [main, ...more] = b.put, made = find(main!.name), res = effectResText(made?.res, main!.vars);
    return event(seat.sessionId, scene, t, `${nameOf(t)}: ${effectText(main!)}${res ? ` (${res})` : ""}${more.length ? ` + ${more.map(x => x.name).join(", ")}` : ""}${b.off.length ? `, ${b.off.map(x => `${x.name} ended`).join(", ")}` : ""}`);
  }

  // ---------------------------------------------------------------- "/r initiative:…" and "/r effect:…"
  function one(text: string, among: Handle[], nobody: (name: string) => string): { id: string; rest: string } {
    const { who, rest } = readName(text, among);
    if (!who.length) throw invalid(nobody(/^@?[^:+]*/.exec(text)![0].trim().replace(/^@/, "")));
    if (who.length > 1) throw invalid(`There are ${who.length} called ${who[0]!.name}: use ${who.map(h => "@" + h.handle).join(", ")}`);
    return { id: who[0]!.id, rest };
  }

  const service = {
    /** For someone who just arrived. */
    async get(sessionId: string, who: Identity, mapId?: string): Promise<Fight> {
      const role = await access.belongs(sessionId, who), scene = await scenes.at({ sessionId, role, mapId });
      return seesHidden(role) ? scene.fight : sight.fightOf(sessionId, scene, personKey(who));
    },

    async command(seat: Seat, { kind, rest }: Command): Promise<Said> {
      const scene = await scenes.at(seat);
      const seen = [...scene.tokens.values()].filter(t => sight.sees(seat, scene, t)), handles = handlesOf(seen);
      if (kind === "effect") {
        const { id, rest: after } = one(rest, handles, n => (n ? `Nobody here is called ${n}` : "Write it like /r effect:@goblin:blind:1"));
        const m = /^\s*:\s*([^:]+?)\s*(?::\s*(\d{0,2}d?\d+(?:[+-]\d+)?)\s*)?$/i.exec(after);
        if (!m) throw invalid("Write it like /r effect:@goblin:blind:1");
        return affect(seat, scene, scene.tokens.get(id)!, m[1], m[2] ?? null);
      }
      const mine = seen.filter(t => t.owner === personKey(seat.who));
      // just "/r initiative+8": your only token
      if ((!rest || /^[+\-:]/.test(rest)) && mine.length === 1) return rollFor(seat.sessionId, scene, mine[0]!, rest);
      const { id, rest: after } = one(rest, handles.filter(h => actsFor(seat, scene.tokens.get(h.id)!)),
        n => (n ? `You don't have a ${n} to roll for` : "Write it like /r initiative:@name+8"));
      if (after.trim() && !/^\s*[+\-:]/.test(after)) throw invalid("Write it like /r initiative:@name+8");
      return rollFor(seat.sessionId, scene, scene.tokens.get(id)!, after);
    },

    async roll(from: Seat | null, id: unknown, text: unknown): Promise<Said> {
      const { seat, scene, token } = await tokenAt(from, id);
      if (!actsFor(seat, token)) throw forbidden("You can only roll for your own tokens");
      const t = textOf(text).trim();
      return rollFor(seat.sessionId, scene, token, /^\d+$/.test(t) ? `+${t}` : t);       // just "8": the modifier
    },

    /**
     * What `t` is about to do costs part of its turn (System -> Turn economy). Throws when a player may not (Block); otherwise returns
     * what to call once it's done: it counts it, and with Warn says in the chat when it went over. Only during a fight, for tokens in
     * it, and only players' tokens moved or rolled by players: the master's monsters and NPCs, and whatever
     * the master does, aren't counted. A move lasts until the token acts (or the turn ends, with split moves).
     */
    async take(seat: Seat, scene: Scene, t: Token, use: TurnUse, to?: Point): Promise<() => Promise<void>> {
      const nothing = async () => {};
      const { system } = await scenes.table(seat.sessionId), runs = runsTable(seat.role);
      const turns = system.turns, plan = economyOf(turnPlan(turns, system.actions), t.effects, playEffects(system));      // its effects may change it: Hasted +1 action…
      const counts = () => turns.mode !== "off" && scene.fight.turn !== null && scene.fight.order.some(f => f.id === t.id);
      if (!counts() || runs || !(await playersOwn(seat.sessionId, t))) return nothing;
      const was = () => scene.fight.spent?.[t.id];
      const step = to && turns.speed ? await stepOf(seat.sessionId, scene, t, to, turns.speed) : undefined;
      const still = (over: TurnOver | null, before: Spent | undefined) => use === "move" && over === "turn" && before?.run;      // its own move, going on
      const { over } = spend(plan, was(), use, scene.fight.turn === t.id, step);
      if (over && turns.mode === "block" && !still(over, was())) throw invalid(refused(over, plan.custom));
      return async () => {
        if (!counts()) return;                                            // the fight ended meanwhile
        const before = was(), { spent, over } = spend(plan, before, use, scene.fight.turn === t.id, step);
        const kept = over && use === "move" ? { ...spent, run: true } : spent;      // over: said once per move, not at each step
        if (JSON.stringify(kept) !== JSON.stringify(before ?? null)) set(seat.sessionId, scene, { ...scene.fight, spent: { ...scene.fight.spent, [t.id]: kept } });
        if (over && turns.mode === "warn" && !still(over, before)) {
          const said = await event(seat.sessionId, scene, t, `${nameOf(t)} ${wentOver(over, plan.custom)}`);
          await announce(seat.sessionId, said.body, { private: said.private });
        }
      };
    },

    /** A save that costs `id`'s reaction (its owner ticked it in the save's pop-up). */
    async react(from: Seat | null, id: unknown) {
      const { seat, scene, token } = await tokenAt(from, id);
      if (!actsFor(seat, token)) throw forbidden("You can only do that for your own tokens");
      await (await service.take(seat, scene, token, "reaction"))();
    },

    /** A number typed in; it moves where that number belongs. */
    async setInit(from: Seat | null, id: unknown, init: unknown) {
      const { seat, scene, token } = await tokenAt(from, id);
      if (!actsFor(seat, token)) throw forbidden("You can only do that for your own tokens");
      const n = typeof init === "number" && Number.isFinite(init) ? limit(init) : null;
      set(seat.sessionId, scene, { ...scene.fight, order: placed(scene.fight.order, { id: token.id, init: n }) });
    },

    async move(from: Seat | null, id: unknown, before: unknown) {
      const seat = runner(from), { sessionId } = seat, scene = await scenes.at(seat);
      set(sessionId, scene, { ...scene.fight, order: moved(scene.fight.order, textOf(id), textOf(before) || null) });
    },

    async remove(from: Seat | null, id: unknown) {
      const seat = runner(from), { sessionId } = seat, scene = await scenes.at(seat);
      const now = set(sessionId, scene, without(scene.fight, textOf(id)));
      if (now) await call(sessionId, scene, now);
    },

    /** A token that's leaving that map. */
    async forget(sessionId: string, scene: Scene, id: string) {
      const t = scene.tokens.get(id);
      if (t) await strip(sessionId, scene, t, e => e.until === "scene");
      if (!scene.fight.order.some(x => x.id === id)) return;
      const now = set(sessionId, scene, without(scene.fight, id));
      if (now) await call(sessionId, scene, now);
    },

    /** Begins, or ends the turn of `turn`: who runs the table, or a player ending their own token's turn. */
    async next(from: Seat | null, turn: unknown) {
      if (!from) throw forbidden("You're not at this table");
      const seat = from, { sessionId } = seat, scene = await scenes.at(seat), { fight } = scene;
      const now = fight.turn ? scene.tokens.get(fight.turn) : null;
      if (!canRunFight(seat.role) && !(now && (textOf(turn) || null) === fight.turn && actsFor(seat, now)))
        throw forbidden("You can only end your own turn");
      if (!fight.order.length) throw invalid("Nobody is in the turn order yet");
      if ((textOf(turn) || null) !== fight.turn) return;                    // someone else was faster
      const ended: Said[] = [], asks: Asking[] = [];
      if (now) {
        const was = now.effects ?? [], after = afterTurn(was);
        // what its effects do each turn (not one put on during it), then what ended gives back what it gave
        const { system } = await scenes.table(sessionId), book = playEffects(system), all = await kinds(sessionId, now);
        let res = now.res;
        const turned: Record<string, number> = {};
        const said: string[] = [];
        // what keeps an effect or an area going is paid at the end of each turn (not the one it was put on in); can't pay: it ends,
        // unless who runs the table cast it (no limit: it pays what it has)
        const broke: Effect[] = [];
        for (const e of was) {
          if (!e.upkeep || e.fresh) continue;
          const pay = Object.entries(e.upkeep).filter(([id]) => res[id]);
          const short = pay.some(([id, n]) => (res[id]!.v ?? res[id]!.m ?? 0) < n);
          if (short && !(e.by && runsTable(await access.roleOf(sessionId, identityOf(e.by))))) { broke.push(e); continue; }
          res = { ...res };
          for (const { res: k, n } of costsWithin(pay.map(([id, n]) => ({ res: Number(id), n })), res)) {
            if (!n) continue;
            const id = String(k);
            res[id] = { ...res[id]!, v: (res[id]!.v ?? res[id]!.m ?? 0) - n };
            turned[id] = (turned[id] ?? 0) - n;
            said.push(`${e.name}: -${n} ${all.find(r => String(r.id) === id)?.name ?? ""}`.trim());
          }
        }
        if (broke.length) { after.left = after.left.filter(e => !broke.some(x => x.id === e.id)); after.ended.push(...broke.filter(e => !after.ended.includes(e))); }
        const each: Record<string, number> = {};
        res = tick(scene, now, was, res, book, system.targets, all, false, each, said);
        for (const [id, n] of Object.entries(each)) turned[id] = (turned[id] ?? 0) + n;
        // upkeep and each turn's changes go into the sheet; what ended effects give back doesn't
        const sheet = sheetChange(now.res, res, all), off = takeOff({ res, effects: was }, e => after.ended.includes(e) || isSpent(e, res, all), all);
        // shields the damage emptied end too, and what they brought with them
        if (off.off.length > after.ended.length) { after.ended = off.off; after.left = after.left.filter(e => !off.off.some(x => x.id === e.id)); }
        // then what those left do by themselves: hurt by it, and as the turn ends (not one put on during it)
        const to: Acted = { said, offs: [], asks }, damage = hurtBy(each, all), left: Bearer = { res: off.res, effects: after.left };
        let b = damage ? acts(now, left, "damage", book, all, to, { damage }) : left;
        b = acts(now, b, "end", book, all, to, { skip: e => !was.some(x => x.id === e.id && !x.fresh) });
        const acted = b !== left, changedRes = b.res !== now.res;
        const ids = new Set([...Object.keys(turned), ...after.ended.flatMap(e => Object.keys(e.gave ?? {})),
          ...(acted ? Object.keys(b.res).filter(id => JSON.stringify(b.res[id]) !== JSON.stringify(now.res[id])) : [])]);
        const before = Object.fromEntries([...ids].filter(id => now.res[id]).map(id => [id, now.res[id]!]));
        const past = steps.get(scene.id) ?? [];
        steps.set(scene.id, [...past, { id: now.id, was, ended: [...after.ended, ...to.offs], ...(ids.size ? { res: before, lent: lentOf(now) } : {}),
          ...(acted ? { put: b.effects.filter(e => !was.some(x => x.id === e.id)).map(e => e.id) } : {}) }].slice(-MAX_STEPS));
        if (was.some(e => e.turns !== null || e.fresh) || changedRes || broke.length || acted) await change(sessionId, scene, now, { effects: b.effects, ...(changedRes ? { res: b.res } : {}) }, sheet);
        const others: Said[] = [], released = await dropped(sessionId, scene, [...after.ended, ...to.offs], others);
        if (released.length) steps.get(scene.id)!.slice(-1)[0]!.released = released;
        if (said.length) ended.push(await about(sessionId, scene, now, { kind: "event", body: `${nameOf(now)}: ${said.join(", ")}`, result: null, ...(await playersOwn(sessionId, now) ? {} : { private: true }) }));
        for (const e of after.ended) if (!e.from) ended.push(await event(sessionId, scene, now, `${nameOf(now)}: ${e.name} ended`));
        ended.push(...others);
      }
      if (scene.fight.turn !== fight.turn) return;
      const step = now ? steps.get(scene.id)?.slice(-1)[0] : undefined;
      const called = set(sessionId, scene, forward(scene.fight));
      const began = called ? await begin(sessionId, scene, called, !!now, asks) : null;
      if (began) ended.push(began);
      for (const e of ended) await announce(sessionId, e.body, { private: e.private });
      if (called) await call(sessionId, scene, called);
      await askAll(sessionId, scene, asks, step);
    },

    async back(from: Seat | null, turn: unknown) {
      const seat = runner(from), { sessionId } = seat, scene = await scenes.at(seat), { fight } = scene;
      if (!fight.turn || (textOf(turn) || null) !== fight.turn) return;
      const before = backward(fight);
      set(sessionId, scene, before);
      const past = steps.get(scene.id), step = past?.[past.length - 1];
      if (!step || step.id !== before.turn) return;
      steps.set(scene.id, past!.slice(0, -1));
      if (step.asked?.length) await unask?.(sessionId, step.asked);              // first: what they did came last
      const t = scene.tokens.get(step.id);
      // the resources its effects changed, as they were (unless they're gone since)
      const res = t && step.res ? resBefore(t, step.res, step.lent ?? t) : null;
      if (t && (step.was.some(e => e.turns !== null) || step.ended.length || step.put || res)) await change(sessionId, scene, t, { effects: beforeTurn((t.effects ?? []).filter(e => !step.put?.includes(e.id)), step.was, step.ended), ...res });
      // what the next token's effects did as its turn began
      const n = step.next && scene.tokens.get(step.next.id);
      if (n) await change(sessionId, scene, n, { ...resBefore(n, step.next!.res, step.next!.lent ?? n), ...(step.next!.effects ? { effects: step.next!.effects } : {}) });
      // what ended with what kept it going, back on those who had it (what it gave them too)
      if (!step.released) return;
      const { maps, system } = await scenes.table(sessionId), book = playEffects(system), all = await kinds(sessionId);
      for (const r of step.released) {
        const m = maps.find(x => x.id === r.map), k = m?.tokens.get(r.token);
        if (!m || !k) continue;
        let b: Bearer = { res: k.res, effects: k.effects ?? [] };
        for (const e of r.effects) if (!b.effects.some(x => x.id === e.id)) b = recount(b, e, book.find(x => x.name.toLowerCase() === e.name.toLowerCase()), all);
        await bear(sessionId, m, k, b);
      }
      await release(sessionId);                       // unless what kept them going didn't come back
    },

    /** Ends what nobody keeps going any more. */
    async release(sessionId: string) { await release(sessionId); },

    /** A token that's gone from the table: what it kept going ends. */
    async left(sessionId: string, scene: Scene, t: Token) { await dropped(sessionId, scene, t.effects ?? []); },

    /** What a monster comes with (its bestiary's effects), on a token about to enter a scene: nothing is said in the chat, and unless it's `shown` only who runs the table sees it. */
    async wear(sessionId: string, t: Token, by: Identity, worn: MonsterEffect[]) {
      const { system } = await scenes.table(sessionId), book = playEffects(system), all = await kinds(sessionId, t);
      const find = (n: string) => book.find(x => x.name.toLowerCase() === n.toLowerCase());
      let b: Bearer = { res: t.res, effects: t.effects ?? [] };
      for (const { name, params = {}, shown } of worn) {
        const picked = [find(name)], said = Object.entries(params);
        const vars = withParams(cleanVars(Object.fromEntries(said.filter(([, v]) => typeof v === "number")), (picked[0]?.params ?? []).filter(p => p.text === undefined).map(p => p.name)), picked);
        const texts = withTexts(cleanTexts(Object.fromEntries(said.filter(([, v]) => typeof v === "string")), picked), picked);
        const e: Effect = { id: crypto.randomUUID(), name, turns: null, by: personKey(by), ...(shown ? {} : { secret: true }), ...(vars ? { vars } : {}), ...(texts ? { texts } : {}) };
        const put = putWith(b, e, find, all, () => crypto.randomUUID(), undefined, LIMITS.effects);
        if (!put.by) b = { res: put.res, effects: put.effects };
      }
      const patch: TokenPatch = { effects: b.effects, ...(b.res !== t.res ? { res: b.res } : {}) };
      Object.assign(t, patch, sizedBy(t, patch, system.actions, book, await kinds(sessionId)));
    },

    /** A token that fell (fainted or died): what it kept going ends, when the table's rules say so (System -> Effects "Held by the caster"). */
    async fell(sessionId: string, mapId: string, t: Token) {
      if (!t.effects?.some(e => e.hold)) return;
      const { maps, system } = await scenes.table(sessionId), scene = maps.find(m => m.id === mapId);
      if (scene) await strip(sessionId, scene, t, e => !!holdNamed(system.holds, e.hold)?.down);
    },

    /** Before a token keeps one more going: at the most the table lets it, the oldest ends. */
    async makeRoom(sessionId: string, scene: Scene, t: Token, name: string) {
      const hold = holdNamed((await scenes.table(sessionId)).system.holds, name);
      if (!hold?.max || hold.over === "refuse") return;      // one that refuses: only whoever runs the table goes past it, and nothing ends
      const had = (t.effects ?? []).filter(e => e.hold?.toLowerCase() === hold.name.toLowerCase()), extra = had.slice(0, Math.max(0, had.length - hold.max + 1));
      if (extra.length) await strip(sessionId, scene, t, e => extra.some(x => x.id === e.id));
    },

    /** Effects that count turns end with it. */
    async end(from: Seat | null) {
      const seat = runner(from);
      await service.finish(seat.sessionId, await scenes.at(seat));
    },

    async finish(sessionId: string, scene: Scene) {
      if (!scene.fight.order.length) return;
      steps.delete(scene.id);
      for (const t of scene.tokens.values()) await strip(sessionId, scene, t, endsWithFight);
      set(sessionId, scene, noFight());
    },

    /** Kept areas that are gone: the effects that went with them end. */
    async areaGone(sessionId: string, _scene: Scene, ids: string[]) {
      // on every map: whoever keeps it going may be on another
      for (const m of (await scenes.table(sessionId)).maps) for (const t of m.tokens.values()) await strip(sessionId, m, t, e => (!!e.area && ids.includes(e.area)) || (!!e.within && ids.includes(e.within)));
    },

    /** `hold`: a hold of the table's (concentration) the token keeps something going with; past its most, the oldest ends, or it's refused. */
    async addEffect(from: Seat | null, id: unknown, name: unknown, turns: unknown, hold?: unknown, told?: Told): Promise<Said> {
      const { seat, scene, token } = await tokenAt(from, id);
      const by = typeof hold === "string" && hold ? holdNamed((await scenes.table(seat.sessionId)).system.holds, hold) : undefined;
      if (by && canAddEffects(seat.role)) {
        const had = (token.effects ?? []).filter(e => e.hold?.toLowerCase() === by.name.toLowerCase());
        if (by.max && by.over === "refuse" && had.length >= by.max && !runsTable(seat.role)) throw invalid(`${nameOf(token)} already has ${by.name}: ${had.map(e => e.name).join(", ")}. End it first`);
        await service.makeRoom(seat.sessionId, scene, token, by.name);
      }
      return affect(seat, scene, token, name, turns, by?.name, told);
    },

    async removeEffect(from: Seat | null, id: unknown, effect: unknown) {
      const { seat, scene, token } = await tokenAt(from, id);
      const e = (token.effects ?? []).find(x => x.id === effect);
      if (!e) return;
      if (!canRemoveEffect(seat.role, personKey(seat.who), token, e)) throw forbidden("You can't take that effect off");
      await strip(seat.sessionId, scene, token, x => x === e);
    },

    /** +1 or -1 to an effect's count (its "count": at 0 it ends, unless it keeps), or to the uses left of an action. */
    async countEffect(from: Seat | null, id: unknown, effect: unknown, by: unknown) {
      const { seat, scene, token } = await tokenAt(from, id);
      const e = (token.effects ?? []).find(x => x.id === effect), step = by === -1 ? -1 : 1;
      if (!e) return;
      if (!canRemoveEffect(seat.role, personKey(seat.who), token, e)) throw forbidden("You can't change that effect");
      if (e.uses) {
        const left = Math.max(0, Math.min(e.uses.n, e.uses.left + step));
        if (left !== e.uses.left) await change(seat.sessionId, scene, token, { effects: (token.effects ?? []).map(x => (x === e ? { ...e, uses: { ...e.uses!, left } } : x)) });
        return;
      }
      const book = playEffects((await scenes.table(seat.sessionId)).system), made: EffectCounted | undefined = book.find(x => x.name.toLowerCase() === e.name.toLowerCase());
      if (!made?.count) return;
      const s = stepCount({ res: token.res, effects: token.effects ?? [] }, e, step * (made.step ?? 1), made, await kinds(seat.sessionId, token));
      await bear(seat.sessionId, scene, token, s);
      await dropped(seat.sessionId, scene, s.off);
    },

    /**
     * Token `id` uses an action that may be used `n` times each round, scene or day: one use goes, counted by an effect on it
     * ("◷ Fúria 2/3") that ends as the round, scene or fight does (each day: when it's taken off). Refused when none are left, except to whoever runs the table.
     */
    async use(from: Seat | null, id: unknown, rawName: unknown, rawN: unknown, rawPer: unknown) {
      const { seat, scene, token } = await tokenAt(from, id);
      if (!actsFor(seat, token)) throw forbidden("You can only do that for your own tokens");
      const label = nameLine(rawName, LIMITS.effectName), n = Math.round(clampNumber(rawN, 1, USES_MAX, 1));
      const per: UsesPer = (USES_PER as readonly unknown[]).includes(rawPer) ? (rawPer as UsesPer) : "day";
      if (!label) throw invalid("Give the action a name");
      const name = usesName(label), had = (token.effects ?? []).find(e => e.uses && e.name.toLowerCase() === name.toLowerCase());
      if (had && had.uses!.left <= 0 && !runsTable(seat.role)) throw invalid(`No uses left: ${had.name}`);
      if (had) {
        const left = Math.max(0, Math.min(had.uses!.left, n) - 1);                         // the action's uses may have changed since
        await change(seat.sessionId, scene, token, { effects: (token.effects ?? []).map(x => (x === had ? { ...had, uses: { n, left, per: had.uses!.per } } : x)) });
        return;
      }
      if ((token.effects ?? []).length >= LIMITS.effects) throw invalid("That's a lot of effects on one token");
      const until: Effect["until"] = per === "scene" ? "scene" : per === "round" ? "fight" : undefined;
      const e: Effect = { id: crypto.randomUUID(), name, turns: null, by: personKey(seat.who), uses: { n, left: n - 1, per }, ...(until ? { until } : {}) };
      await change(seat.sessionId, scene, token, { effects: [...(token.effects ?? []), e] });
    },
  };
  return service;
}
export type FightService = ReturnType<typeof createFightService>;
