// targets.service.ts — a roll that changes tokens (damage or healing), rolled here like any other. The targets must be tokens the
// roller sees, the resources ones the master made targetable. A player's roll on tokens they can't edit waits for the master when
// the table says so (System -> Rolls). Those who run the table apply a waiting one, or undo one, from its chat message.
import crypto from "crypto";
import {
  FACTORS, LIMITS, pierceLeft, REACT_DOES, reacted, guardOf, type HitReact, cleanCost, pinnedPicks, threats, hitParts, diceOf, marksOf, spread, kindOf, armorCut, MAX_TARGETS, afterHit, outcomeOf, ruled, ruledStack, rulesFor, canAddEffects, canEditToken, clampNumber, personKey, turnsOf, runsTable, seesHidden, unseen,
  cleanVars, formulasOf, refsOf, type TableEffect, type ChatMessage, type Effect, type Roll, type RolledDice, type RollPart, type Rolls, type TargetRules, type Hit, type Resource, type RollEffect, type Targeted, type Token, type TokenPatch, type TurnUse,
  aimsOf, awaits, working, type AreaAim, isUntil, putWith, takeOff, takeSpent, missOf, MAX_DAMAGE_PARTS, MAX_COSTS, costsWithin, isArea, sheetChange, type SheetChange,
  bestOf, worstOf, defenseOf, saveMade, saveMargin, degreeOf, effectsLeft, effectsOn, MAX_DEGREES, SAVE_OUTCOMES, SAVE_EFFECTS, cleanMath, attackOutcome, goalIn, skillOf, type Ties, type Outcome, type System, type RollSave,
  playEffects, takeCalled, cleanWords, withParams, withTexts, cleanTexts, EFFECT_LIFE, rulesWithWords, fire, unfire, triggered, TABLE_EFFECTS, holdNamed, type Hold,
  act, escapes, triggerDc, type TriggerAsk, attackFor, bonusOf, luckAt, lucky, netLuck, readRoll, type AttackRoll, type Lucks,
  sizedBy, cleanSpends, spentText, DEFAULT_SPENDING, type CellSpent, type SpendMode,
} from "@criticaltable/shared";
import { nameLine, textOf } from "../../core/clean";
import { forbidden, invalid, notFound } from "../../core/errors";
import type { Pace } from "../../core/pace";
import type { Seat } from "../../core/socket";
import type { Scene, SceneStore } from "../scene/scene.store";
import type { SightService } from "../scene/sight.service";
import type { TokenViews } from "../tokens/tokens.view";
import type { CharacterService } from "../characters/characters.service";
import type { ChatRepository } from "./chat.repository";
import type { Board } from "./chat.service";
import type { DrawingService } from "../drawings/drawings.service";
import type { FightService } from "../fight/fight.service";
import { replay, roll } from "./dice";

export type TargetNeeds = {
  scenes: SceneStore;
  sight: Pick<SightService, "sees" | "lit" | "partySees">;
  views: Pick<TokenViews, "tell" | "resourcesOf">;
  board: Board;
  repo: ChatRepository;
  resources(sessionId: string): Promise<Resource[]>;
  /** the role of a token's owner, to tell players' tokens from the rest */
  roleOf(sessionId: string, owner: string): Promise<string | null>;
  /** kept areas: the tokens a roll waits for in them */
  drawings?: Pick<DrawingService, "aim" | "hold">;
  /** the roll costs the roller's token what the roller picked (an action, by default; a reaction out of its turn): throws when it may not; call what it returns once rolled */
  turn?(seat: Seat, scene: Scene, t: Token, use: TurnUse): Promise<() => Promise<void>>;
  /** what casters keep going: the oldest ends when one more is too many, and what nobody keeps any more ends */
  fight?: Pick<FightService, "makeRoom" | "release">;
  /** the characters' sheets: what actions take from them (ammo, charges); `log`: it was taken with nothing rolled */
  cells?: Pick<CharacterService, "missingCells" | "spendCells" | "carryCells"> & { log(seat: Seat, nameOf: () => Promise<string>, token: string, spent: CellSpent[]): void };
};

/** A saving throw an effect asks for by itself: `bearer` has the effect, `saver` rolls (token ids); `damage`: what the bearer just took. */
export type Asking = { bearer: string; saver: string; ask: TriggerAsk; damage?: number };

const MAX_EFFECTS = 5;
/** A cast's id, as its caster's browser makes one up. */
const CAST_ID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const nameOfToken = (t: Token) => t.name.trim() || "Token";
/** The most these dice could give: each kept die at its highest, each one taken away at its lowest. */
const maxOf = (r: Roll) => r.parts.reduce((n, p) => {
  if (p.kind === "number") return n + p.sign * p.value;
  const kept = p.keep ? Number(p.keep.replace(/\D/g, "")) || p.count : p.count, top = p.fate ? 1 : p.sides, low = p.fate ? -1 : 1;
  return n + (p.sign > 0 ? kept * top : -kept * low);
}, 0);
const valueOf = (r: { v: number | null; m: number | null } | undefined) => r?.v ?? r?.m ?? 0;
/** The defenses an attack is compared to (System -> Rolls "Attacks against"): the one asked for, and the table's first. */
function defensesOf(rules: TargetRules, all: Resource[], asked: unknown, expression = "") {
  // rolled under its own number: no defense to beat
  if (goalIn(expression)?.op === "<=") return { defense: undefined, first: undefined };
  const find = (n: string) => (n ? all.find(r => r.name.toLowerCase() === n.toLowerCase()) : undefined);
  return { defense: find(defenseOf(rules.defense, asked)), first: find(rules.defense[0] ?? "") };
}
/**
 * A target's value of the defense; one without it is compared to the table's first defense instead (`against` names it).
 * `guard`: what a reaction adds to it (Armadura arcana). `its`: the resources tokens of its kind have.
 */
function defenseValue(t: Token, its: Resource[], defense: Resource, first: Resource | undefined, guard = 0): { value: number | null; against?: string } {
  const of = (r: Resource) => { const x = its.some(k => k.id === r.id) ? t.res[r.id] : undefined, v = x?.v ?? x?.m ?? null; return v === null ? null : v + guard; };
  const value = of(defense);
  if (value !== null || !first || first.id === defense.id) return { value };
  const instead = of(first);
  return instead === null ? { value } : { value: instead, against: first.name };
}
/** Of the resources a roll changes (ids), those a target has; one with none of them is still hit (the roll's effects go on it), by the first. */
const hitOn = (res: number[], its: Resource[]) => { const own = res.filter(id => its.some(r => r.id === id)); return own.length ? own : res.slice(0, 1); };
/** What of the roller's own makes the attack better, and worse (its effects, and what it picked). */
function luckAsked(raw: any): Lucks {
  const n = (v: unknown) => Math.round(clampNumber(Number(v) || 0, 0, 20, 0));
  return { better: n(raw?.better), worse: n(raw?.worse) };
}
/** A test as it's rolled. Where the higher total wins, "+7" is the main dice plus 7 and a plain number is the result itself ("25", or
 *  "10+7"); a pool's or an under-a-number's needs its dice. */
const readTest = (rolls: Rolls, text: string) => (rolls.way === "total" ? readRoll(rolls, text) : text);
const rollTest = (rolls: Rolls, text: string, from?: Parameters<typeof roll>[2]) => roll(readTest(rolls, text), rolls.way === "total", from);
/** An attack at each of these levels better or worse, from the same dice: only how many are rolled, and kept, differs. `seen`: go on
 *  from these. */
function atLevels(text: string, nets: number[], rolls: Rolls, seen?: RollPart[]): Map<number, Roll> {
  const from = replay(seen);
  return new Map([...new Set(nets)].map(n => [n, rollTest(rolls, (n ? lucky(rolls, text, n) : null) ?? text, from)]));
}
/** What an attack's main dice show, and whether that threatens a critical. */
function threatOf(r: { parts?: RollPart[] }, crit: { threat: number } | null | undefined, rolls: Rolls, counts: boolean) {
  const shown = r.parts ? naturalOf({ parts: r.parts } as Roll, rolls) : null, natural = crit && counts ? shown : null;
  return { shown, natural, threatened: natural !== null && !!crit && (rolls.way === "under" ? natural <= crit.threat : natural >= crit.threat) };
}
/** How many dice were rolled in all. */
const diceIn = (parts: RollPart[]) => parts.reduce((n, p) => n + (p.kind === "dice" ? p.rolls.length : 0), 0);
/** An attack's roll as it's kept: its level, and what its dice showed when that threatened a critical. */
const keptRoll = (net: number, r: Roll, threat: ReturnType<typeof threatOf>): AttackRoll =>
  ({ net, expression: r.expression, total: r.total, ...diceOf(r), ...(threat.threatened ? { natural: threat.natural! } : {}) });
/** An attack against a target's defense (`value`; null: it has none): a miss, a hit, or a critical and how much it multiplies. */
function judge(attack: { expression: string; total: number }, shown: number | null, threatened: boolean, times: number, value: number | null, defense: boolean, system: System): Pick<Hit, "outcome" | "times"> {
  const o = natural20(attackOutcome(attack, defense ? value : null, system.targets.beats, system.targets.margin), shown, system);
  return o === "crit" || (o === "hit" && threatened) ? { outcome: "crit", times } : defense || o === "miss" || goalIn(attack.expression) ? { outcome: o } : {};
}
/** The saving throw a roll asks of its targets: a name and a DC (a whole number); null: none. */
function saveAsked(raw: any): Omit<RollSave, "ask"> | null {
  const name = nameLine(raw?.name, 40), dc = Number(raw?.dc);
  if (!name || raw?.dc === "" || raw?.dc == null || !Number.isFinite(dc)) return null;
  const onSuccess = (SAVE_OUTCOMES as readonly string[]).includes(raw?.onSuccess) ? (raw.onSuccess as RollSave["onSuccess"]) : undefined;
  const outcome = nameLine(raw?.outcome, 40), left = typeof raw?.left === "string" ? cleanMath(raw.left.slice(0, 120)) : null;
  const effects = (SAVE_EFFECTS as readonly string[]).includes(raw?.effects) ? (raw.effects as RollSave["effects"]) : undefined;
  return { name, dc: Math.round(clampNumber(dc, -999, 999, 0)), ...(onSuccess ? { onSuccess } : {}), ...(outcome ? { outcome } : {}), ...(left ? { left } : {}), ...(effects ? { effects } : {}) };
}
/** The sheet rolls an opposed roll's targets may roll against it (Luta, Atletismo): up to 6 names; none: it isn't opposed. */
function vsAsked(raw: unknown): string[] {
  const out: string[] = [];
  for (const x of Array.isArray(raw) ? raw : []) {
    const name = nameLine(x, 40);
    if (name && !out.some(y => y.toLowerCase() === name.toLowerCase())) out.push(name);
  }
  return out.slice(0, 6);
}
/**
 * An opposed roll: the roller's test against a target's (higher wins). A tie goes as the table says (System -> Rolls): to the higher
 * bonus, the roller or the target; or both roll again (also when the bonuses are even), up to 20 times, then the target keeps it.
 * A test that was a plain number stays as it is, and its bonus is only what was added to it ("10+7": 7; "25": none).
 * Rolled under a number, who makes it by more wins; a roller that fails its own test, or has no success in a pool, never does.
 */
export function contest(mine: { expression: string; total: number }, theirs: { expression: string; total: number }, ties: Ties, again = (e: string) => roll(e, true).total) {
  const plain = (e: string) => !/d/i.test(e), bonus = (e: string) => (plain(e) ? bonusOf(e.replace(/^\s*[+-]?\s*\d+/, "")) : skillOf(e));
  let a = mine.total, b = theirs.total, n = 0;
  const end = (won: boolean) => ({ won, theirs: b, ...(n ? { mine: a, ties: n } : {}) });
  const by = (e: string, n: number) => { const g = goalIn(e); return g?.op === "<=" ? g.value - n : n; };
  const failed = (e: string, n: number) => { const g = goalIn(e); return !!g && (g.op === "<=" ? n > g.value : n < 1); };
  for (;;) {
    if (failed(mine.expression, a)) return end(false);
    if (failed(theirs.expression, b)) return end(true);
    const p = by(mine.expression, a), q = by(theirs.expression, b);
    if (p !== q) return end(p > q);
    if (ties === "roller") return end(true);
    if (ties === "target") return end(false);
    if (ties === "bonus") { const x = bonus(mine.expression), y = bonus(theirs.expression); if (x !== y) return end(x > y); }
    if (n >= 20 || (plain(mine.expression) && plain(theirs.expression))) return end(false);
    n++; a = again(mine.expression); b = again(theirs.expression);
  }
}
/** What a target's answer to an opposed roll makes of its hits: won (the roll goes on it) or resisted. Its dice are the last rolled. */
function opposedHit(t: Targeted, o: { expression: string; total: number; name?: string } & RolledDice, ties: Ties): Pick<Hit, "outcome" | "opposed"> {
  const more: Roll[] = [], c = contest(t.attack!, o, ties, e => { const r = roll(e, true); more.push(r); return r.total; });      // a tie: the roller's, then the target's
  return { outcome: c.won ? "hit" : "miss", opposed: { expression: o.expression, total: c.theirs, ...diceOf(more[more.length - 1] ?? o), ...(o.name ? { name: o.name } : {}),
    ...(c.ties ? { mine: c.mine!, mineDice: diceOf(more[more.length - 2]!), ties: c.ties } : {}) } };
}
/** Whether a hit lands: not a miss, and not an opposed roll its target hasn't answered yet. */
const lands = (t: Targeted, h: Hit) => h.outcome !== "miss" && !(t.vs && !h.outcome);
/** Without `auto`: once those who run the table applied or undid it by hand, the answers don't put it on by themselves. */
const byHand = (t: Targeted): Targeted => {
  let x = t;
  if (x.save?.auto) { const { auto: _a, ...save } = x.save; x = { ...x, save }; }
  if (x.vs?.auto) { const { auto: _a, ...vs } = x.vs; x = { ...x, vs }; }
  if (x.reacting?.auto) { const { auto: _a, ...reacting } = x.reacting; x = { ...x, reacting }; }
  return x;
};
/** Who a roll still waits for (saves, opposed rolls, reactions), and whether it goes on by itself once none is left. */
const waiting = (t: Targeted) => (t.save?.ask.length ?? 0) + (t.vs?.ask.length ?? 0) + (t.reacting?.ask.length ?? 0);
const auto = (t: Targeted) => !!(t.save?.auto || t.vs?.auto || t.reacting?.auto);
/** The targets a roll that hurts waits for to react (System -> Rolls): those with a character it lands on; none for an opposed roll. */
const mayReact = (t: Targeted, tokens: Token[], rules: TargetRules) =>
  !rules.reactWait || t.way !== "hurt" || t.vs || (t.noDamage && !t.attack) ? []
    : tokens.filter(k => k.character && t.hits.some(h => h.token === k.id && h.outcome !== "miss")).map(k => k.id);
type Cost = { res: number; n: number; each?: boolean };
/** What a roll costs its roller: resources there are, a whole number above 0, each resource and way once. */
function costsOf(raw: unknown, all: Resource[]): Cost[] {
  const out: Cost[] = [];
  for (const c of (Array.isArray(raw) ? raw : []).slice(0, MAX_COSTS)) {
    const res = Number(c?.res), n = Math.round(clampNumber(c?.n, 0, 999, 0)), each = c?.each === true;
    if (!all.some(r => r.id === res) || n < 1 || out.some(x => x.res === res && !!x.each === each)) continue;
    out.push({ res, n, ...(each ? { each } : {}) });
  }
  return out;
}
/** Until when an effect of a roll lasts, not counted in turns: the action's duration, else the master's effect's own. */
const untilOf = (e: RollEffect, made: { duration?: string } | undefined): RollEffect["until"] =>
  e.until ?? (e.turns === null && isUntil(made?.duration) ? made!.duration as RollEffect["until"] : undefined);
/** How much of each resource (by id, as tokens keep them). */
const sums = (costs: Cost[]) => costs.reduce((m, c) => m.set(String(c.res), (m.get(String(c.res)) ?? 0) + c.n), new Map<string, number>());

export function createTargetService({ scenes, sight, views, board, repo, resources, roleOf, drawings, turn, fight, cells }: TargetNeeds) {
  // what changes a roll's message (saves answered at once, armor, the master's buttons) waits for what came before on it
  const queues = new Map<string, Promise<unknown>>();
  function inTurn<T>(sessionId: string, id: number, work: () => Promise<T>): Promise<T> {
    const key = `${sessionId}:${id}`, before = queues.get(key) ?? Promise.resolve();
    const run = before.then(work, work);
    const done = run.catch(() => {});
    queues.set(key, done);
    void done.then(() => { if (queues.get(key) === done) queues.delete(key); });
    return run;
  }
  // ---------------------------------------------------------------- saving throws effects ask for by themselves
  /** What the effects of an applied roll's targets ask, until its message is there: theirs come after it. */
  const asking = new WeakMap<Targeted, Asking[]>();
  /** Asks them in the chat, a message each: what they do waits for the save, then goes on by itself. Returns the messages' ids. */
  async function ask(sessionId: string, scene: Scene, list: Asking[]): Promise<number[]> {
    const { all, named } = await views.resourcesOf(sessionId), { system, active } = await scenes.table(sessionId), book = playEffects(system), ids: number[] = [];
    const find = (name: string) => book.find(e => e.name.toLowerCase() === name.toLowerCase());
    const res = all.find(r => r.target);
    for (const { bearer, saver, ask: { from, x }, damage } of list) {
      const b = scene.tokens.get(bearer), s = scene.tokens.get(saver);
      if (!b || !s) continue;
      const what = from.hold && !find(from.name) ? from.hold : from.name;
      const put = x.put ? triggered(x.put, from, find(x.put), crypto.randomUUID(), dice => roll(dice).total) : null;
      const targeted: Targeted = {
        way: "heal", amount: 0, noDamage: true, applied: false, map: scene.id,
        hits: [{ token: s.id, name: nameOfToken(s), res: res?.id ?? 0, resName: res?.name ?? "", ...(unseen(s) ? { hidden: true as const } : {}) }],
        ...(put ? { effects: [{ name: put.name, turns: put.turns, ...(put.until ? { until: put.until } : {}), ...(put.vars ? { vars: put.vars } : {}), ...(put.texts ? { texts: put.texts } : {}), ...(put.dc !== undefined ? { dc: put.dc } : {}) }] } : {}),
        save: { name: x.save.name, dc: triggerDc(x.save, from, b, named(b), damage), onSuccess: "none", effects: "none", ask: [s.id], auto: true },
        act: { token: b.id, id: from.id, name: what, ...(from.by ? { by: from.by } : {}), ...(x.count ? { count: x.count } : {}), ...(x.end ? { end: true as const } : {}),
          ...(x.remove?.length ? { remove: x.remove } : {}), ...(x.save.made ? { made: true as const } : {}) },
      };
      const secret = active !== scene.id || !sight.partySees(sessionId, scene, s) || !sight.partySees(sessionId, scene, b);
      const m = await board.post(sessionId, { author: "", name: nameOfToken(s), kind: "roll", body: what, result: { expression: "", label: what, parts: [], total: 0, targeted }, mentions: [], ...(secret ? { private: true } : {}) });
      ids.push(m.id);
    }
    return ids;
  }
  /** What asked for these saving throws was taken back: what they did is too, and they're over. */
  async function unask(sessionId: string, ids: number[]) {
    for (const id of [...ids].reverse()) await inTurn(sessionId, id, async () => {
      const m = await repo.one(sessionId, id), t = m?.result?.targeted;
      if (!m || !t || t.void) return;
      const table = await scenes.table(sessionId), scene = table.maps.find(s => s.id === t.map);
      const back = t.applied && scene ? await apply(sessionId, scene, t, false, m.author, table.system.targets) : t;
      const next: ChatMessage = { ...m, result: { ...m.result!, targeted: { ...byHand(back), save: { ...byHand(back).save!, ask: [] }, void: true } } };
      await repo.setResult(sessionId, id, next.result);
      await board.changed(sessionId, next);
    });
  }
  /** After an applied roll's message: the saving throws its targets' effects ask for, kept with it to withdraw them. */
  async function followUp(sessionId: string, m: ChatMessage) {
    const t = m.result?.targeted, list = t && asking.get(t);
    if (!t || !list) return;
    asking.delete(t);
    const scene = (await scenes.table(sessionId)).maps.find(s => s.id === t.map);
    const asked = scene ? await ask(sessionId, scene, list) : [];
    const now = asked.length ? await repo.one(sessionId, m.id) : null;
    if (now?.result?.targeted) await repo.setResult(sessionId, m.id, { ...now.result, targeted: { ...now.result.targeted, asked } });
  }
  /** A roll's message changed: kept, told, and what its targets' effects ask for then. */
  async function settled(sessionId: string, m: ChatMessage) {
    await repo.setResult(sessionId, m.id, m.result);
    await board.changed(sessionId, m);
    await followUp(sessionId, m);
  }

  /** `sheet`: what of it goes into the token's character sheet too. */
  async function change(sessionId: string, scene: Scene, t: Token, patch: TokenPatch, sheet?: SheetChange) {
    const relight = patch.effects ? await sight.lit(sessionId, scene, t, patch.effects) : null;      // a torch came or went
    if (patch.effects) { const { system } = await scenes.table(sessionId); Object.assign(patch, sizedBy(t, patch, system.actions, playEffects(system), await resources(sessionId))); }
    Object.assign(t, patch);
    scenes.saveSoon(sessionId, scene);
    await views.tell(sessionId, scene.id, t, patch, sheet, sheet ? await resources(sessionId) : []);
    await relight?.();
  }

  /**
   * The roller's token pays for the roll (the master's, no more than it has). What it pays each turn, or a hold of the table's (concentration), keeps an effect on it
   * that the roll's effects end with ("⟳ Bless"): its id is returned. The roll's trade-offs go on it too, for as long. Undoing the
   * roll gives none of it back. `cast`: the id that effect has, for all the steps of one cast; it's there already from the second on
   * (`joins`), and lasts as long as the longest of them.
   */
  async function pay(sessionId: string, scene: Scene, t: Token, by: string, costs: Cost[], selves: TableEffect[], effects: RollEffect[], what: string, area?: string, hold?: Hold, cast?: string, joins = false): Promise<string | undefined> {
    if (hold && !joins) await fight?.makeRoom(sessionId, scene, t, hold.name);
    const all = (await views.resourcesOf(sessionId)).named(t), book = playEffects((await scenes.table(sessionId)).system);
    const find = (n: string) => book.find(x => x.name.toLowerCase() === n.toLowerCase());
    let b = { res: { ...t.res }, effects: [...(t.effects ?? [])] };
    for (const [id, n] of sums(costsWithin(costs, t.res))) if (n) b.res[id] = { ...b.res[id]!, v: valueOf(b.res[id]) - n };
    const counted = effects.map(e => e.turns).filter((n): n is number => typeof n === "number");
    const turns = area || !counted.length || counted.length < effects.length ? null : Math.max(...counted);
    const mine = scene.fight.turn === t.id ? { fresh: true } : {}, linked = area ? { area } : {};
    const once = sheetChange(t.res, b.res, all), upkeep = sums(costs.filter(c => c.each));
    // all of them until the fight ends (or the token leaves): what keeps them going too
    const untils = effects.map(e => untilOf(e, find(e.name))), last = !area && untils.length && untils.every(u => u === untils[0]) ? untils[0] : undefined;
    let held: string | undefined;
    const had = joins ? b.effects.find(e => e.id === cast) : undefined;
    if (had) {
      held = had.id;
      const { turns: was, until, ...rest } = had, same = last === until;
      const lasts = same && until ? { turns: null, until }
        : { turns: same && was !== null && turns !== null ? Math.max(was, turns) : null };
      for (const [id, n] of Object.entries(had.upkeep ?? {})) upkeep.set(id, n + (upkeep.get(id) ?? 0));
      const now: Effect = { ...rest, ...lasts, ...(upkeep.size ? { upkeep: Object.fromEntries(upkeep) } : {}), ...(had.area ? {} : linked) };
      b.effects = b.effects.map(e => (e === had ? now : e));
      // a second area of its own: an effect that ends with it takes it away
      if (area && had.area && had.area !== area && b.effects.length < LIMITS.effects) b.effects.push({ id: crypto.randomUUID(), name: had.name, turns: null, by, hold: "", held, ...linked, ...mine });
    } else if ((upkeep.size || hold) && b.effects.length < LIMITS.effects) {
      held = cast ?? crypto.randomUUID();
      b.effects.push({ id: held, name: `⟳ ${what || "…"}`.slice(0, LIMITS.effectName), turns: last ? null : turns, by, hold: hold?.name ?? "", ...(last ? { until: last } : {}),
        ...(upkeep.size ? { upkeep: Object.fromEntries(upkeep) } : {}), ...linked, ...mine });
    }
    for (const made of selves) {
      if (b.effects.length >= LIMITS.effects) break;
      const until = !area && isUntil(made.duration) ? made.duration : undefined;
      const e: Effect = { id: crypto.randomUUID(), name: made.name, turns: until ? null : turns, by, ...(until ? { until } : {}), ...(held ? { held } : {}), ...linked, ...mine };
      b = putWith(b, e, find, all, () => crypto.randomUUID(), once, LIMITS.effects);
    }
    await change(sessionId, scene, t, { res: b.res, effects: b.effects }, once);
    return held;
  }
  /** The effects casters keep going at a table, and what keeps them, by id. */
  const keptAt = async (sessionId: string) => new Map((await scenes.table(sessionId)).maps.flatMap(m => [...m.tokens.values()].flatMap(k =>
    (k.effects ?? []).filter(e => e.held || e.hold !== undefined).map(e => [e.id, { token: k.id, map: m, e }] as const))));

  /** Puts the roll on its tokens (`on`), or takes it back: the deltas and the effects it placed. */
  async function apply(sessionId: string, scene: Scene, t: Targeted, on: boolean, by: string, rules: TargetRules): Promise<Targeted> {
    if (!on && t.asked?.length) await unask(sessionId, t.asked);           // before anything is read: they change tokens too
    const asks: Asking[] = [], hurt = new Map<string, number>();            // what its targets' effects ask for, and the damage each took
    const hits: Hit[] = [], placed: { token: string; id: string }[] = [], fired: NonNullable<Targeted["fired"]> = [], did: NonNullable<Targeted["did"]> = [];
    const touched = new Map<string, { res: Token["res"]; effects: Effect[] }>();
    const draft = (token: Token) => {
      let d = touched.get(token.id);
      if (!d) touched.set(token.id, d = { res: { ...token.res }, effects: [...(token.effects ?? [])] });
      return d;
    };
    // a resource that isn't for a token's kind is left alone on it
    const { all, of: ownOf, named: allOf } = await views.resourcesOf(sessionId), book = playEffects((await scenes.table(sessionId)).system);
    const has = (token: Token, h: Hit) => ownOf(token).some(r => r.id === h.res);
    // an effect's stacking group: of the rules effects of one group give, only the biggest of each kind counts
    const groupOf = (name: string) => book.find(e => e.name.toLowerCase() === name.toLowerCase())?.group;
    const find = (name: string) => book.find(e => e.name.toLowerCase() === name.toLowerCase());
    // what goes into the sheets: the hits (and armor slots), an effect's once-only heals; not what effects give while they last
    const sheets = new Map<string, SheetChange>();
    const snap = () => { for (const [id, d] of touched) sheets.set(id, sheetChange(scene.tokens.get(id)!.res, d.res, all)); };
    const named = (name: string, list = all) => list.find(r => r.name.toLowerCase() === name.toLowerCase());
    const soakAt = (h: Hit) => rules.soak.findIndex(n => n.toLowerCase() === h.resName.toLowerCase());
    const amounts = new Map<Hit, number>();             // what each hit takes, once its token's share went through the order
    // what keeps its effects going may be over by now (its caster fell while the targets rolled): then none goes on
    const kept = await keptAt(sessionId), over = !!t.held && !kept.has(t.held);
    const armor = on && rules.armor ? named(rules.armor) : undefined, armored: string[] = [], armorOf = new Map<string, Hit["armor"]>();
    const unpaid = new Set<string>();                    // tokens whose reaction couldn't be paid for: left out
    const paid = (token: Token, r: HitReact) => (r.costs ?? []).every(c => { const v = draft(token).res[c.res]; return !!v && (v.v ?? v.m ?? 0) >= c.n; });
    if (on) {
      for (const id of new Set(t.hits.map(h => h.token))) {
        const token = scene.tokens.get(id), mine = t.hits.filter(h => h.token === id && lands(t, h));
        if (!token || !mine.length) continue;
        const own = ownOf(token), h = mine[0]!, look = (n: string) => { const r = named(n, own); const v = r && token.res[r.id]; return v ? v.v ?? v.m : null; };
        const worded = rulesWithWords(rules.rules, token.effects), kindsOf = (kinds: string[]) => rulesFor(worded, token.effects, kinds, look, groupOf, rules.highest);
        const part = (amount: number, max: number | undefined, kinds: string[], k: number) =>
          ruled(Math.floor(amount * k), max === undefined ? undefined : Math.floor(max * k), t.way, kindsOf(kinds), rules.order, t.pierce);
        const scaled = (amount: number, max: number | undefined, kinds: string[], k: number) =>
          ({ amount: Math.floor(amount * k), ...(max === undefined ? {} : { max: Math.floor(max * k) }), rules: kindsOf(kinds) });
        // damage in parts (types and elements rolled apart): attacks of their own (each its own reductions, armor and marks),
        // or one whose flat reductions count once
        const parts = hitParts(t, h, rules.save, look);
        const pieces = parts.length === 1 || t.apart ? parts.map(p => part(p.amount, p.max, p.kinds, p.by))
          : [ruledStack(parts.map(p => scaled(p.amount, p.max, p.kinds, p.by)), t.way, rules.order, t.pierce)];
        // what it ignores and no rule used up goes past flat armor: each piece's own, or the whole attack's
        const past = pieces.map((_, i) => (t.pierce ? pierceLeft(t.pierce, (pieces.length === 1 ? parts : [parts[i]!]).map(p => kindsOf(p.kinds))) : 0));
        let share = pieces.reduce((n, p) => n + p, 0);
        if (t.way === "hurt") {
          const marked = (n: number, drop = 0) => (rules.marks.steps.length ? marksOf(n, rules.marks, look, drop) : n);
          const does = rules.armorDoes, plain = pieces.reduce((n, p) => n + marked(p), 0);
          const lower = pieces.reduce((n, p, i) => n + (does === "off" ? marked(p) : does === "step" ? marked(p, 1) : marked(armorCut(p, does, rules.armorBy, look, past[i]))), 0);
          share = plain;
          if (lower < plain && !rules.armor) share = lower;                          // nothing to spend: always on
          else if (lower < plain && armor && own.includes(armor)) {
            const slots = draft(token).res[armor.id], left = slots ? slots.v ?? slots.m ?? 0 : 0;
            const asked = mine.some(x => x.armor === "used"), way = kindOf(token, await roleOf(sessionId, token.owner)) === "pc" ? rules.armorPc : rules.armorNpc;
            if (left > 0 && (asked || way === "auto")) {
              share = lower; armored.push(id); armorOf.set(id, "used");
              draft(token).res[armor.id] = { ...slots!, v: left - 1 };
            } else if (left > 0) armorOf.set(id, "can");
          }
          // its controller's reaction (Durão): less damage, its cost spent (given back when the roll is taken back)
          const r = mine.find(x => x.react && x.react.does !== "defense")?.react;
          if (r && paid(token, r)) {
            share = reacted(share, r);
            for (const c of r.costs ?? []) { const v = draft(token).res[c.res]!; draft(token).res[c.res] = { ...v, v: (v.v ?? v.m ?? 0) - c.n }; }
          } else if (r) unpaid.add(id);
        }
        if (t.way === "hurt") hurt.set(id, share);
        const ordered = mine.filter(x => soakAt(x) >= 0).sort((a, b) => soakAt(a) - soakAt(b));
        for (const x of mine) if (soakAt(x) < 0) amounts.set(x, share);
        spread(share, t.way, ordered.map(x => (has(token, x) ? token.res[x.res]?.v ?? token.res[x.res]?.m ?? null : null))).forEach((n, i) => amounts.set(ordered[i]!, n));
      }
    }
    for (const h of t.hits) {
      const token = scene.tokens.get(h.token);
      if (!token) { hits.push({ ...h, delta: 0 }); continue; }
      const d = draft(token), now = d.res[h.res];
      if (on && !lands(t, h)) { hits.push({ ...h, delta: 0 }); continue; }
      if (on) {
        const next = afterHit(has(token, h) ? now : undefined, t.way, amounts.get(h) ?? 0), { armor: _a, react, ...plain } = h, a = armorOf.get(h.token);
        if (next) d.res[h.res] = next;
        hits.push({ ...plain, ...(a ? { armor: a } : {}), ...(react && !unpaid.has(h.token) ? { react } : {}), delta: next ? (next.v ?? 0) - valueOf(now) : 0 });
      } else {
        if (now && h.delta) d.res[h.res] = { ...now, v: valueOf(now) - h.delta };
        hits.push({ ...h, delta: 0 });
      }
    }
    if (on) {
      snap();
      // its targets' effects that act as an attack hits or misses them (Imagem Espelhada: an image less; what they put goes on the
      // attacker), then as it hurts them (concentration); a saving throw they ask for comes after the roll's message
      const attacker = t.roller ? scene.tokens.get(t.roller) : undefined;
      const acts = (token: Token, when: "hit" | "missed" | "damage", other: Token | undefined, damage?: number) => {
        const d = draft(token), f = fire(d, when, find, allOf(token));
        d.res = f.res; d.effects = f.effects;
        if (f.was.length) fired.push({ token: token.id, was: f.was });
        for (const a of f.asks) { const saver = a.x.put ? other : token; if (saver) asks.push({ bearer: token.id, saver: saver.id, ask: a, ...(damage ? { damage } : {}) }); }
        for (const p of other ? f.put : []) {
          const a = draft(other!);
          if (a.effects.filter(x => x.name.toLowerCase() !== p.name.toLowerCase()).length >= LIMITS.effects) continue;
          const e = triggered(p.name, p.from, find(p.name), crypto.randomUUID(), dice => roll(dice).total);
          e.src = token.id;
          if (e.turns !== null && scene.fight.turn === other!.id) e.fresh = true;
          const b = putWith(a, e, find, allOf(other!), () => crypto.randomUUID(), undefined, LIMITS.effects);
          a.res = b.res; a.effects = b.effects;
          if (b.off.length) fired.push({ token: other!.id, was: b.off });
          if (b.put[0]) placed.push({ token: other!.id, id: b.put[0].id });
        }
      };
      for (const id of t.attack && t.way === "hurt" ? new Set(t.hits.map(h => h.token)) : []) {
        const token = scene.tokens.get(id), mine = t.hits.filter(h => h.token === id);
        const when = mine.some(h => lands(t, h)) ? "hit" : mine.some(h => h.outcome === "miss") ? "missed" : null;
        if (!token || !when) continue;
        acts(token, when, attacker);
      }
      for (const [id, n] of hurt) if (n > 0 && hits.some(h => h.token === id && (h.delta ?? 0) < 0)) { const token = scene.tokens.get(id)!; acts(token, "damage", token, n); }
      // a saving throw an effect asked for came out so: what it does to that effect, unless it's gone since
      const does = t.act && t.hits.some(h => lands(t, h) && !escapes(t, h)) ? t.act : undefined, bearer = does && scene.tokens.get(does.token);
      if (does && bearer?.effects?.some(e => e.id === does.id)) {
        const d = draft(bearer), f = act({ ...d, was: [], off: [], said: [] }, d.effects.find(e => e.id === does.id)!, [does], find, allOf(bearer));
        d.res = f.res; d.effects = f.effects;
        if (f.was.length) fired.push({ token: bearer.id, was: f.was });
        if (f.off.length) did.push({ token: bearer.id, off: [...new Set(f.off.map(e => (e.id === does.id ? does.name : e.name)))] });
      }
      for (const id of new Set(t.hits.filter(h => lands(t, h)).map(h => h.token))) {
        const token = scene.tokens.get(id), saved = t.hits.some(h => h.token === id && escapes(t, h)), crit = t.hits.some(h => h.token === id && h.outcome === "crit");
        if (!token) continue;
        // a target that saved gets the effect's own "on a save" effect, or the effect as the table says (System -> Rolls)
        // (or what the degree of its save leaves); a critical's own effects go only on those it crits
        const degree = t.hits.find(h => h.token === id && h.degree)?.degree;
        const put = effectsLeft(over ? [] : effectsOn(t.effects ?? [], crit), { saved, ...(degree ? { degree } : {}) }, t.save?.onSuccess === "none" ? "none" : t.save?.effects, rules.saveEffects);
        const ends = !over && !saved ? t.remove : undefined;
        if (!put.length && !ends) continue;
        const d = draft(token), once = sheets.get(id) ?? {}, off: Effect[] = [], blocked: { name: string; by: string }[] = [];
        sheets.set(id, once);
        // what it ends goes first: a cure that leaves a blessing
        if (ends) { const b = takeCalled(d, ends, find, allOf(token)); d.res = b.res; d.effects = b.effects; off.push(...b.off); }
        for (const e of put) {
          const others = d.effects.filter(x => x.name.toLowerCase() !== e.name.toLowerCase());
          if (others.length >= LIMITS.effects) continue;
          // the master's effect of that name: until the fight ends or the token leaves, and the resources it changes
          // (the action's duration, sent, comes first: "Cena" on a spell whose effect would last 1 round)
          const until = untilOf(e, find(e.name));
          const effect: Effect = { id: crypto.randomUUID(), name: e.name, turns: until ? null : e.turns, by: t.act ? t.act.by ?? "" : by, ...(until ? { until } : {}), ...(e.vars ? { vars: e.vars } : {}),
            ...(t.roller && !t.act ? { src: t.roller } : {}), ...(t.act && !until && e.turns !== null && scene.fight.turn === id ? { fresh: true as const } : {}), ...(e.texts ? { texts: e.texts } : {}), ...(t.within ? { within: t.within } : {}), ...(t.held ? { held: t.held } : {}), ...(e.dc !== undefined ? { dc: e.dc } : {}) };
          // it may turn into another (on repeat), and bring others along; undoing the roll takes it off, and they go with it
          const b = putWith(d, effect, find, allOf(token), () => crypto.randomUUID(), once, LIMITS.effects, "with" in e ? e.with : undefined);
          d.res = b.res; d.effects = b.effects;
          off.push(...b.off);
          if (b.put[0]) placed.push({ token: id, id: b.put[0].id }); else if (b.by) blocked.push({ name: e.name, by: b.by.name });
        }
        // what this same roll put and ended isn't put back on undo
        const was = off.filter(e => token.effects?.some(x => x.id === e.id));
        if (was.length) fired.push({ token: id, was });
        if (was.length || blocked.length) did.push({ token: id, ...(was.length ? { off: [...new Set(was.map(e => e.name))] } : {}), ...(blocked.length ? { kept: blocked } : {}) });
      }
    } else {
      const back = rules.armor ? named(rules.armor) : undefined;
      for (const id of back ? t.armored ?? [] : []) {
        const token = scene.tokens.get(id), d = token && draft(token), v = d?.res[back!.id];
        if (d && v) d.res[back!.id] = { ...v, v: (v.v ?? v.m ?? 0) + 1 };
      }
      for (const id of new Set(t.hits.map(h => h.token))) {
        const token = scene.tokens.get(id), r = t.hits.find(h => h.token === id && lands(t, h) && h.react && h.react.does !== "defense")?.react;
        if (!token || !r) continue;
        for (const c of r.costs ?? []) { const d = draft(token), v = d.res[c.res]; if (v) d.res[c.res] = { ...v, v: (v.v ?? v.m ?? 0) + c.n }; }
      }
      snap();
      for (const p of t.placed ?? []) {
        const token = scene.tokens.get(p.token);
        if (token) { const d = draft(token), off = takeOff(d, e => e.id === p.id, all); d.res = off.res; d.effects = off.effects; }
      }
      // its targets' effects that acted, as they were: the last first (one may have acted twice)
      for (const f of [...(t.fired ?? [])].reverse()) {
        const token = scene.tokens.get(f.token);
        if (token) { const d = draft(token), b = unfire(d, f.was, find, all); d.res = b.res; d.effects = b.effects; }
      }
    }
    // shields whose bars the damage emptied end
    for (const d of touched.values()) { const off = takeSpent(d, all); d.res = off.res; d.effects = off.effects; }
    for (const [id, d] of touched) {
      // someone hurt just before may have fallen, and what they kept going on this one ended with it
      const token = scene.tokens.get(id)!, ended = (e: Effect) => !!e.held && kept.has(e.id) && !token.effects?.some(x => x.id === e.id);
      await change(sessionId, scene, token, d.effects.some(ended) ? (({ res, effects }) => ({ res, effects }))(takeOff(d, ended, all)) : d, sheets.get(id));
    }
    if (kept.size) {
      if (on) {
        // what keeps nothing going any more, the last of it replaced just now (the same spell cast again), is over; not a kept area's
        const now = await keptAt(sessionId), left = (id: string) => [...now.values()].some(x => x.e.held === id);
        for (const [id, { token, map, e }] of now) {
          if (e.hold === undefined || e.area || id === t.held || left(id) || ![...kept.values()].some(x => x.e.held === id)) continue;
          const k = map.tokens.get(token)!;
          await change(sessionId, map, k, { effects: (k.effects ?? []).filter(x => x.id !== id) });
        }
      }
    }
    await fight?.release(sessionId);
    if (on && kept.size) {                                        // all that ended with this roll, to put back when it's taken back
      const now = await keptAt(sessionId);
      for (const [id, { token, map, e }] of kept) if (!now.has(id) && map === scene && !fired.some(f => f.was.some(w => w.id === id))) fired.push({ token, was: [e] });
    }
    const { placed: _old, armored: _was, fired: _f, did: _d, asked: _k, ...rest } = t;
    const out: Targeted = { ...rest, hits, applied: on, ...(placed.length ? { placed } : {}), ...(armored.length ? { armored } : {}), ...(fired.length ? { fired } : {}), ...(did.length ? { did } : {}) };
    // an effect that's over by now (its bearer fell) asks nothing but for what it puts on
    const still = asks.filter(a => a.ask.x.put || scene.tokens.get(a.bearer)?.effects?.some(e => e.id === a.ask.from.id));
    if (still.length) asking.set(out, still);
    return out;
  }

  /**
   * A target's save settled (rolled, or marked): its hits changed, no longer asked for. An applied roll is taken back and put again;
   * a waiting one goes on by itself once none is left to answer (when it may).
   */
  async function settle(sessionId: string, m: ChatMessage, t: Targeted, token: string, change: (h: Hit) => Hit) {
    const mark = (x: Targeted): Targeted => ({ ...x, hits: x.hits.map(h => (h.token === token ? change(h) : h)),
      ...(x.save ? { save: { ...x.save, ask: x.save.ask.filter(k => k !== token) } } : {}),
      ...(x.vs ? { vs: { ...x.vs, ask: x.vs.ask.filter(k => k !== token) } } : {}) });
    let targeted = mark(t);
    if (t.applied || (auto(targeted) && !waiting(targeted))) {
      const table = await scenes.table(sessionId), scene = table.maps.find(s => s.id === t.map);
      if (!scene) throw notFound("That map is gone");
      const rules = table.system.targets;
      targeted = t.applied ? await apply(sessionId, scene, mark(await apply(sessionId, scene, t, false, m.author, rules)), true, m.author, rules)
        : await apply(sessionId, scene, byHand(targeted), true, m.author, rules);
    }
    await settled(sessionId, { ...m, result: { ...m.result!, targeted } });
  }

  /** One roll of a kept area's, on a token that came into it. */
  async function reach(seat: Seat, scene: Scene, t: Token, aim: AreaAim) {
    const m = await repo.one(seat.sessionId, aim.msg), was = m?.result?.targeted;
    if (!m || !was) return;
    const table = await scenes.table(seat.sessionId), rules = table.system.targets, { all, of: ownOf } = await views.resourcesOf(seat.sessionId);
    const usable = new Map(all.filter(r => r.target).map(r => [r.id, r]));
    // compared to the defense the roll was against (it was kept with it)
    const { defense, first } = was.attack && !was.vs ? defensesOf(rules, all, was.attack.defense, was.attack.expression) : { defense: undefined, first: undefined };
    // better or worse for this one: its own roll of the same dice
    let mine = was.attack;
    if (was.attack && !was.vs) {
      const { others = [], net: had = 0, ...a } = was.attack, text = a.base ?? a.expression, rolls = table.system.rolls;
      const net = lucky(rolls, text, 1) === null ? had : netLuck(rolls, a.luck, luckAt(working(t.effects, t.id, scene.drawings), table.system.effects, was.tags ?? [], was.roller));
      const { natural: _n, math: _q, ...plain } = a, all: AttackRoll[] = [{ net: had, expression: a.expression, total: a.total, ...diceOf(a), ...(a.natural === undefined ? {} : { natural: a.natural }) }, ...others];
      const widest = all.reduce((x, y) => (diceIn(y.parts ?? []) > diceIn(x.parts ?? []) ? y : x));
      const rolled = () => { const r = atLevels(text, [net], rolls, widest.parts).get(net)!; return keptRoll(net, r, threatOf(r, a.crit, rolls, true)); };
      const { natural, ...found } = all.find(x => x.net === net) ?? rolled();
      mine = { ...plain, ...found, base: text, ...(natural !== undefined ? { natural } : {}) };
      if (!net && !had && !a.luck) { delete mine.base; delete mine.net; }
    }
    const outcome = (): Pick<Hit, "outcome" | "times" | "against"> => {
      if (!mine || was.vs || (!defense && !goalIn(mine.expression))) return {};
      const { value, against } = defense ? defenseValue(t, ownOf(t), defense, first, guardOf(t.effects)) : { value: null, against: undefined }, also = against ? { against } : {};
      const shown = mine.parts ? naturalOf({ parts: mine.parts } as Roll, table.system.rolls) : null;
      return { ...judge(mine, shown, mine.natural !== undefined, aim.times ?? table.system.criticals.times, value, !!defense, table.system), ...also };
    };
    const hits: Hit[] = hitOn(aim.res.filter(r => usable.has(r)), ownOf(t)).map(r => ({ token: t.id, name: nameOfToken(t), res: r, resName: usable.get(r)!.name, ...outcome(), ...(unseen(t) ? { hidden: true as const } : {}) }));
    if (!hits.length) return;
    const { placed: _p, armored: _a, ...plain } = was;
    let targeted: Targeted = { ...plain, ...(mine ? { attack: mine } : {}), hits, applied: false, entered: true, map: scene.id };
    const role = await roleOf(seat.sessionId, m.author);
    const waits = !runsTable(role) && rules.players === "approve" && !canEditToken(role, m.author, t);
    // the roll's saving throw: asked of it too, if the roll reaches it
    const ask = was.save && hits.some(h => h.outcome !== "miss") ? [t.id] : [];
    if (was.save) { const { auto: _a, ...save } = was.save; targeted = { ...targeted, save: { ...save, ask, ...(ask.length && !waits ? { auto: true as const } : {}) } }; }
    // an opposed roll: it answers it too
    if (was.vs) targeted = { ...targeted, vs: { names: was.vs.names, ask: [t.id], ...(!waits ? { auto: true as const } : {}) } };
    // its reaction, if the table waits for them
    const { reacting: _r, ...rest } = targeted, reacts = mayReact(rest, [t], rules);
    targeted = reacts.length ? { ...rest, reacting: { ask: reacts, ...(!waits ? { auto: true as const } : {}) } } : rest;
    if (!waits && !waiting(targeted)) targeted = await apply(seat.sessionId, scene, targeted, true, m.author, rules);
    const reached = await board.post(seat.sessionId, { author: m.author, name: m.name, kind: "roll", body: m.body, result: { ...m.result!, targeted }, mentions: [], ...(m.private ? { private: true } : {}) });
    await inTurn(seat.sessionId, reached.id, () => followUp(seat.sessionId, reached));
  }

  /**
   * What an action takes from its token's sheet, as the table has it (System -> Actions): nothing when it's off or the token has no
   * sheet. Throws when a player hasn't enough and the table blocks it; otherwise call what it returns to take it.
   */
  async function cellsOf(seat: Seat, t: Token, raw: unknown, mode: SpendMode = DEFAULT_SPENDING): Promise<(() => Promise<CellSpent[]>) | null> {
    const spends = mode === "off" ? [] : cleanSpends(raw), character = t.character;
    if (!cells || !spends.length || typeof character !== "number") return null;
    const short = mode === "block" && !runsTable(seat.role) ? await cells.missingCells(seat.sessionId, character, spends) : [];
    if (short.length) throw invalid(`Not enough left: ${short.join(", ")}`);
    return () => cells.spendCells(seat.sessionId, character, spends);
  }

  return {
    ask, unask,
    /** Rolls the dice and puts them on the targets (or leaves them waiting for the master). */
    async roll(seat: Seat | null, raw: Record<string, any>, pace: Pace, nameOf: () => Promise<string>) {
      if (!seat) throw forbidden("You're not at this table");
      const way = raw.way === "heal" ? "heal" : "hurt";
      const secret = raw.secret === true;
      if (secret && !seesHidden(seat.role)) throw forbidden("Only the owner, an admin or the master can roll in secret");
      // an attack may only put effects on (a net, grease), a heal only an aura: no dice
      const noDamage = raw.noDamage === true;
      const result: Roll = noDamage ? { expression: "", label: "", parts: [], total: 0 } : roll(textOf(raw.dice).trim().replace(/^[+-]\s*/, ""), true);
      if (result.goal) throw invalid("That's not damage or healing");
      const scene = await scenes.at(seat), key = personKey(seat.who);
      const ids = [...new Set((Array.isArray(raw.targets) ? raw.targets : []).map(x => textOf(x)))].slice(0, MAX_TARGETS);
      const seen = ids.map(id => scene.tokens.get(id)).filter((t): t is Token => !!t && sight.sees(seat, scene, t));
      // a kept area: the targets out of it now are reached once they come in
      const areaId = textOf(raw.area), area = areaId ? scene.drawings.find(d => d.id === areaId && isArea(d.kind)) : undefined;
      if (areaId && (!area || (area.owner !== key && !runsTable(seat.role)))) throw notFound("That area is gone");
      const laterIds = new Set(area && Array.isArray(raw.later) ? raw.later.map((x: unknown) => textOf(x)) : []);
      const tokens = seen.filter(t => !laterIds.has(t.id)), later = seen.filter(t => laterIds.has(t.id));
      // an attack with no targets: its test and damage are rolled and shown (a critical on its own), nothing is changed
      const alone = !tokens.length && !later.length && !(area && raw.anyone === true);
      if (alone && !(way === "hurt" && textOf(raw.attack).trim() && !vsAsked(raw.vs).length)) throw notFound("Pick a target first");
      const { all, of: ownOf } = await views.resourcesOf(seat.sessionId);
      // what it costs the roller's token, now (and each of its turns while it lasts)
      const roller = scene.tokens.get(textOf(raw.roller));
      const mayPay = !!roller && (runsTable(seat.role) || canEditToken(seat.role, key, roller));
      const costs = costsOf(raw.costs, roller ? ownOf(roller) : all);
      if (costs.length && !mayPay) throw invalid("Pick your token to pay for it");
      // no limit for those who run the table: it pays what it has
      const pays = roller ? costsWithin(costs, roller.res) : [];
      if (!runsTable(seat.role) && pays.some((c, i) => c.n < costs[i]!.n)) throw invalid("Your token hasn't enough to pay for it");
      const takes = mayPay ? await cellsOf(seat, roller!, raw.spend, (await scenes.table(seat.sessionId)).system.actions.spending) : null;
      const usable = new Map(all.filter(r => r.target).map(r => [r.id, r]));
      const res = [...new Set((Array.isArray(raw.resources) ? raw.resources : []).map(Number))].filter(id => usable.has(id));
      if (!res.length && !alone) throw invalid("Pick a resource it changes");
      const effects: RollEffect[] = [], selves: TableEffect[] = [], critSelves: TableEffect[] = [];
      // a critical's own effects need a test that can come to one
      const mayCrit = way === "hurt" && !!textOf(raw.attack).trim() && !vsAsked(raw.vs).length;
      if (Array.isArray(raw.effects) && raw.effects.length) {
        if (!canAddEffects(seat.role)) throw forbidden("You can't do that at this table");
        const { system } = await scenes.table(seat.sessionId);
        const master = (name: string) => playEffects(system).find(x => x.name.toLowerCase() === name.toLowerCase());
        const turnsFor = (raw: unknown) => turnsOf(raw, dice => roll(dice).total);
        // the action's DC: the effects keep it, for their triggers' saves
        const dc = typeof raw.dc === "number" && Number.isFinite(raw.dc) ? Math.round(clampNumber(raw.dc, -999, 999, 0)) : undefined;
        for (const e of raw.effects.slice(0, MAX_EFFECTS)) {
          const onCrit = e?.crit === true;
          if (onCrit && !mayCrit) continue;
          const name = nameLine(e?.name, LIMITS.effectName), made = name ? master(name) : undefined;
          // the action's save against it, and what's left on a save: an effect of the table's (lasting its own duration)
          const save = nameLine(e?.save, TABLE_EFFECTS.rollable) ?? "", leftMade = save && typeof e?.onSave === "string" ? master(e.onSave.trim()) : undefined;
          // what each degree of the save leaves instead (System -> Rolls "Degrees of a save")
          const degreed = (save && Array.isArray(e?.onDegree) ? e.onDegree.slice(0, MAX_DEGREES) : []).flatMap((x: any) => {
            const d = system.targets.degrees.find(y => y.name.toLowerCase() === textOf(x?.degree).trim().toLowerCase()), m = d && typeof x?.name === "string" ? master(x.name.trim()) : undefined;
            return d && m ? [{ degree: d.name, made: m }] : [];
          });
          // what the action's options put on along with it
          const more = cleanWords(e?.with, LIMITS.effectName, EFFECT_LIFE.includes).flatMap(n => master(n) ?? []), mades = [made, leftMade, ...degreed.map((x: { made: TableEffect }) => x.made), ...more];
          // the caster's values its formulas ask for (the roller's browser reads them off the sheet): kept as they are now
          const vars = withParams(cleanVars(raw.vars, mades.flatMap(m => formulasOf(m)).flatMap(refsOf)), mades);
          // the words its parameters of words are told ("Elemento": "fogo"), else their own
          const texts = withTexts(cleanTexts(raw.texts, mades), mades);
          // "scene" or "fight" sent (the action's duration): until then
          const sent = typeof e?.turns === "string" ? e.turns.trim().toLowerCase() : "", until = isUntil(sent) ? sent : undefined;
          const lastsAs = (m: TableEffect) => (isUntil(m.duration) ? { turns: null, until: m.duration } : { turns: turnsFor(m.duration) });
          if (name) effects.push({ name, turns: until ? null : turnsFor(e?.turns), ...(until ? { until } : {}), ...(save ? { save } : {}),
            ...(leftMade ? { onSave: { name: leftMade.name, ...lastsAs(leftMade) } } : {}),
            ...(degreed.length ? { onDegree: degreed.map((x: { degree: string; made: TableEffect }) => ({ degree: x.degree, name: x.made.name, ...lastsAs(x.made) })) } : {}),
            ...(vars ? { vars } : {}), ...(texts ? { texts } : {}), ...(dc !== undefined ? { dc } : {}), ...(more.length ? { with: more.map(m => m.name) } : {}), ...(onCrit ? { crit: true as const } : {}) });
          // what it puts on the caster too (a trade-off)
          const self = made?.self ? master(made.self) : undefined, those = onCrit ? critSelves : selves;
          if (name && self && !those.includes(self)) those.push(self);
        }
      }
      // the effects it ends on its targets, by name or tag
      const remove = cleanWords(raw.remove, LIMITS.effectName);
      if (remove.length && !canAddEffects(seat.role)) throw forbidden("You can't do that at this table");
      // kept going by the roller (concentration, sustained): one more than the table lets it is refused (not to whoever runs it), or ends the oldest
      // (a cast's hold needs neither: concentration on a spell that only does damage)
      const hold = mayPay && (effects.length || area || CAST_ID.test(textOf(raw.cast))) ? holdNamed((await scenes.table(seat.sessionId)).system.holds, textOf(raw.hold)) : undefined;
      // a step of a cast: its effects are kept going with the other steps'
      const castId = CAST_ID.test(textOf(raw.cast)) && mayPay ? textOf(raw.cast) : undefined, going = castId ? roller!.effects?.find(e => e.id === castId && e.hold !== undefined) : undefined;
      const joins = !!going && (effects.length > 0 || !!area || !!hold) && going.hold!.toLowerCase() === (hold?.name ?? "").toLowerCase();
      const cast = joins || (castId && !(await scenes.table(seat.sessionId)).maps.some(m => [...m.tokens.values()].some(t => t.effects?.some(e => e.id === castId)))) ? castId : undefined;
      if (!joins && hold?.max && hold.over === "refuse" && !runsTable(seat.role)) {
        const had = (roller!.effects ?? []).filter(e => e.hold?.toLowerCase() === hold.name.toLowerCase());
        if (had.length >= hold.max) throw invalid(`${nameOfToken(roller!)} already has ${hold.name}: ${had.map(e => e.name).join(", ")}. End it first`);
      }
      const acted = mayPay && turn ? await turn(seat, scene, roller!, cleanCost(raw.cost)) : null;
      pace();
      const { system } = await scenes.table(seat.sessionId);
      // an attack, against each target's defense (System -> Rolls): damage goes only to those it hits
      const rules = system.targets, attackText = way === "hurt" ? readTest(system.rolls, textOf(raw.attack).trim()) : "";
      // an opposed roll (a maneuver): each target rolls one of these against the test; no defense, no critical
      const vs = way === "hurt" ? vsAsked(raw.vs) : [];
      if (vs.length && !attackText) throw invalid("An opposed roll needs a test to roll");
      const { defense, first } = attackText && !vs.length ? defensesOf(rules, all, raw.defense, attackText) : { defense: undefined, first: undefined };
      // rolled and shown even with no defense to beat: everyone sees its dice
      // attack tags (melee, magic…): each one the master named, once; and the picks of the lists pinned to the pop-up (System -> Actions);
      // an opposed roll keeps them with no damage too: a size may count for those rolls alone
      const tags = noDamage && !vs.length ? [] : [...rules.tags, ...pinnedPicks(system.actions).filter(x => !rules.tags.some(y => y.toLowerCase() === x.toLowerCase()))].filter(x => (Array.isArray(raw.tags) ? raw.tags : []).some((v: unknown) => textOf(v).trim().toLowerCase() === x.toLowerCase()));
      // how much of its targets' flat reduction its damage ignores (999: all of it)
      const pierce = way === "hurt" && !noDamage ? Math.round(clampNumber(raw.pierce, 0, 999, 0)) : 0;
      // better or worse (System -> Rolls): what of the roller's makes it so, and each target's own effects; the same dice for all of them
      const luck = luckAsked(raw.luck), mayLuck = !!attackText && lucky(system.rolls, attackText, 1) !== null;
      const netOf = (t?: Token) => (mayLuck ? netLuck(system.rolls, luck, t && !vs.length ? luckAt(working(t.effects, t.id, scene.drawings), system.effects, tags, roller?.id) : undefined) : 0), net = netOf(tokens[0]);
      const levels = attackText ? atLevels(attackText, [net, ...tokens.map(netOf)], system.rolls) : null, attack = levels?.get(net) ?? null;
      // against a number only as the table's rolls are: a pool, or under it
      if (attack?.goal && !(system.rolls.way === "pool" ? attack.goal.each : system.rolls.way === "under" && attack.goal.op === "<=")) throw invalid("An attack is dice and numbers, without a target number");
      const under = attack?.goal?.op === "<=";
      // the attack's own critical (the pop-up fills it from the system, or the sheet's attack): its main dice, and how much it multiplies
      const crit = attack && !vs.length ? critAsked(raw.crit, system.rolls, noDamage ? [] : [...rules.types, ...rules.elements]) : null, threat = (r: Roll) => threatOf(r, crit, system.rolls, !!defense || under || alone);
      const { shown, threatened } = attack ? threat(attack) : { shown: null, threatened: false };
      const times = crit?.times ?? system.criticals.times;
      // with no targets: a critical (or a natural miss) by its dice alone
      const judged = alone && attack ? judge(attack, shown, threatened, times, null, false, system) : {};
      // (a pool's successes hit nothing yet, if there's a defense to beat)
      const own = judged.outcome === "hit" && !under && rules.defense.length ? {} : judged;
      // a miss chance (its effects: Blinded, Concealed): rolled once per target the attack would hit; the biggest of the roller's and the target's counts
      const missBy = attack && roller ? missOf(working(roller.effects, roller.id, scene.drawings), system.effects, "by") : 0;
      const outcome = (t: Token): Pick<Hit, "outcome" | "times" | "chance" | "against" | "net"> => {
        if (!attack || vs.length) return {};
        const at = netOf(t), swing = levels!.get(at)!, its = threat(swing);
        const { value, against } = defense ? defenseValue(t, ownOf(t), defense, first, guardOf(t.effects)) : { value: null };
        // a natural 1 misses even a token with no defense
        const own = at !== net ? { net: at } : {}, was: Pick<Hit, "outcome" | "times" | "against" | "net"> = { ...judge(swing, its.shown, its.threatened, times, value, !!defense, system), ...(against ? { against } : {}), ...own };
        const o = was.outcome;
        const of = Math.max(missBy, missOf(working(t.effects, t.id, scene.drawings), system.effects, "at"));
        if (!of || o === "miss") return was;
        const rolled = 1 + crypto.randomInt(100);
        return rolled <= of ? { outcome: "miss", chance: { of, rolled }, ...own } : { ...was, chance: { of, rolled } };
      };
      const factors: Record<string, unknown> = raw.factors && typeof raw.factors === "object" ? raw.factors : {};
      const factorOf = (t: Token) => { const f = Number(factors[t.id]); return (FACTORS as readonly number[]).includes(f) && f !== 1 ? { factor: f } : {}; };
      const named = (list: string[], v: unknown) => (way === "hurt" ? list.find(x => x.toLowerCase() === textOf(v).trim().toLowerCase()) ?? "" : "");
      const type = noDamage ? "" : named(rules.types, raw.type), element = noDamage ? "" : named(rules.elements, raw.element);
      const secondText = way === "hurt" && !noDamage ? textOf(raw.second).trim().replace(/^[+-]\s*/, "") : "", second = secondText ? roll(secondText, true) : null;
      if (second?.goal) throw invalid("That's not damage or healing");
      // more damage parts, each with its damage type or element
      const maxes = rules.rules.some(r => r.kind === "max");
      const more = (way === "hurt" && !noDamage && Array.isArray(raw.more) ? raw.more : []).slice(0, MAX_DAMAGE_PARTS - 1 - (second ? 1 : 0)).flatMap((m: any) => {
        const text = textOf(m?.dice).trim().replace(/^[+-]\s*/, "");
        if (!text) return [];
        // (only for the targets an effect on them adds it to)
        const only = Array.isArray(m.only) ? tokens.filter(t => m.only.includes(t.id)).map(t => t.id) : null;
        if (only && !only.length) return [];
        const r = roll(text, true), kind = named([...rules.types, ...rules.elements], m?.kind);
        if (r.goal) throw invalid("That's not damage or healing");
        return [{ expression: r.expression, total: r.total, ...diceOf(r), ...(maxes ? { max: Math.max(0, maxOf(r)) } : {}), ...(kind ? { kind } : {}), ...(m.once === true ? { once: true as const } : {}), ...(only ? { only } : {}) }];
      });
      const saved = new Set((Array.isArray(raw.saved) ? raw.saved : []).map((x: unknown) => textOf(x)));
      const outcomes = new Map(tokens.map(t => [t.id, outcome(t)]));
      // the critical's own damage (the pop-up fills it by the system's rule): rolled once, only when some target took a critical;
      // it stands for the first part on those targets, not multiplied
      const crits = [own, ...outcomes.values()].some(o => o.outcome === "crit");
      const critRoll = crit?.dice && !noDamage && crits ? roll(crit.dice, true) : null;
      if (critRoll?.goal) throw invalid("That's not damage or healing");
      const hits: Hit[] = tokens.flatMap(t => hitOn(res, ownOf(t)).map(r => ({ token: t.id, name: nameOfToken(t), res: r, resName: usable.get(r)!.name, ...outcomes.get(t.id), ...factorOf(t), ...(saved.has(t.id) ? { saved: true as const } : {}), ...(unseen(t) ? { hidden: true as const } : {}) })));
      // "only inside the area": its effects work only on the turns their bearer stands in it
      const within = area && effects.length && raw.inside === true ? area.id : undefined;
      let targeted: Targeted = { way, amount: Math.max(0, result.total), hits, applied: false, map: scene.id, ...(effects.length ? { effects } : {}), ...(remove.length ? { remove } : {}), ...(within ? { within } : {}),
        ...(mayPay ? { roller: roller!.id } : {}),
        ...(attack ? { attack: { ...(defense && rules.defense.length > 1 ? { defense: defense.name } : {}), expression: attack.expression, total: attack.total, ...diceOf(attack), ...(threatened ? { natural: shown! } : {}), ...(crit ? { crit } : {}), ...own,
          ...(mayLuck && (levels!.size > 1 || net || luck.better || luck.worse) ? { base: attackText, luck, net } : {}),
          ...(levels!.size > 1 ? { others: [...levels!].filter(([n]) => n !== net).map(([n, r]) => keptRoll(n, r, threat(r))) } : {}) } } : {}),
        ...(critRoll ? { critical: { expression: critRoll.expression, total: Math.max(0, critRoll.total), ...diceOf(critRoll), ...(maxes ? { max: Math.max(0, maxOf(critRoll)) } : {}) } } : {}),
        ...(type ? { type } : {}), ...(element ? { element } : {}), ...(maxes && !noDamage ? { max: Math.max(0, maxOf(result)) } : {}),
        ...(second ? { second: { expression: second.expression, total: second.total, ...diceOf(second), ...(rules.rules.some(r => r.kind === "max") ? { max: Math.max(0, maxOf(second)) } : {}) } } : {}),
        ...(more.length ? { more } : {}), ...(noDamage ? { noDamage: true } : {}), ...(tags.length ? { tags } : {}), ...(pierce ? { pierce } : {}),
        ...((second || more.length) && (rules.stacking === "apart" || (rules.stacking === "ask" && raw.stack === false)) ? { apart: true } : {}) };
      const waits = !runsTable(seat.role) && system.targets.players === "approve" && tokens.some(t => !canEditToken(seat.role, key, t));
      // a saving throw the targets roll (System -> Rolls): it waits for those it reaches, then goes on by itself (unless the master approves it)
      const asked = rules.saveBy === "targets" && !vs.length ? saveAsked(raw.save) : null;
      const ask = asked ? tokens.filter(t => outcomes.get(t.id)?.outcome !== "miss" && !saved.has(t.id)).map(t => t.id) : [];
      if (asked) targeted = { ...targeted, save: { ...asked, ask, ...(ask.length && !waits ? { auto: true as const } : {}) } };
      // an opposed roll waits for every target's answer, then goes on by itself (unless the master approves it)
      if (vs.length) targeted = { ...targeted, vs: { names: vs, ask: tokens.map(t => t.id), ...(tokens.length && !waits ? { auto: true as const } : {}) } };
      // hits wait for their targets' reactions (System -> Rolls), then go on by themselves (unless the master approves it)
      const reacts = mayReact(targeted, tokens, rules);
      if (reacts.length) targeted = { ...targeted, reacting: { ask: reacts, ...(!waits ? { auto: true as const } : {}) } };
      const label = nameLine(raw.label, 90);
      // a critical's own effects cost the roller nothing when it crits nobody
      if (crits) selves.push(...critSelves.filter(x => !selves.includes(x)));
      // a hold with nothing put on lasts what the action says
      const said = textOf(raw.lasts).trim().toLowerCase(), holding: RollEffect[] = hold && !effects.length && said ? [{ name: "", ...(isUntil(said) ? { turns: null, until: said } : { turns: turnsOf(said, dice => roll(dice).total) }) }] : [];
      const held = mayPay && (costs.length || selves.length || hold || joins) ? await pay(seat.sessionId, scene, roller!, key, costs, selves, holding.length ? holding : crits ? effects : effects.filter(e => !e.crit), label || effects[0]?.name || "", area?.id, hold, cast, joins) : undefined;
      if (held && effects.length) targeted = { ...targeted, held };
      const spent = takes ? await takes() : [];
      if (spent.length) targeted = { ...targeted, spent };
      if (!waits && !waiting(targeted)) targeted = await apply(seat.sessionId, scene, targeted, true, key, rules);
      const body = noDamage ? label || "—"
        : `${way === "hurt" ? "-" : "+"}${[result.expression, ...(second ? [second.expression] : []), ...more.map(m => m.expression)].join(" + ")}${critRoll ? ` (crit: ${critRoll.expression})` : ""}${label ? ` ${label}` : ""}`;
      const name = (await nameOf()) || "Someone";
      const paid = costs.map((c, i) => ({ ...c, n: c.each ? c.n : pays[i]!.n })).filter(c => c.n).map(c => ` · -${c.n} ${all.find(r => r.id === c.res)!.name}${c.each ? " ⟳" : ""}`).join("")
        + (spent.length ? ` · ${spentText(spent, system.actions.spending !== "count")}` : "");
      const m = await board.post(seat.sessionId, { author: key, name, kind: "roll", body: body + paid, result: { ...result, label, targeted }, mentions: [], ...(secret ? { private: true } : {}) });
      await inTurn(seat.sessionId, m.id, () => followUp(seat.sessionId, m));
      await acted?.();
      if (area && effects.length) drawings?.hold(seat.sessionId, scene, area.id, effects.filter(e => !e.crit).map(e => e.name), within ? tokens.map(t => t.id) : undefined);
      if (area && (later.length || raw.anyone === true)) drawings?.aim(seat.sessionId, scene, area.id, [...aimsOf(scene.drawings.find(d => d.id === area.id) ?? {}), { msg: m.id, wait: later.map(t => t.id), res, ...(crit ? { times } : {}),
        // anyone who comes in: not those it reached now, its roller, nor those in it that weren't picked
        ...(raw.anyone === true ? { but: [...new Set([...tokens.map(t => t.id), ...(roller ? [roller.id] : []), ...(Array.isArray(raw.spare) ? raw.spare.map((x: unknown) => textOf(x)).filter((x: string) => scene.tokens.has(x)) : [])])].filter(x => !laterIds.has(x)) } : {}) }]);
    },

    /**
     * A roll still waiting (for the master or for saves) rolled again by its roller or those who run the table: its attack and damage
     * dice anew, each target compared again; saves already rolled stay. Said on the roll (`again`), so everyone sees it.
     */
    async reroll(seat: Seat | null, raw: { id?: unknown }, pace: Pace) {
      if (!seat) throw forbidden("You're not at this table");
      const id = Number(raw.id), key = personKey(seat.who);
      return inTurn(seat.sessionId, id, async () => {
        const m: ChatMessage | null = Number.isSafeInteger(id) ? await repo.one(seat.sessionId, id) : null;
        const was = m?.result?.targeted;
        if (!m || !was) throw notFound("That roll isn't there");
        if (m.author !== key && !runsTable(seat.role)) throw forbidden("Only its roller or the master can roll it again");
        if (was.act) throw invalid("That save can't be rolled again");
        if (was.applied) throw invalid("It was applied already: only the master can undo it");
        const table = await scenes.table(seat.sessionId), scene = table.maps.find(s => s.id === was.map), system = table.system, rules = system.targets;
        if (!scene) throw notFound("That map is gone");
        const again = (text: string) => { const r = roll(text, true); if (r.goal) throw invalid("That's not damage or healing"); return r; };
        pace();
        const result = was.noDamage ? m.result! : again(m.result!.expression);
        const maxes = rules.rules.some(r => r.kind === "max");
        // (at the levels it had, better or worse: the same new dice for all its targets)
        const net = was.attack?.net ?? 0, levels = was.attack ? atLevels(was.attack.base ?? was.attack.expression, [net, ...was.hits.map(h => h.net ?? net)], system.rolls) : null;
        const attack = levels?.get(net) ?? null, crit = was.attack?.crit ?? null;
        const { all, of: ownOf } = await views.resourcesOf(seat.sessionId);
        const { defense, first } = attack && !was.vs ? defensesOf(rules, all, was.attack!.defense, attack.expression) : { defense: undefined, first: undefined };
        const threat = (r: Roll) => threatOf(r, crit, system.rolls, !!defense || r.goal?.op === "<=");
        const times = crit?.times ?? system.criticals.times;
        const outcomes = new Map<string, Pick<Hit, "outcome" | "times" | "chance" | "against" | "opposed">>();
        for (const h of was.hits) {
          const t = scene.tokens.get(h.token);
          if (!t || outcomes.has(h.token)) continue;
          if (!attack) { outcomes.set(h.token, {}); continue; }
          // an opposed roll: what its targets answered stays, compared to the new test
          if (was.vs) { const o = h.opposed; outcomes.set(h.token, o ? opposedHit({ ...was, attack: { ...was.attack!, expression: attack.expression, total: attack.total } }, o, rules.ties) : {}); continue; }
          // a reaction that raised its defense still counts
          const { value, against } = defense ? defenseValue(t, ownOf(t), defense, first, guardOf(t.effects, was.hits.find(x => x.token === h.token && x.react)?.react)) : { value: null };
          const swing = levels!.get(h.net ?? net)!, its = threat(swing);
          const got: Pick<Hit, "outcome" | "times" | "chance" | "against"> = { ...judge(swing, its.shown, its.threatened, times, value, !!defense, system), ...(against ? { against } : {}) };
          const o = got.outcome;
          // its miss chance, rolled again too
          const of = h.chance?.of, rolled = of && o !== "miss" ? 1 + crypto.randomInt(100) : 0;
          outcomes.set(h.token, of && rolled ? (rolled <= of ? { outcome: "miss", chance: { of, rolled } } : { ...got, chance: { of, rolled } }) : got);
        }
        const hits: Hit[] = was.hits.filter(h => outcomes.has(h.token)).map(h => {
          const { outcome: _o, times: _t, chance: _c, against: _a, armor: _r, react, opposed: _p, ...rest } = h, now = outcomes.get(h.token)!;
          // less damage is moot on a miss; a raised defense stays
          return { ...rest, ...now, ...(react && (react.does === "defense" || now.outcome !== "miss") ? { react } : {}) };
        });
        const critRoll = crit?.dice && !was.noDamage && hits.some(h => h.outcome === "crit") ? again(crit.dice) : null;
        const rerolled = (p: { expression: string; kind?: string; once?: true; only?: string[] }) => { const r = again(p.expression); return { expression: r.expression, total: r.total, ...diceOf(r), ...(maxes ? { max: Math.max(0, maxOf(r)) } : {}), ...(p.kind ? { kind: p.kind } : {}), ...(p.once ? { once: p.once } : {}), ...(p.only ? { only: p.only } : {}) }; };
        const { critical: _c, second: _s, more: _m, max: _x, ...plain } = was, { math: _q, ...swung } = was.attack ?? { expression: "", total: 0 };
        let targeted: Targeted = { ...plain, hits, amount: Math.max(0, result.total), again: (was.again ?? 0) + 1,
          ...(attack ? { attack: { ...swung, expression: attack.expression, total: attack.total, ...diceOf(attack), natural: threat(attack).threatened ? threat(attack).natural! : undefined,
            ...(was.attack!.others ? { others: was.attack!.others.flatMap(o => (levels!.has(o.net) ? [keptRoll(o.net, levels!.get(o.net)!, threat(levels!.get(o.net)!))] : [])) } : {}) } } : {}),
          ...(critRoll ? { critical: { expression: critRoll.expression, total: Math.max(0, critRoll.total), ...diceOf(critRoll), ...(maxes ? { max: Math.max(0, maxOf(critRoll)) } : {}) } } : {}),
          ...(maxes && !was.noDamage ? { max: Math.max(0, maxOf(result)) } : {}),
          ...(was.second ? { second: rerolled(was.second) } : {}), ...(was.more?.length ? { more: was.more.map(rerolled) } : {}) };
        if (targeted.attack && targeted.attack.natural === undefined) delete targeted.attack.natural;
        // its save: asked of those it reaches now that haven't answered; with none left, a roll that only waited for them goes on
        if (was.save) {
          const ask = [...new Set(hits.filter(h => h.outcome !== "miss" && !h.saved && !h.rolled).map(h => h.token))];
          targeted = { ...targeted, save: { ...was.save, ask } };
        }
        // its reactions: still asked of those it hits that hadn't answered, and of those it hits now and missed before
        if (was.reacting) {
          const before = new Set(was.hits.filter(h => h.outcome !== "miss").map(h => h.token));
          const ask = [...new Set(hits.filter(h => h.outcome !== "miss" && (was.reacting!.ask.includes(h.token) || !before.has(h.token))).map(h => h.token))];
          targeted = { ...targeted, reacting: { ...was.reacting, ask } };
        }
        if ((was.save || was.reacting) && auto(targeted) && !waiting(targeted)) targeted = await apply(seat.sessionId, scene, byHand(targeted), true, m.author, rules);
        const next: ChatMessage = { ...m, result: { ...result, label: m.result!.label, targeted } };
        await settled(seat.sessionId, next);
      });
    },

    /** A token a kept area's roll waited for came into it: the roll (each of a cast's steps) reaches it now, as it would have then. */
    async enter(seat: Seat | null, raw: { area?: unknown; token?: unknown }) {
      if (!seat) throw forbidden("You're not at this table");
      const scene = await scenes.at(seat), key = personKey(seat.who), id = textOf(raw.token);
      const d = scene.drawings.find(x => x.id === textOf(raw.area)), t = scene.tokens.get(id);
      const aims = d ? aimsOf(d) : [], here = aims.filter(a => awaits(a, id));
      if (!d || !t || !here.length) return;                                          // someone else told of it first
      if (d.owner !== key && !runsTable(seat.role) && !canEditToken(seat.role, key, t)) throw forbidden("That token isn't yours");
      drawings?.aim(seat.sessionId, scene, d.id, aims.map(a => ({ ...a, wait: a.wait.filter(x => x !== id), ...(a.but && !a.but.includes(id) ? { but: [...a.but, id] } : {}) })));
      for (const aim of here) await reach(seat, scene, t, aim);
    },

    /** An action with nothing to roll takes from its token's sheet (a potion, a wand's charge). */
    async spend(seat: Seat | null, raw: { token?: unknown; spend?: unknown }, pace: Pace, nameOf: () => Promise<string>) {
      if (!seat) throw forbidden("You're not at this table");
      const scene = await scenes.at(seat), t = scene.tokens.get(textOf(raw.token));
      if (!t || (!runsTable(seat.role) && !canEditToken(seat.role, personKey(seat.who), t))) throw invalid("Pick your token to pay for it");
      const takes = await cellsOf(seat, t, raw.spend, (await scenes.table(seat.sessionId)).system.actions.spending);
      if (!takes) return;
      pace();
      const spent = await takes();
      if (spent.some(s => s.took)) cells!.log(seat, nameOf, nameOfToken(t), spent);
    },

    /** Applies a waiting roll (`on`), or undoes an applied one. Those who run the table. */
    async set(seat: Seat | null, raw: { id?: unknown; on?: unknown }) {
      if (!seat) throw forbidden("You're not at this table");
      if (!runsTable(seat.role)) throw forbidden("Only the owner, an admin or the master can do that");
      const id = Number(raw.id);
      return inTurn(seat.sessionId, id, async () => {
        const m: ChatMessage | null = Number.isSafeInteger(id) ? await repo.one(seat.sessionId, id) : null;
        const t = m?.result?.targeted;
        if (!m || !t) throw notFound("That roll isn't there");
        const on = raw.on === true;
        if (t.void) throw invalid("What asked for that save was taken back");
        if (t.applied === on) return;
        const table = await scenes.table(seat.sessionId), scene = table.maps.find(s => s.id === t.map);
        if (!scene) throw notFound("That map is gone");
        let targeted = await apply(seat.sessionId, scene, byHand(t), on, m.author, table.system.targets);
        // ammo and charges go back to the sheet (and are taken again only if they did)
        if (cells && targeted.spent) targeted = { ...targeted, spent: await cells.carryCells(seat.sessionId, targeted.spent, on) };
        const next: ChatMessage = { ...m, result: { ...m.result!, targeted } };
        await settled(seat.sessionId, next);
      });
    },

    /** The target's controller (or those who run the table) spends its armor: the roll is taken back and put again one step lower. */
    async armor(seat: Seat | null, raw: { id?: unknown; token?: unknown }) {
      if (!seat) throw forbidden("You're not at this table");
      const id = Number(raw.id), token = textOf(raw.token);
      return inTurn(seat.sessionId, id, async () => {
        const m: ChatMessage | null = Number.isSafeInteger(id) ? await repo.one(seat.sessionId, id) : null;
        const t = m?.result?.targeted;
        if (!m || !t?.applied || !t.hits.some(h => h.token === token && h.armor === "can")) throw notFound("There's no armor to spend there");
        const table = await scenes.table(seat.sessionId), scene = table.maps.find(s => s.id === t.map), tk = scene?.tokens.get(token);
        if (!scene || !tk) throw notFound("That token is gone");
        if (!runsTable(seat.role) && !canEditToken(seat.role, personKey(seat.who), tk)) throw forbidden("That token isn't yours");
        const back = await apply(seat.sessionId, scene, t, false, m.author, table.system.targets);
        const asked = { ...back, hits: back.hits.map(h => (h.token === token ? { ...h, armor: "used" as const } : h)) };
        const next: ChatMessage = { ...m, result: { ...m.result!, targeted: await apply(seat.sessionId, scene, asked, true, m.author, table.system.targets) } };
        await settled(seat.sessionId, next);
      });
    },

    /**
     * The target's controller (or those who run the table) uses a sheet entry's reaction to being hit: its damage halved or cut
     * (Durão), the cost paid once the roll is applied; or its defense raised (Armadura arcana), paid now and the attack compared
     * again, lasting this attack or until its next turn (System -> Rolls). Used again: taken off. An applied roll is taken back
     * and put again.
     */
    async react(seat: Seat | null, raw: { id?: unknown; token?: unknown; name?: unknown; does?: unknown; n?: unknown; costs?: unknown }) {
      if (!seat) throw forbidden("You're not at this table");
      const id = Number(raw.id), token = textOf(raw.token), name = nameLine(raw.name, LIMITS.effectName);
      const does = REACT_DOES.find(x => x === raw.does);
      if (!name || !does) throw invalid("That's not a reaction");
      return inTurn(seat.sessionId, id, async () => {
        const m: ChatMessage | null = Number.isSafeInteger(id) ? await repo.one(seat.sessionId, id) : null;
        const t = m?.result?.targeted;
        if (!m || !t || t.way !== "hurt" || !t.hits.some(h => h.token === token && (h.outcome !== "miss" || h.react))) throw notFound("That roll doesn't hit that token");
        const table = await scenes.table(seat.sessionId), scene = table.maps.find(s => s.id === t.map), tk = scene?.tokens.get(token);
        if (!scene || !tk) throw notFound("That token is gone");
        const key = personKey(seat.who);
        if (!runsTable(seat.role) && !canEditToken(seat.role, key, tk)) throw forbidden("That token isn't yours");
        const was = t.hits.find(h => h.token === token && h.react)?.react;
        if (was && was.name.toLowerCase() !== name.toLowerCase()) throw invalid(`It used ${was.name} already`);
        const system = table.system, rules = system.targets, { all, of: ownOf } = await views.resourcesOf(seat.sessionId);
        const { defense, first } = t.attack && !t.vs ? defensesOf(rules, all, t.attack.defense, t.attack.expression) : { defense: undefined, first: undefined };
        const guarding = (was ?? { does }).does === "defense";
        if (guarding && (!t.attack || !defense || t.vs)) throw invalid("That roll has no attack to raise a defense against");
        let react: HitReact | undefined;
        if (!was) {
          const asked = costsOf(raw.costs, ownOf(tk)).map(({ res, n }) => ({ res, n })), pays = costsWithin(asked, tk.res);
          const costs = pays.filter(c => c.n);                    // what's given back if it's taken off
          if (!runsTable(seat.role) && pays.some((c, i) => c.n < asked[i]!.n)) throw invalid("Your token hasn't enough to pay for it");
          const n = does !== "half" ? Math.round(clampNumber(raw.n, 0, 9999, 0)) : undefined;
          react = { name, does, ...(n !== undefined ? { n } : {}), ...(costs.length ? { costs } : {}) };
        }
        // a raised defense: paid (or given back) now, and an effect that keeps it until its next turn, if the table says so
        if (guarding) {
          const r = (react ?? was)!, sign = react ? -1 : 1, res = { ...tk.res };
          for (const c of r.costs ?? []) { const v = res[c.res]; if (v) res[c.res] = { ...v, v: valueOf(v) + sign * c.n }; }
          let effects = tk.effects ?? [];
          if (was?.effect) effects = effects.filter(e => e.id !== was.effect);
          if (react && rules.guardLasts === "turn" && effects.length < LIMITS.effects) {
            const e: Effect = { id: crypto.randomUUID(), name, turns: 1, by: key, guard: react.n ?? 0, ...(scene.fight.turn === tk.id ? { fresh: true } : {}) };
            effects = [...effects, e];
            react = { ...react, effect: e.id };
          }
          await change(seat.sessionId, scene, tk, { res, effects }, sheetChange(tk.res, res, all));
        }
        // compared again with it (or without it): a hit may miss now, a critical be a hit
        const judged = (h: Hit): Pick<Hit, "outcome" | "times" | "chance"> => {
          const { outcome, times, chance } = h, same = { ...(outcome ? { outcome } : {}), ...(times ? { times } : {}), ...(chance ? { chance } : {}) };
          if (!guarding || !t.attack || !defense || (chance && chance.rolled <= chance.of)) return same;
          const { value } = defenseValue(tk, ownOf(tk), defense, first, guardOf(tk.effects, react));
          const swing = attackFor(t.attack, h), shown = naturalOf({ parts: swing.parts } as Roll, system.rolls);
          const o = judge(swing, shown, swing.natural !== undefined, t.attack.crit?.times ?? system.criticals.times, value, true, system);
          return { ...o, ...(chance ? { chance } : {}) };
        };
        const withIt = (x: Targeted): Targeted => ({ ...x, hits: x.hits.map(h => {
          if (h.token !== token) return h;
          const { react: _r, outcome: _o, times: _t, chance: _c, ...rest } = h;
          return { ...rest, ...judged(h), ...(react ? { react } : {}) };
        }) });
        let targeted = t.applied ? await apply(seat.sessionId, scene, withIt(await apply(seat.sessionId, scene, t, false, m.author, rules)), true, m.author, rules) : withIt(t);
        // a waiting roll's save: not asked of a token it misses now; asked again if it hits again
        if (guarding && !t.applied && targeted.save) {
          const mine = targeted.hits.filter(h => h.token === token), hit = mine.some(h => h.outcome !== "miss"), answered = mine.some(h => h.saved || h.rolled);
          const ask = [...targeted.save.ask.filter(k => k !== token), ...(hit && !answered ? [token] : [])];
          targeted = { ...targeted, save: { ...targeted.save, ask } };
        }
        // it answered: a waiting roll goes on once none is left
        if (!t.applied) {
          if (targeted.reacting) targeted = { ...targeted, reacting: { ...targeted.reacting, ask: targeted.reacting.ask.filter(k => k !== token) } };
          if (auto(targeted) && !waiting(targeted)) targeted = await apply(seat.sessionId, scene, byHand(targeted), true, m.author, rules);
        }
        const next: ChatMessage = { ...m, result: { ...m.result!, targeted } };
        await settled(seat.sessionId, next);
      });
    },

    /** A hit target takes the damage without a reaction (its controller, or those who run the table): a waiting roll goes on once none is left. */
    async take(seat: Seat | null, raw: { id?: unknown; token?: unknown }) {
      if (!seat) throw forbidden("You're not at this table");
      const id = Number(raw.id), token = textOf(raw.token);
      return inTurn(seat.sessionId, id, async () => {
        const m: ChatMessage | null = Number.isSafeInteger(id) ? await repo.one(seat.sessionId, id) : null;
        const t = m?.result?.targeted;
        if (!m || !t?.reacting?.ask.includes(token)) return;                       // answered already
        const table = await scenes.table(seat.sessionId), scene = table.maps.find(s => s.id === t.map), tk = scene?.tokens.get(token);
        if (!scene || !tk) throw notFound("That token is gone");
        if (!runsTable(seat.role) && !canEditToken(seat.role, personKey(seat.who), tk)) throw forbidden("That token isn't yours");
        let targeted: Targeted = { ...t, reacting: { ...t.reacting, ask: t.reacting.ask.filter(k => k !== token) } };
        if (!t.applied && auto(targeted) && !waiting(targeted)) targeted = await apply(seat.sessionId, scene, byHand(targeted), true, m.author, table.system.targets);
        const next: ChatMessage = { ...m, result: { ...m.result!, targeted } };
        await settled(seat.sessionId, next);
      });
    },

    /** Those who run the table mark a target as having made its saving throw (or not): an applied roll is taken back and put again. */
    async saved(seat: Seat | null, raw: { id?: unknown; token?: unknown; saved?: unknown }) {
      if (!seat) throw forbidden("You're not at this table");
      if (!runsTable(seat.role)) throw forbidden("Only the owner, an admin or the master can do that");
      const id = Number(raw.id), token = textOf(raw.token), yes = raw.saved === true;
      return inTurn(seat.sessionId, id, async () => {
        const m: ChatMessage | null = Number.isSafeInteger(id) ? await repo.one(seat.sessionId, id) : null;
        const t = m?.result?.targeted;
        if (!m || !t || !t.hits.some(h => h.token === token)) throw notFound("That roll isn't there");
        if (t.void) throw invalid("What asked for that save was taken back");
        const asked = !!t.save?.ask.includes(token);
        if (!asked && t.hits.filter(h => h.token === token).every(h => !!h.saved === yes)) return;
        // marked by hand: an answer it waited for
        await settle(seat.sessionId, m, t, token, h => {
          const { saved: _s, degree: _d, ...rest } = h;
          return yes ? { ...rest, saved: true as const } : rest;
        });
      });
    },

    /** A target's saving throw for a roll that asks it, rolled here: its controller's, or one those who run the table roll for it. */
    async answer(seat: Seat | null, raw: { id?: unknown; token?: unknown; dice?: unknown }, pace: Pace) {
      if (!seat) throw forbidden("You're not at this table");
      const id = Number(raw.id), token = textOf(raw.token), text = textOf(raw.dice).trim().slice(0, LIMITS.chatText);
      return inTurn(seat.sessionId, id, async () => {
        const m: ChatMessage | null = Number.isSafeInteger(id) ? await repo.one(seat.sessionId, id) : null;
        const t = m?.result?.targeted;
        if (!m || !t?.save?.ask.includes(token)) throw notFound("That save isn't asked for anymore");
        const tk = (await scenes.table(seat.sessionId)).maps.find(s => s.id === t.map)?.tokens.get(token);
        if (!tk) throw notFound("That token is gone");
        if (!runsTable(seat.role) && !canEditToken(seat.role, personKey(seat.who), tk)) throw forbidden("That token isn't yours");
        const { system } = await scenes.table(seat.sessionId), r = rollTest(system.rolls, text);
        pace();
        const made = saveMade(r, t.save.dc), rolled = { total: r.total, expression: r.expression, ...diceOf(r) };
        // how far it passed or failed (System -> Rolls); a trigger's own save only passes or fails
        const degree = t.act ? undefined : degreeOf(system.targets.degrees, made, saveMargin(r, t.save.dc));
        await settle(seat.sessionId, m, t, token, h => {
          const { saved: _s, degree: _d, ...rest } = h;
          return { ...rest, rolled, ...(made ? { saved: true as const } : {}), ...(degree ? { degree } : {}) };
        });
      });
    },

    /** A target's roll against an opposed roll (a maneuver), rolled here: its controller's, or one those who run the table roll for it. */
    async oppose(seat: Seat | null, raw: { id?: unknown; token?: unknown; dice?: unknown; name?: unknown }, pace: Pace) {
      if (!seat) throw forbidden("You're not at this table");
      const id = Number(raw.id), token = textOf(raw.token), text = textOf(raw.dice).trim().slice(0, LIMITS.chatText), name = nameLine(raw.name, 40);
      return inTurn(seat.sessionId, id, async () => {
        const m: ChatMessage | null = Number.isSafeInteger(id) ? await repo.one(seat.sessionId, id) : null;
        const t = m?.result?.targeted;
        if (!m || !t?.attack || !t.vs?.ask.includes(token)) throw notFound("That roll isn't asked of it anymore");
        const table = await scenes.table(seat.sessionId), tk = table.maps.find(s => s.id === t.map)?.tokens.get(token);
        if (!tk) throw notFound("That token is gone");
        if (!runsTable(seat.role) && !canEditToken(seat.role, personKey(seat.who), tk)) throw forbidden("That token isn't yours");
        const r = rollTest(table.system.rolls, text);
        // answered as it was rolled: dice and numbers, a pool, or under a number
        if (goalIn(r.expression)?.op !== goalIn(t.attack.expression)?.op) throw invalid("Roll it the way the test was rolled");
        pace();
        const got = opposedHit(t, { expression: r.expression, total: r.total, ...diceOf(r), ...(name ? { name } : {}) }, table.system.targets.ties);
        await settle(seat.sessionId, m, t, token, h => {
          const { outcome: _o, times: _t, opposed: _p, ...rest } = h;
          return { ...rest, ...got };
        });
      });
    },
  };
}
export type TargetService = ReturnType<typeof createTargetService>;

type DicePart = Extract<RollPart, { kind: "dice" }>;
/** What the table's main dice showed in an attack (not in a pool); null: they aren't in it. */
export function naturalOf(r: Roll, rolls: Rolls): number | null {
  if (rolls.way === "pool") return null;
  const kept = (p: DicePart) => p.rolls.filter(x => x.kept);
  const main = r.parts.find((p): p is DicePart => p.kind === "dice" && p.sides === rolls.die && kept(p).length === rolls.count);
  return main ? main.subtotal : null;
}
/** What the main dice showed may settle it whatever the defense (System → Rolls → Criticals): the worst a miss, the best a hit. */
export function natural20(o: Outcome, shown: number | null, { rolls, criticals: c }: Pick<System, "rolls" | "criticals">): Outcome {
  if (shown === null) return o;
  if (c.missOn1 && shown === worstOf(rolls)) return "miss";
  return c.hitOnBest && o === "miss" && shown === bestOf(rolls) ? "hit" : o;
}
/** The critical a roll asks for, kept within what the main dice can show; null: none asked. */
function critAsked(raw: unknown, rolls: Rolls, kinds: string[]): { threat: number; times: number; dice?: string; type?: string } | null {
  const c = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : null;
  if (!c || rolls.way === "pool") return null;
  const [low, high] = threats(rolls), dice = textOf(c.dice).trim().replace(/^[+-]\s*/, "").slice(0, LIMITS.chatText);
  const type = kinds.find(x => x.toLowerCase() === textOf(c.type).trim().toLowerCase());
  return { threat: Math.round(clampNumber(c.threat, low, high, high)), times: Math.round(clampNumber(c.times, 1, 10, 2)), ...(dice ? { dice } : {}), ...(type ? { type } : {}) };
}
