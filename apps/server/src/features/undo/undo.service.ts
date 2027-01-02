// undo.service.ts — the last changes at a table, for those who run it to undo or redo: moves, resources and effects by hand,
// applied rolls and deleted tokens. A change is only taken back while what it left is still there: it never overwrites a newer one.
import {
  LIMITS, effectText, forSheet, identityOf, personKey, playEffects, resBefore, runsTable, sheetChange, sizedBy, spentText,
  type CellSpent, type ChatMessage, type Effect, type LogEntry, type Resource, type SheetChange, type Token, type TokenPatch,
} from "@criticaltable/shared";
import { conflict, forbidden, invalid, notFound } from "../../core/errors";
import type { Live } from "../../core/live";
import type { Seat } from "../../core/socket";
import type { CharacterService } from "../characters/characters.service";
import type { FightService } from "../fight/fight.service";
import type { FogService } from "../scene/fog.service";
import type { Scene, SceneStore } from "../scene/scene.store";
import type { SightService } from "../scene/sight.service";
import type { Access } from "../sessions/access";
import type { TokenService } from "../tokens/tokens.service";
import type { TokenViews } from "../tokens/tokens.view";
import type { Item, LogData, LogRow, Part, UndoRepository } from "./undo.repository";

export type UndoNeeds = {
  repo: UndoRepository;
  scenes: SceneStore;
  access: Access;
  live: Live;
  resources(sessionId: string): Promise<Resource[]>;
  views: Pick<TokenViews, "tell">;
  sight: Pick<SightService, "check" | "know" | "lit">;
  fog: Pick<FogService, "cover">;
  fight: Pick<FightService, "release" | "setInit">;
  removeTokens: TokenService["remove"];
  /** applies a roll again, or takes it back */
  setRoll(seat: Seat, roll: { id: number; on: boolean }): Promise<unknown>;
  /** gives back to the sheets what actions took from them, or takes it again */
  cells: CharacterService["carryCells"];
  /** the characters of tokens that can't come back any more */
  tidy(characters: number[]): Promise<void>;
};

type Took = { spent: CellSpent[]; names: string[] };
const NOTHING: Took = { spent: [], names: [] };
/** What a change may have touched: a token's place, its resources and effects by hand, or effects (on any token). */
type Watched = { token: string; place?: boolean; res?: boolean; effects?: boolean };
type Shot = { map: string; tokens: Map<string, Token>; order: { id: string; init: number | null }[] }[];
type Name = () => Promise<string>;

/** Changes of the same kind by the same person this close are one: several tokens moved, a use and its cost. */
const TOGETHER_MS = 1000;
const WHAT_MAX = 160;

/** As text, whatever order its fields come in: the database gives them back in its own. */
const inOrder = (v: unknown): string => JSON.stringify(v, (_, x) => (x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1))) : x));
const same = (a: unknown, b: unknown) => inOrder(a) === inOrder(b);
const nameOf = (t: Token) => t.name.trim() || "Token";
/** An effect but for its turns, which go by on their own. */
const still = ({ turns: _t, fresh: _f, ...e }: Effect) => inOrder(e);
const shownRes = (v: Token["res"][string] | undefined, most: boolean) => `${v?.v ?? "–"}${most ? `/${v?.m ?? "–"}` : ""}`;
const usesOf = (e: Effect) => (e.uses ? `${e.name} ${e.uses.left}/${e.uses.n}` : effectText(e));

/** Effects from `a` to `b`: those that came, that went, and that changed. */
function between(a: Effect[] = [], b: Effect[] = []) {
  return {
    came: b.filter(e => !a.some(x => x.id === e.id)),
    went: a.filter(e => !b.some(x => x.id === e.id)),
    other: b.flatMap(e => { const x = a.find(o => o.id === e.id); return x && still(x) !== still(e) ? [{ from: x, to: e }] : []; }),
  };
}

function textOfItem(i: Item, all: Resource[]): string {
  const said: string[] = [];
  for (const id of Object.keys(i.now.res ?? {})) {
    const a = i.was.res?.[id], b = i.now.res![id], most = (a?.m ?? null) !== (b?.m ?? null);
    said.push(`${all.find(r => String(r.id) === id)?.name ?? ""} ${shownRes(a, most)} → ${shownRes(b, most)}`.trim());
  }
  const { came, went, other } = between(i.was.effects, i.now.effects);
  said.push(...came.map(e => `+ ${usesOf(e)}`), ...went.map(e => `− ${e.name}`), ...other.map(o => `${usesOf(o.from)} → ${usesOf(o.to)}`));
  return said.join(", ");
}

export function createUndoService({ repo, scenes, access, live, resources, views, sight, fog, fight, removeTokens, setRoll, cells, tidy }: UndoNeeds) {
  // ---------------------------------------------------------------- one thing at a time, in order
  const lines = new Map<string, Promise<unknown>>();
  function inLine<T>(sessionId: string, work: () => Promise<T>): Promise<T> {
    const next = (lines.get(sessionId) ?? Promise.resolve()).catch(() => {}).then(work);
    lines.set(sessionId, next);
    void next.catch(() => {}).then(() => { if (lines.get(sessionId) === next) lines.delete(sessionId); });
    return next;
  }
  /** Not waited for: a log that fails never stops the game. */
  const later = (sessionId: string, work: () => Promise<unknown>) => { inLine(sessionId, work).catch(err => console.error("[log]", err)); };
  /** Each table's newest entry, while the next change may still join it. */
  const latest = new Map<string, { id: number; key: string; at: number }>();

  const entries = (rows: LogRow[]): LogEntry[] => rows.map(({ id, at, who, kind, done, data }) => ({ id, at, who, kind, done, names: data.names, ...(data.what ? { what: data.what } : {}) }));
  const tell = async (sessionId: string) => live.toRunners(sessionId).emit("log:state", { entries: entries(await repo.list(sessionId)) });

  // ---------------------------------------------------------------- what changed
  /** Every token as it is now. */
  const shot = async (sessionId: string): Promise<Shot> =>
    (await scenes.table(sessionId)).maps.map(m => ({ map: m.id, order: m.fight.order, tokens: new Map([...m.tokens].map(([id, t]) => [id, { ...t }])) }));

  /** From `a` to `b`: its place, its resources and its effects, those that aren't the same. */
  function itemOf(map: string, a: Token, b: Token, { place, res }: { place?: boolean; res?: boolean }): Item | null {
    const was: Part = {}, now: Part = {};
    if (place && (a.x !== b.x || a.y !== b.y)) { Object.assign(was, { x: a.x, y: a.y }); Object.assign(now, { x: b.x, y: b.y }); }
    if (res) {
      const ids = [...new Set([...Object.keys(a.res), ...Object.keys(b.res)])].filter(id => !same(a.res[id] ?? null, b.res[id] ?? null));
      const none = { v: null, m: null };
      if (ids.length) {
        was.res = Object.fromEntries(ids.map(id => [id, a.res[id] ?? none]));
        now.res = Object.fromEntries(ids.map(id => [id, b.res[id] ?? none]));
        Object.assign(was, { sizeGave: a.sizeGave, sizeTook: a.sizeTook });
        Object.assign(now, { sizeGave: b.sizeGave, sizeTook: b.sizeTook });
      }
      const d = between(a.effects, b.effects);
      if (d.came.length || d.went.length || d.other.length) { was.effects = a.effects ?? []; now.effects = b.effects ?? []; }
    }
    return Object.keys(now).length ? { map, token: a.id, name: nameOf(b), was, now } : null;
  }
  /** What's different on the table since `before`: on the token itself, and on others whose effects came or went with it. */
  async function changes(sessionId: string, before: Shot, w: Watched): Promise<Item[]> {
    const out: Item[] = [];
    for (const m of (await scenes.table(sessionId)).maps) {
      const had = before.find(x => x.map === m.id)?.tokens;
      for (const t of m.tokens.values()) {
        const a = had?.get(t.id), own = t.id === w.token;
        if (!a) continue;
        const i = itemOf(m.id, a, t, { place: own && w.place, res: w.res || w.effects });
        if (i && (own || i.now.effects)) out.push(i);
      }
    }
    return out;
  }

  /** What `watch` hears went into the sheets meanwhile, by token. */
  const hearing = new Set<Map<string, SheetChange>>();
  const addSheet = (a: SheetChange | undefined, b: SheetChange): SheetChange => {
    const out: SheetChange = { ...a };
    for (const [id, x] of Object.entries(b)) out[id] = { v: (out[id]?.v ?? 0) + (x.v ?? 0), m: (out[id]?.m ?? 0) + (x.m ?? 0) };
    return out;
  };

  /** The newer change on top of the older; null when they come to nothing. */
  function joined(old: Item, i: Item): Item | null {
    const was: Part = { ...i.was, ...old.was }, now: Part = { ...old.now, ...i.now };
    if (old.now.res || i.now.res) {
      was.res = { ...i.was.res, ...old.was.res };
      now.res = { ...old.now.res, ...i.now.res };
      for (const id of Object.keys(now.res)) if (same(was.res[id], now.res[id])) { delete was.res[id]; delete now.res[id]; }
      if (!Object.keys(now.res).length) { delete was.res; delete now.res; }
    }
    const e = between(was.effects, now.effects);
    if (!e.came.length && !e.went.length && !e.other.length) { delete was.effects; delete now.effects; }
    if (was.x === now.x && was.y === now.y) for (const p of [was, now]) { delete p.x; delete p.y; }
    if (now.x === undefined && !now.res && !now.effects) return null;
    const sheet = i.sheet ? addSheet(old.sheet, i.sheet) : old.sheet;
    return { ...old, was, now, ...(sheet ? { sheet } : {}) };
  }
  async function dataOf(sessionId: string, items: Item[], took: Took = NOTHING): Promise<LogData> {
    const all = await resources(sessionId), texts = [...new Set([...items.map(i => textOfItem(i, all)), ...(took.spent.length ? [spentText(took.spent)] : [])].filter(Boolean))];
    const what = texts.join(" · ");
    return { items, names: [...new Set([...items.map(i => i.name), ...took.names])], ...(took.spent.length ? { spent: took.spent } : {}), ...(what ? { what: what.length > WHAT_MAX ? `${what.slice(0, WHAT_MAX)}…` : what } : {}) };
  }

  async function add(sessionId: string, who: string, e: { kind: LogRow["kind"]; message?: number; data: LogData }) {
    const id = await repo.add(sessionId, { who: who || "Someone", kind: e.kind, message: e.message ?? null, data: e.data });
    const out = await repo.trim(sessionId);
    if (out.length) await tidy(out);
    return id;
  }
  /** One more change by hand: with the one just before it, when they go together. */
  async function put(seat: Seat, who: Name, kind: "move" | "change", items: Item[], took: Took = NOTHING) {
    const { sessionId } = seat, key = `${personKey(seat.who)}|${kind}`, at = Date.now(), before = latest.get(sessionId);
    const last = before && before.key === key && at - before.at < TOGETHER_MS ? (await repo.list(sessionId))[0] : undefined;
    if (last && last.id === before!.id && last.done) {
      const by = new Map(last.data.items.map(i => [`${i.map}|${i.token}`, i]));
      for (const i of items) {
        const k = `${i.map}|${i.token}`, old = by.get(k), one = old ? joined(old, i) : i;
        if (one) by.set(k, one); else by.delete(k);
      }
      const both: Took = { spent: [...(last.data.spent ?? []), ...took.spent], names: last.data.spent ? [...last.data.names, ...took.names] : took.names };
      if (by.size || both.spent.length) { await repo.set(last.id, true, await dataOf(sessionId, [...by.values()], both)); latest.set(sessionId, { id: last.id, key, at }); }
      else { await repo.remove(last.id); latest.delete(sessionId); }
    } else latest.set(sessionId, { id: await add(sessionId, await who(), { kind, data: await dataOf(sessionId, items, took) }), key, at });
    await tell(sessionId);
  }

  // ---------------------------------------------------------------- back and forth
  const flipped = (i: Item): Item => ({ ...i, was: i.now, now: i.was,
    ...(i.sheet ? { sheet: Object.fromEntries(Object.entries(i.sheet).map(([id, x]) => [id, { v: -(x.v ?? 0), m: -(x.m ?? 0) }])) } : {}) });

  /** Where that token is, still as the change left it (`i.was`); says why not otherwise. */
  async function ready(sessionId: string, i: Item): Promise<{ scene: Scene; t: Token }> {
    const scene = (await scenes.table(sessionId)).maps.find(m => m.id === i.map), t = scene?.tokens.get(i.token);
    if (!scene || !t) throw notFound(`${i.name} isn't on that map any more`);
    const { x, y, res, effects } = i.was, here = t.effects ?? [];
    if ((x !== undefined && x !== t.x) || (y !== undefined && y !== t.y)) throw conflict(`${i.name} moved again since then`);
    const d = between(effects, i.now.effects), has = (e: Effect) => { const at = here.find(z => z.id === e.id); return !!at && still(at) === still(e); };
    if (Object.entries(res ?? {}).some(([id, v]) => !same(t.res[id] ?? { v: null, m: null }, v))
      || ![...d.went, ...d.other.map(o => o.from)].every(has) || d.came.some(e => here.some(z => z.id === e.id)))
      throw conflict(`${i.name} changed again since then`);
    return { scene, t };
  }
  /** Puts a token from `i.was` to `i.now`. */
  async function carry(sessionId: string, i: Item, { scene, t }: { scene: Scene; t: Token }) {
    const patch: TokenPatch = {}, { x, y, res, effects } = i.now;
    const { system } = await scenes.table(sessionId), all = await resources(sessionId);
    if (x !== undefined && y !== undefined) Object.assign(patch, { x, y });
    if (res) Object.assign(patch, resBefore({ ...t, res: { ...Object.fromEntries(Object.keys(res).map(id => [id, { v: null, m: null }])), ...t.res } }, res, i.now));
    if (effects) {
      const d = between(i.was.effects, effects);
      patch.effects = [
        ...(t.effects ?? []).filter(e => !d.went.some(z => z.id === e.id)).map(e => {
          const to = d.other.find(o => o.to.id === e.id)?.to;
          if (!to) return e;
          const { fresh: _f, ...rest } = to;
          return { ...rest, turns: e.turns, ...(e.fresh ? { fresh: true } : {}) };       // its turns went by meanwhile
        }),
        ...d.came];
    }
    const relight = patch.effects ? await sight.lit(sessionId, scene, t, patch.effects) : null;
    if (patch.effects) Object.assign(patch, sizedBy(t, patch, system.actions, playEffects(system), all));
    Object.assign(t, patch);
    if (x !== undefined && await fog.cover(sessionId, scene, t)) patch.fogged = !!t.fogged;
    scenes.saveSoon(sessionId, scene);
    // whatever of it went into the sheet goes back there
    await views.tell(sessionId, scene.id, t, patch, i.sheet, all.map(r => ({ ...r, sheet: true })));
    await relight?.();
    return scene;
  }
  /** All of them, or none. */
  async function carryAll(sessionId: string, items: Item[]) {
    const at = [];
    for (const i of items) at.push(await ready(sessionId, i));
    const moved = new Set<Scene>();
    for (const [n, i] of items.entries()) { const scene = await carry(sessionId, i, at[n]!); if (i.now.x !== undefined) moved.add(scene); }
    for (const scene of moved) await sight.check(sessionId, scene).finish();
    if (items.some(i => i.now.effects)) await fight.release(sessionId);              // nothing goes on without what keeps it
  }

  /** Deleted tokens come back as they were. */
  async function back(seat: Seat, data: LogData) {
    const { sessionId } = seat, { maps } = await scenes.table(sessionId), came = data.gone ?? [];
    const at = came.map(g => { const scene = maps.find(m => m.id === g.map); if (!scene) throw notFound("That map is gone"); return { ...g, scene }; });
    if (at.some(g => g.scene.tokens.has(g.token.id))) throw conflict("That token is already on the table");
    for (const scene of new Set(at.map(g => g.scene)))
      if (scene.tokens.size + at.filter(g => g.scene === scene).length > LIMITS.tokens) throw invalid("This table already has too many tokens");
    for (const { scene, token } of at) {
      const t: Token = { ...token };
      sight.know(sessionId, t.owner, await access.roleOf(sessionId, identityOf(t.owner)));
      await fog.cover(sessionId, scene, t);
      scene.tokens.set(t.id, t);
      scenes.saveSoon(sessionId, scene);
      live.onMap(sessionId, scene.id).toRunners.emit("token:added", t);
    }
    for (const scene of new Set(at.map(g => g.scene))) await sight.check(sessionId, scene).finish();
    // what ended on others with them comes back too, where nothing else happened since
    for (const i of data.items) {
      const f = flipped(i);
      try { await carry(sessionId, f, await ready(sessionId, f)); } catch { /* it goes on as it is */ }
    }
    for (const g of at) if (g.init !== undefined) await fight.setInit({ ...seat, mapId: g.map }, g.token.id, g.init);
    await fight.release(sessionId);
  }
  /** Tokens leave: what left, for them to come back. */
  async function leave(seat: Seat, work: () => ReturnType<TokenService["remove"]>) {
    const before = await shot(seat.sessionId), done = await work();
    if (!done) return { done, data: null };
    const had = before.find(m => m.map === done.scene.id)!, gone = done.removed.map(t => {
      const place = had.order.find(o => o.id === t.id);
      return { map: done.scene.id, token: had.tokens.get(t.id) ?? t, ...(place ? { init: place.init } : {}) };
    });
    const items = (await changes(seat.sessionId, before, { token: "", effects: true }));
    const data: LogData = { items, gone, names: gone.map(g => nameOf(g.token)), characters: gone.flatMap(g => (g.token.character ? [g.token.character] : [])) };
    return { done, data };
  }

  const runner = (seat: Seat | null): Seat => {
    if (!seat || !runsTable(seat.role)) throw forbidden("Only the owner, an admin or the master can do that");
    return seat;
  };

  return {
    async list(from: Seat | null): Promise<LogEntry[]> {
      const { sessionId } = runner(from);
      return inLine(sessionId, async () => entries(await repo.list(sessionId)));
    },

    /** Does `work`, and keeps what it changed. */
    async watch<T>(seat: Seat | null, who: Name, w: Watched, work: () => Promise<T>): Promise<T> {
      if (!seat || !(w.place || w.res || w.effects)) return work();
      const { sessionId } = seat, before = await shot(sessionId), sheets = new Map<string, SheetChange>();
      hearing.add(sheets);
      let out: T;
      try { out = await work(); } finally { hearing.delete(sheets); }
      const items = await changes(sessionId, before, w), all = items.length ? await resources(sessionId) : [];
      for (const i of items) {
        // by hand, a resource reaches the sheet whatever it's set to
        const sheet = w.res && i.token === w.token && i.now.res && !i.now.effects ? sheetChange(i.was.res, i.now.res, all) : forSheet(sheets.get(i.token), all);
        if (sheet && Object.keys(sheet).length) i.sheet = sheet;
      }
      if (items.length) later(sessionId, () => put(seat, who, items.every(i => i.now.x !== undefined && !i.now.res && !i.now.effects) ? "move" : "change", items));
      return out;
    },
    /** What went into a token's sheet, while something is watched. */
    heard(token: string, sheet: SheetChange | undefined) { if (sheet) for (const h of hearing) h.set(token, addSheet(h.get(token), sheet)); },

    /** Takes tokens away (`work`), and keeps them to come back. */
    async removing(seat: Seat | null, who: Name, work: () => ReturnType<TokenService["remove"]>) {
      if (!seat) return work();
      const { done, data } = await leave(seat, work);
      if (data) await inLine(seat.sessionId, async () => { await add(seat.sessionId, await who(), { kind: "gone", data }); await tell(seat.sessionId); }).catch(err => console.error("[log]", err));
      return done;
    },

    /** An action took from a token's sheet, with nothing rolled. */
    spent(seat: Seat, who: Name, name: string, spent: CellSpent[]) { later(seat.sessionId, () => put(seat, who, "change", [], { spent, names: [name] })); },

    /** A roll on targets, new or changed: once it did something it's one of the changes. */
    rolled(sessionId: string, m: ChatMessage) {
      const t = m.result?.targeted;
      if (!t) return;
      later(sessionId, async () => {
        const e = (await repo.list(sessionId)).find(r => r.message === m.id);
        if (e && t.void) await repo.remove(e.id);
        else if (e) { if (e.done === t.applied) return; await repo.set(e.id, t.applied, e.data); }
        else {
          if (!t.applied || t.void || !(t.hits.some(h => h.delta) || t.placed?.length || t.did?.some(d => d.off?.length) || t.spent?.some(s => s.took))) return;
          const names = [...new Set(t.hits.map(h => h.name))], what = m.result!.label?.trim() || m.body.trim();
          await add(sessionId, m.name, { kind: "roll", message: m.id, data: { items: [], names, ...(what ? { what: what.slice(0, WHAT_MAX) } : {}) } });
        }
        await tell(sessionId);
      });
    },

    /** Takes a change back (`on` false), or does it again. */
    async set(from: Seat | null, id: unknown, on: boolean) {
      const seat = runner(from), { sessionId } = seat;
      const roll = await inLine(sessionId, async () => {
        const e = (await repo.list(sessionId)).find(r => r.id === id);
        if (!e) throw notFound("That change isn't there any more");
        if (e.done === on) return null;
        if (e.kind === "roll") return e.message;
        let data = e.data;
        if (e.kind !== "gone") {
          await carryAll(sessionId, on ? data.items : data.items.map(flipped));
          if (data.spent) data = { ...data, spent: await cells(sessionId, data.spent, on) };
        } else if (!on) await back(seat, data);
        else {
          const map = data.gone![0]!.map, there = { ...seat, mapId: map }, ids = data.gone!.map(g => g.token.id);
          const left = await leave(there, () => removeTokens(there, ids));
          if (!left.done || !left.data) throw notFound("That token is gone");
          data = left.data;
          live.onMap(sessionId, map).toRunners.emit("token:removedMany", { ids: left.done.removed.map(t => t.id) });
          await sight.check(sessionId, left.done.scene).finish();
        }
        await repo.set(e.id, on, data);
        latest.delete(sessionId);
        await tell(sessionId);
        return null;
      });
      // the roll takes itself back; `rolled` hears of it
      if (roll !== null) await setRoll(seat, { id: roll, on });
    },

    charactersOf: repo.charactersOf,
    waiting: repo.waiting,
  };
}
export type UndoService = ReturnType<typeof createUndoService>;
