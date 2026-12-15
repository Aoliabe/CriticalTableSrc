// targets.service.ts — a roll that changes tokens (damage or healing), rolled here like any other. The targets must be tokens the
// roller sees, the resources ones the master made targetable. A player's roll on tokens they can't edit waits for the master when
// the table says so (System -> Rolls). Those who run the table apply a waiting one, or undo one, from its chat message.
import crypto from "crypto";
import {
  FACTORS, LIMITS, cleanCost, pinnedPicks, threats, SAVE_FACTOR, turnsOnSave, marksOf, spread, kindOf, armorCut, MAX_TARGETS, afterHit, outcomeOf, ruled, ruledStack, rulesFor, canAddEffects, canEditToken, clampNumber, personKey, turnsOf, runsTable, seesHidden, unseen,
  cleanVars, formulasOf, refsOf, type TableEffect, type ChatMessage, type Effect, type Roll, type RollPart, type Rolls, type TargetRules, type Hit, type Resource, type RollEffect, type Targeted, type Token, type TokenPatch, type TurnUse,
  isUntil, putOn, putWith, takeOff, takeSpent, missOf, damageParts, MAX_DAMAGE_PARTS, MAX_COSTS, isArea, sheetChange, type SheetChange,
  bestOf, worstOf, type Outcome, type System,
} from "@criticaltable/shared";
import { nameLine, textOf } from "../../core/clean";
import { forbidden, invalid, notFound } from "../../core/errors";
import type { Pace } from "../../core/pace";
import type { Seat } from "../../core/socket";
import type { Scene, SceneStore } from "../scene/scene.store";
import type { SightService } from "../scene/sight.service";
import type { TokenViews } from "../tokens/tokens.view";
import type { ChatRepository } from "./chat.repository";
import type { Board } from "./chat.service";
import type { DrawingService } from "../drawings/drawings.service";
import { roll } from "./dice";

export type TargetNeeds = {
  scenes: SceneStore;
  sight: Pick<SightService, "sees" | "lit">;
  views: Pick<TokenViews, "tell">;
  board: Board;
  repo: ChatRepository;
  resources(sessionId: string): Promise<Resource[]>;
  /** the role of a token's owner, to tell players' tokens from the rest */
  roleOf(sessionId: string, owner: string): Promise<string | null>;
  /** kept areas: the tokens a roll waits for in them */
  drawings?: Pick<DrawingService, "aim" | "hold">;
  /** the roll costs the roller's token what the roller picked (an action, by default; a reaction out of its turn): throws when it may not; call what it returns once rolled */
  turn?(seat: Seat, scene: Scene, t: Token, use: TurnUse): Promise<() => Promise<void>>;
};

const MAX_EFFECTS = 5;
const nameOfToken = (t: Token) => t.name.trim() || "Token";
/** The most these dice could give: each kept die at its highest, each one taken away at its lowest. */
const maxOf = (r: Roll) => r.parts.reduce((n, p) => {
  if (p.kind === "number") return n + p.sign * p.value;
  const kept = p.keep ? Number(p.keep.replace(/\D/g, "")) || p.count : p.count, top = p.fate ? 1 : p.sides, low = p.fate ? -1 : 1;
  return n + (p.sign > 0 ? kept * top : -kept * low);
}, 0);
const valueOf = (r: { v: number | null; m: number | null } | undefined) => r?.v ?? r?.m ?? 0;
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
/** How much of each resource (by id, as tokens keep them). */
const sums = (costs: Cost[]) => costs.reduce((m, c) => m.set(String(c.res), (m.get(String(c.res)) ?? 0) + c.n), new Map<string, number>());

export function createTargetService({ scenes, sight, views, board, repo, resources, roleOf, drawings, turn }: TargetNeeds) {
  /** `sheet`: what of it goes into the token's character sheet too. */
  async function change(sessionId: string, scene: Scene, t: Token, patch: TokenPatch, sheet?: SheetChange) {
    const relight = patch.effects ? await sight.lit(sessionId, scene, t, patch.effects) : null;      // a torch came or went
    Object.assign(t, patch);
    scenes.saveSoon(sessionId, scene);
    await views.tell(sessionId, scene.id, t, patch, sheet, sheet ? await resources(sessionId) : []);
    await relight?.();
  }

  /**
   * The roller's token pays for the roll; what it pays each turn keeps an upkeep effect on it (as long as the roll's effects, or the
   * kept area). The roll's trade-offs go on it too, for as long. Undoing the roll gives none of it back.
   */
  async function pay(sessionId: string, scene: Scene, t: Token, by: string, costs: Cost[], selves: TableEffect[], effects: RollEffect[], what: string, area?: string) {
    const all = await resources(sessionId), book = (await scenes.table(sessionId)).system.effects;
    const find = (n: string) => book.find(x => x.name.toLowerCase() === n.toLowerCase());
    let b = { res: { ...t.res }, effects: [...(t.effects ?? [])] };
    for (const [id, n] of sums(costs)) b.res[id] = { ...b.res[id]!, v: valueOf(b.res[id]) - n };
    const counted = effects.map(e => e.turns).filter((n): n is number => typeof n === "number");
    const turns = area || !counted.length || counted.length < effects.length ? null : Math.max(...counted);
    const mine = scene.fight.turn === t.id ? { fresh: true } : {}, linked = area ? { area } : {};
    const once = sheetChange(t.res, b.res, all), upkeep = sums(costs.filter(c => c.each));
    if (upkeep.size && b.effects.length < LIMITS.effects) {
      const e: Effect = { id: crypto.randomUUID(), name: `⟳ ${what || "…"}`.slice(0, LIMITS.effectName), turns, by, upkeep: Object.fromEntries(upkeep), ...linked, ...mine };
      b = putOn(b, e, undefined, all);
    }
    for (const made of selves) {
      if (b.effects.length >= LIMITS.effects) break;
      const until = !area && isUntil(made.duration) ? made.duration : undefined;
      const e: Effect = { id: crypto.randomUUID(), name: made.name, turns: until ? null : turns, by, ...(until ? { until } : {}), ...linked, ...mine };
      b = putWith(b, e, find, all, () => crypto.randomUUID(), once, LIMITS.effects);
    }
    await change(sessionId, scene, t, { res: b.res, effects: b.effects }, once);
  }

  /** Puts the roll on its tokens (`on`), or takes it back: the deltas and the effects it placed. */
  async function apply(sessionId: string, scene: Scene, t: Targeted, on: boolean, by: string, rules: TargetRules): Promise<Targeted> {
    const hits: Hit[] = [], placed: { token: string; id: string }[] = [];
    const touched = new Map<string, { res: Token["res"]; effects: Effect[] }>();
    const draft = (token: Token) => {
      let d = touched.get(token.id);
      if (!d) touched.set(token.id, d = { res: { ...token.res }, effects: [...(token.effects ?? [])] });
      return d;
    };
    const all = await resources(sessionId), book = (await scenes.table(sessionId)).system.effects;
    // an effect's stacking group: of the rules effects of one group give, only the biggest of each kind counts
    const groupOf = (name: string) => book.find(e => e.name.toLowerCase() === name.toLowerCase())?.group;
    // what goes into the sheets: the hits (and armor slots), an effect's once-only heals; not what effects give while they last
    const sheets = new Map<string, SheetChange>();
    const snap = () => { for (const [id, d] of touched) sheets.set(id, sheetChange(scene.tokens.get(id)!.res, d.res, all)); };
    const named = (name: string) => all.find(r => r.name.toLowerCase() === name.toLowerCase());
    const soakAt = (h: Hit) => rules.soak.findIndex(n => n.toLowerCase() === h.resName.toLowerCase());
    const amounts = new Map<Hit, number>();             // what each hit takes, once its token's share went through the order
    const armor = on && rules.armor ? named(rules.armor) : undefined, armored: string[] = [], armorOf = new Map<string, Hit["armor"]>();
    if (on) {
      for (const id of new Set(t.hits.map(h => h.token))) {
        const token = scene.tokens.get(id), mine = t.hits.filter(h => h.token === id && h.outcome !== "miss");
        if (!token || !mine.length) continue;
        const h = mine[0]!, rest = (h.factor ?? 1) * (h.saved ? SAVE_FACTOR[rules.save] : 1), by = (h.times ?? 1) * rest;
        // a critical with its own damage: that, not multiplied, stands for the first part
        const critical = h.outcome === "crit" && t.critical ? t.critical : null;
        const look = (n: string) => { const r = named(n); const v = r && token.res[r.id]; return v ? v.v ?? v.m : null; };
        const kindsOf = (kinds: string[]) => rulesFor(rules.rules, token.effects, kinds, look, groupOf);
        const part = (amount: number, max: number | undefined, kinds: string[], k = by) =>
          ruled(Math.floor(amount * k), max === undefined ? undefined : Math.floor(max * k), t.way, kindsOf(kinds), rules.order);
        const scaled = (amount: number, max: number | undefined, kinds: string[], k = by) =>
          ({ amount: Math.floor(amount * k), ...(max === undefined ? {} : { max: Math.floor(max * k) }), rules: kindsOf(kinds) });
        // damage in parts (types and elements rolled apart): attacks of their own (each its own reductions, armor and marks),
        // or one whose flat reductions count once
        const parts = damageParts(critical ? { ...t, amount: critical.total, max: critical.max } : t), kOf = (i: number) => (critical && i === 0 ? rest : by);
        const pieces = parts.length === 1 ? [part(parts[0]!.amount, parts[0]!.max, parts[0]!.kinds, kOf(0))]
          : t.apart ? parts.map((p, i) => part(p.amount, p.max, p.kinds, kOf(i)))
          : [ruledStack(parts.map((p, i) => scaled(p.amount, p.max, p.kinds, kOf(i))), t.way, rules.order)];
        let share = pieces.reduce((n, p) => n + p, 0);
        if (t.way === "hurt") {
          const marked = (n: number, drop = 0) => (rules.marks.steps.length ? marksOf(n, rules.marks, look, drop) : n);
          const does = rules.armorDoes, plain = pieces.reduce((n, p) => n + marked(p), 0);
          const lower = pieces.reduce((n, p) => n + (does === "off" ? marked(p) : does === "step" ? marked(p, 1) : marked(armorCut(p, does, rules.armorBy, look))), 0);
          share = plain;
          if (lower < plain && !rules.armor) share = lower;                          // nothing to spend: always on
          else if (lower < plain && armor) {
            const slots = draft(token).res[armor.id], left = slots ? slots.v ?? slots.m ?? 0 : 0;
            const asked = mine.some(x => x.armor === "used"), way = kindOf(token, await roleOf(sessionId, token.owner)) === "pc" ? rules.armorPc : rules.armorNpc;
            if (left > 0 && (asked || way === "auto")) {
              share = lower; armored.push(id); armorOf.set(id, "used");
              draft(token).res[armor.id] = { ...slots!, v: left - 1 };
            } else if (left > 0) armorOf.set(id, "can");
          }
        }
        const ordered = mine.filter(x => soakAt(x) >= 0).sort((a, b) => soakAt(a) - soakAt(b));
        for (const x of mine) if (soakAt(x) < 0) amounts.set(x, share);
        spread(share, t.way, ordered.map(x => token.res[x.res]?.v ?? token.res[x.res]?.m ?? null)).forEach((n, i) => amounts.set(ordered[i]!, n));
      }
    }
    for (const h of t.hits) {
      const token = scene.tokens.get(h.token);
      if (!token) { hits.push({ ...h, delta: 0 }); continue; }
      const d = draft(token), now = d.res[h.res];
      if (on && h.outcome === "miss") { hits.push({ ...h, delta: 0 }); continue; }
      if (on) {
        const next = afterHit(now, t.way, amounts.get(h) ?? 0), { armor: _a, ...plain } = h, a = armorOf.get(h.token);
        if (next) d.res[h.res] = next;
        hits.push({ ...plain, ...(a ? { armor: a } : {}), delta: next ? (next.v ?? 0) - valueOf(now) : 0 });
      } else {
        if (now && h.delta) d.res[h.res] = { ...now, v: valueOf(now) - h.delta };
        hits.push({ ...h, delta: 0 });
      }
    }
    if (on) {
      snap();
      for (const id of new Set(t.hits.filter(h => h.outcome !== "miss").map(h => h.token))) {
        const token = scene.tokens.get(id), saved = t.hits.some(h => h.token === id && h.saved);
        if (!token) continue;
        // a target that saved gets the effect's own "on a save" effect, or the effect as the table says (System -> Rolls)
        const put = (t.effects ?? []).flatMap(e => !saved ? [e] : e.onSave ? [{ ...e.onSave, vars: e.vars }] : rules.saveEffects === "none" ? [] : [{ ...e, turns: turnsOnSave(e.turns, rules.saveEffects) ?? null }]);
        if (!put.length) continue;
        const d = draft(token), once = sheets.get(id) ?? {};
        sheets.set(id, once);
        for (const e of put) {
          const others = d.effects.filter(x => x.name.toLowerCase() !== e.name.toLowerCase());
          if (others.length >= LIMITS.effects) continue;
          // the master's effect of that name: until the fight ends or the token leaves, and the resources it changes
          const made = book.find(x => x.name.toLowerCase() === e.name.toLowerCase()), lasts = made?.duration, until = isUntil(lasts) ? lasts : undefined;
          const effect: Effect = { id: crypto.randomUUID(), name: e.name, turns: until ? null : e.turns, by, ...(until ? { until } : {}), ...(e.vars ? { vars: e.vars } : {}), ...(t.within ? { within: t.within } : {}) };
          // it may turn into another (on repeat), and bring others along; undoing the roll takes it off, and they go with it
          const b = putWith(d, effect, n => book.find(x => x.name.toLowerCase() === n.toLowerCase()), all, () => crypto.randomUUID(), once, LIMITS.effects);
          d.res = b.res; d.effects = b.effects;
          placed.push({ token: id, id: b.put[0]!.id });
        }
      }
    } else {
      const back = rules.armor ? named(rules.armor) : undefined;
      for (const id of back ? t.armored ?? [] : []) {
        const token = scene.tokens.get(id), d = token && draft(token), v = d?.res[back!.id];
        if (d && v) d.res[back!.id] = { ...v, v: (v.v ?? v.m ?? 0) + 1 };
      }
      snap();
      for (const p of t.placed ?? []) {
        const token = scene.tokens.get(p.token);
        if (token) { const d = draft(token), off = takeOff(d, e => e.id === p.id, all); d.res = off.res; d.effects = off.effects; }
      }
    }
    // shields whose bars the damage emptied end
    for (const d of touched.values()) { const off = takeSpent(d, all); d.res = off.res; d.effects = off.effects; }
    for (const [id, d] of touched) await change(sessionId, scene, scene.tokens.get(id)!, d, sheets.get(id));
    const { placed: _old, armored: _was, ...rest } = t;
    return { ...rest, hits, applied: on, ...(placed.length ? { placed } : {}), ...(armored.length ? { armored } : {}) };
  }

  return {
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
      if (!tokens.length && !later.length) throw notFound("Pick a target first");
      const all = await resources(seat.sessionId);
      // what it costs the roller's token, now (and each of its turns while it lasts)
      const roller = scene.tokens.get(textOf(raw.roller));
      const mayPay = !!roller && (runsTable(seat.role) || canEditToken(seat.role, key, roller));
      const costs = costsOf(raw.costs, all);
      if (costs.length && !mayPay) throw invalid("Pick your token to pay for it");
      for (const [id, n] of sums(costs)) if (valueOf(roller!.res[id]) < n) throw invalid("Your token hasn't enough to pay for it");
      const usable = new Map(all.filter(r => r.target).map(r => [r.id, r]));
      const res = [...new Set((Array.isArray(raw.resources) ? raw.resources : []).map(Number))].filter(id => usable.has(id));
      if (!res.length) throw invalid("Pick a resource it changes");
      const effects: RollEffect[] = [], selves: TableEffect[] = [];
      if (Array.isArray(raw.effects) && raw.effects.length) {
        if (!canAddEffects(seat.role)) throw forbidden("You can't do that at this table");
        const { system } = await scenes.table(seat.sessionId);
        const master = (name: string) => system.effects.find(x => x.name.toLowerCase() === name.toLowerCase());
        const turnsFor = (raw: unknown) => turnsOf(raw, dice => roll(dice).total);
        for (const e of raw.effects.slice(0, MAX_EFFECTS)) {
          const name = nameLine(e?.name, LIMITS.effectName), made = name ? master(name) : undefined;
          // the master's effect: its save roll, and what's left on a save (lasting its own duration)
          const left = made?.save && made.onSave ? made.onSave : "", leftMade = left ? master(left) : undefined;
          // the caster's values its formulas ask for (the roller's browser reads them off the sheet): kept as they are now
          const vars = cleanVars(raw.vars, [made, leftMade].flatMap(m => formulasOf(m)).flatMap(refsOf));
          if (name) effects.push({ name, turns: turnsFor(e?.turns), ...(made?.save ? { save: made.save } : {}),
            ...(left ? { onSave: { name: leftMade?.name ?? left, turns: turnsFor(leftMade?.duration) } } : {}), ...(vars ? { vars } : {}) });
          // what it puts on the caster too (a trade-off)
          const self = made?.self ? master(made.self) : undefined;
          if (name && self && !selves.includes(self)) selves.push(self);
        }
      }
      const acted = mayPay && turn ? await turn(seat, scene, roller!, cleanCost(raw.cost)) : null;
      pace();
      const { system } = await scenes.table(seat.sessionId);
      // an attack, against each target's defense (System -> Rolls): damage goes only to those it hits
      const rules = system.targets, attackText = way === "hurt" ? textOf(raw.attack).trim() : "";
      const defense = rules.defense && attackText ? all.find(r => r.name.toLowerCase() === rules.defense.toLowerCase()) : undefined;
      // rolled and shown even with no defense to beat: everyone sees its dice
      const attack = attackText ? roll(attackText) : null;
      if (attack?.goal) throw invalid("An attack is dice and numbers, without a target number");
      // the attack's own critical (the pop-up fills it from the system, or the sheet's attack): its main dice, and how much it multiplies
      const crit = attack ? critAsked(raw.crit, system.rolls) : null, shown = attack ? naturalOf(attack, system.rolls) : null, natural = crit && defense ? shown : null;
      const threatened = natural !== null && crit !== null && (system.rolls.way === "under" ? natural <= crit.threat : natural >= crit.threat);
      const times = crit?.times ?? system.criticals.times;
      // a miss chance (its effects: Blinded, Concealed): rolled once per target the attack would hit; the biggest of the roller's and the target's counts
      const missBy = attack && roller ? missOf(roller.effects, system.effects, "by") : 0;
      const outcome = (t: Token): Pick<Hit, "outcome" | "times" | "chance"> => {
        if (!attack) return {};
        const def = defense ? t.res[defense.id] : undefined, value = def?.v ?? def?.m;
        // a natural 1 misses even a token with no defense
        const o = natural20(!defense || value == null ? "hit" : outcomeOf(attack.total, value, rules.beats, rules.margin), shown, system);
        const was: Pick<Hit, "outcome" | "times"> = o === "crit" || (o === "hit" && threatened) ? { outcome: "crit", times } : defense || o === "miss" ? { outcome: o } : {};
        const of = Math.max(missBy, missOf(t.effects, system.effects, "at"));
        if (!of || o === "miss") return was;
        const rolled = 1 + crypto.randomInt(100);
        return rolled <= of ? { outcome: "miss", chance: { of, rolled } } : { ...was, chance: { of, rolled } };
      };
      const factors: Record<string, unknown> = raw.factors && typeof raw.factors === "object" ? raw.factors : {};
      const factorOf = (t: Token) => { const f = Number(factors[t.id]); return (FACTORS as readonly number[]).includes(f) && f !== 1 ? { factor: f } : {}; };
      const named = (list: string[], v: unknown) => (way === "hurt" ? list.find(x => x.toLowerCase() === textOf(v).trim().toLowerCase()) ?? "" : "");
      const type = noDamage ? "" : named(rules.types, raw.type), element = noDamage ? "" : named(rules.elements, raw.element);
      // attack tags (melee, magic…): each one the master named, once; and the picks of the lists pinned to the pop-up (System -> Actions)
      const tags = noDamage ? [] : [...rules.tags, ...pinnedPicks(system.actions).filter(x => !rules.tags.some(y => y.toLowerCase() === x.toLowerCase()))].filter(x => (Array.isArray(raw.tags) ? raw.tags : []).some((v: unknown) => textOf(v).trim().toLowerCase() === x.toLowerCase()));
      const secondText = way === "hurt" && !noDamage ? textOf(raw.second).trim().replace(/^[+-]\s*/, "") : "", second = secondText ? roll(secondText, true) : null;
      if (second?.goal) throw invalid("That's not damage or healing");
      // more damage parts, each with its damage type or element
      const maxes = rules.rules.some(r => r.kind === "max");
      const more = (way === "hurt" && !noDamage && Array.isArray(raw.more) ? raw.more : []).slice(0, MAX_DAMAGE_PARTS - 1 - (second ? 1 : 0)).flatMap((m: any) => {
        const text = textOf(m?.dice).trim().replace(/^[+-]\s*/, "");
        if (!text) return [];
        const r = roll(text, true), kind = named([...rules.types, ...rules.elements], m?.kind);
        if (r.goal) throw invalid("That's not damage or healing");
        return [{ expression: r.expression, total: r.total, ...(maxes ? { max: Math.max(0, maxOf(r)) } : {}), ...(kind ? { kind } : {}) }];
      });
      const saved = new Set((Array.isArray(raw.saved) ? raw.saved : []).map((x: unknown) => textOf(x)));
      const outcomes = new Map(tokens.map(t => [t.id, outcome(t)]));
      // the critical's own damage (the pop-up fills it by the system's rule): rolled once, only when some target took a critical;
      // it stands for the first part on those targets, not multiplied
      const critRoll = crit?.dice && !noDamage && [...outcomes.values()].some(o => o.outcome === "crit") ? roll(crit.dice, true) : null;
      if (critRoll?.goal) throw invalid("That's not damage or healing");
      const hits: Hit[] = tokens.flatMap(t => res.map(r => ({ token: t.id, name: nameOfToken(t), res: r, resName: usable.get(r)!.name, ...outcomes.get(t.id), ...factorOf(t), ...(saved.has(t.id) ? { saved: true as const } : {}), ...(unseen(t) ? { hidden: true as const } : {}) })));
      // "only inside the area": its effects work only on the turns their bearer stands in it
      const within = area && effects.length && raw.inside === true ? area.id : undefined;
      let targeted: Targeted = { way, amount: Math.max(0, result.total), hits, applied: false, map: scene.id, ...(effects.length ? { effects } : {}), ...(within ? { within } : {}),
        ...(attack ? { attack: { expression: attack.expression, total: attack.total, parts: attack.parts, ...(threatened ? { natural: natural! } : {}) } } : {}),
        ...(critRoll ? { critical: { expression: critRoll.expression, total: Math.max(0, critRoll.total), ...(maxes ? { max: Math.max(0, maxOf(critRoll)) } : {}) } } : {}),
        ...(type ? { type } : {}), ...(element ? { element } : {}), ...(maxes && !noDamage ? { max: Math.max(0, maxOf(result)) } : {}),
        ...(second ? { second: { expression: second.expression, total: second.total, ...(rules.rules.some(r => r.kind === "max") ? { max: Math.max(0, maxOf(second)) } : {}) } } : {}),
        ...(more.length ? { more } : {}), ...(noDamage ? { noDamage: true } : {}), ...(tags.length ? { tags } : {}),
        ...((second || more.length) && (rules.stacking === "apart" || (rules.stacking === "ask" && raw.stack === false)) ? { apart: true } : {}) };
      const waits = !runsTable(seat.role) && system.targets.players === "approve" && tokens.some(t => !canEditToken(seat.role, key, t));
      if (!waits) targeted = await apply(seat.sessionId, scene, targeted, true, key, rules);
      const label = nameLine(raw.label, 90);
      const body = noDamage ? label || "—"
        : `${way === "hurt" ? "-" : "+"}${[result.expression, ...(second ? [second.expression] : []), ...more.map(m => m.expression)].join(" + ")}${critRoll ? ` (crit: ${critRoll.expression})` : ""}${label ? ` ${label}` : ""}`;
      const name = (await nameOf()) || "Someone";
      const paid = costs.map(c => ` · -${c.n} ${all.find(r => r.id === c.res)!.name}${c.each ? " ⟳" : ""}`).join("");
      const m = await board.post(seat.sessionId, { author: key, name, kind: "roll", body: body + paid, result: { ...result, label, targeted }, mentions: [], ...(secret ? { private: true } : {}) });
      await acted?.();
      if (mayPay && (costs.length || selves.length)) await pay(seat.sessionId, scene, roller!, key, costs, selves, effects, label || effects[0]?.name || "", area?.id);
      if (area && effects.length) drawings?.hold(seat.sessionId, scene, area.id, effects.map(e => e.name), within ? tokens.map(t => t.id) : undefined);
      if (area && later.length) drawings?.aim(seat.sessionId, scene, area.id, { msg: m.id, wait: later.map(t => t.id), res, ...(threatened || crit ? { times } : {}) });
    },

    /** A token a kept area's roll waited for came into it: the roll reaches it now, as it would have then. */
    async enter(seat: Seat | null, raw: { area?: unknown; token?: unknown }) {
      if (!seat) throw forbidden("You're not at this table");
      const scene = await scenes.at(seat), key = personKey(seat.who), id = textOf(raw.token);
      const d = scene.drawings.find(x => x.id === textOf(raw.area)), t = scene.tokens.get(id);
      if (!d?.aim || !t || !d.aim.wait.includes(id)) return;                         // someone else told of it first
      if (d.owner !== key && !runsTable(seat.role) && !canEditToken(seat.role, key, t)) throw forbidden("That token isn't yours");
      const aim = d.aim;
      drawings?.aim(seat.sessionId, scene, d.id, { ...aim, wait: aim.wait.filter(x => x !== id) });
      const m = await repo.one(seat.sessionId, aim.msg), was = m?.result?.targeted;
      if (!m || !was) return;
      const table = await scenes.table(seat.sessionId), rules = table.system.targets, all = await resources(seat.sessionId);
      const usable = new Map(all.filter(r => r.target).map(r => [r.id, r]));
      const defense = was.attack && rules.defense ? all.find(r => r.name.toLowerCase() === rules.defense.toLowerCase()) : undefined;
      const outcome = (): Pick<Hit, "outcome" | "times"> => {
        if (!was.attack || !defense) return {};
        const def = t.res[defense.id], value = def?.v ?? def?.m;
        const o = natural20(value == null ? "hit" : outcomeOf(was.attack.total, value, rules.beats, rules.margin), was.attack.parts ? naturalOf({ parts: was.attack.parts } as Roll, table.system.rolls) : null, table.system);
        return o === "crit" || (o === "hit" && was.attack.natural !== undefined) ? { outcome: "crit", times: aim.times ?? table.system.criticals.times } : { outcome: o };
      };
      const hits: Hit[] = aim.res.filter(r => usable.has(r)).map(r => ({ token: t.id, name: nameOfToken(t), res: r, resName: usable.get(r)!.name, ...outcome(), ...(unseen(t) ? { hidden: true as const } : {}) }));
      if (!hits.length) return;
      const { placed: _p, armored: _a, ...plain } = was;
      let targeted: Targeted = { ...plain, hits, applied: false, entered: true, map: scene.id };
      const role = await roleOf(seat.sessionId, m.author);
      const waits = !runsTable(role) && rules.players === "approve" && !canEditToken(role, m.author, t);
      if (!waits) targeted = await apply(seat.sessionId, scene, targeted, true, m.author, rules);
      await board.post(seat.sessionId, { author: m.author, name: m.name, kind: "roll", body: m.body, result: { ...m.result!, targeted }, mentions: [], ...(m.private ? { private: true } : {}) });
    },

    /** Applies a waiting roll (`on`), or undoes an applied one. Those who run the table. */
    async set(seat: Seat | null, raw: { id?: unknown; on?: unknown }) {
      if (!seat) throw forbidden("You're not at this table");
      if (!runsTable(seat.role)) throw forbidden("Only the owner, an admin or the master can do that");
      const id = Number(raw.id);
      const m: ChatMessage | null = Number.isSafeInteger(id) ? await repo.one(seat.sessionId, id) : null;
      const t = m?.result?.targeted;
      if (!m || !t) throw notFound("That roll isn't there");
      const on = raw.on === true;
      if (t.applied === on) return;
      const table = await scenes.table(seat.sessionId), scene = table.maps.find(s => s.id === t.map);
      if (!scene) throw notFound("That map is gone");
      const next: ChatMessage = { ...m, result: { ...m.result!, targeted: await apply(seat.sessionId, scene, t, on, m.author, table.system.targets) } };
      await repo.setResult(seat.sessionId, m.id, next.result);
      await board.changed(seat.sessionId, next);
    },

    /** The target's controller (or those who run the table) spends its armor: the roll is taken back and put again one step lower. */
    async armor(seat: Seat | null, raw: { id?: unknown; token?: unknown }) {
      if (!seat) throw forbidden("You're not at this table");
      const id = Number(raw.id), token = textOf(raw.token);
      const m: ChatMessage | null = Number.isSafeInteger(id) ? await repo.one(seat.sessionId, id) : null;
      const t = m?.result?.targeted;
      if (!m || !t?.applied || !t.hits.some(h => h.token === token && h.armor === "can")) throw notFound("There's no armor to spend there");
      const table = await scenes.table(seat.sessionId), scene = table.maps.find(s => s.id === t.map), tk = scene?.tokens.get(token);
      if (!scene || !tk) throw notFound("That token is gone");
      if (!runsTable(seat.role) && !canEditToken(seat.role, personKey(seat.who), tk)) throw forbidden("That token isn't yours");
      const back = await apply(seat.sessionId, scene, t, false, m.author, table.system.targets);
      const asked = { ...back, hits: back.hits.map(h => (h.token === token ? { ...h, armor: "used" as const } : h)) };
      const next: ChatMessage = { ...m, result: { ...m.result!, targeted: await apply(seat.sessionId, scene, asked, true, m.author, table.system.targets) } };
      await repo.setResult(seat.sessionId, m.id, next.result);
      await board.changed(seat.sessionId, next);
    },

    /** Those who run the table mark a target as having made its saving throw (or not): an applied roll is taken back and put again. */
    async saved(seat: Seat | null, raw: { id?: unknown; token?: unknown; saved?: unknown }) {
      if (!seat) throw forbidden("You're not at this table");
      if (!runsTable(seat.role)) throw forbidden("Only the owner, an admin or the master can do that");
      const id = Number(raw.id), token = textOf(raw.token), yes = raw.saved === true;
      const m: ChatMessage | null = Number.isSafeInteger(id) ? await repo.one(seat.sessionId, id) : null;
      const t = m?.result?.targeted;
      if (!m || !t || !t.hits.some(h => h.token === token)) throw notFound("That roll isn't there");
      if (t.hits.filter(h => h.token === token).every(h => !!h.saved === yes)) return;
      const mark = (x: Targeted): Targeted => ({ ...x, hits: x.hits.map(h => {
        if (h.token !== token) return h;
        const { saved: _s, ...rest } = h;
        return yes ? { ...rest, saved: true as const } : rest;
      }) });
      let targeted = mark(t);
      if (t.applied) {
        const table = await scenes.table(seat.sessionId), scene = table.maps.find(s => s.id === t.map);
        if (!scene) throw notFound("That map is gone");
        const back = await apply(seat.sessionId, scene, t, false, m.author, table.system.targets);
        targeted = await apply(seat.sessionId, scene, mark(back), true, m.author, table.system.targets);
      }
      const next: ChatMessage = { ...m, result: { ...m.result!, targeted } };
      await repo.setResult(seat.sessionId, m.id, next.result);
      await board.changed(seat.sessionId, next);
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
function critAsked(raw: unknown, rolls: Rolls): { threat: number; times: number; dice?: string } | null {
  const c = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : null;
  if (!c || rolls.way === "pool") return null;
  const [low, high] = threats(rolls), dice = textOf(c.dice).trim().replace(/^[+-]\s*/, "").slice(0, LIMITS.chatText);
  return { threat: Math.round(clampNumber(c.threat, low, high, high)), times: Math.round(clampNumber(c.times, 1, 10, 2)), ...(dice ? { dice } : {}) };
}
