// effectTexts.ts — an effect's parameters of words (System -> Effects: "Elemento", by default "fogo"), so one effect does what a
// copy for each element or attribute did. Where the names it gives (rolls, resources, the effects it brings, turn parts, its group,
// its trade-off) call one ("RD %Elemento", "%{Atributo}"), the words told go in; several ("Força, Destreza") make one of each.
// The words are kept on the token's effect (`texts`), told by the action that put it on, else the parameter's own.
import { varKey, type Vars } from "./effectResources";
import type { EffectParam } from "./system";

/** The words an effect was told, by parameter name in lower case: { elemento: "fogo" }. */
export type Texts = Record<string, string>;
export const EFFECT_TEXTS = { each: 8, made: 12 } as const;

/** What of a master's effect may call its words. */
type Worded = { params?: EffectParam[]; mods?: { rollable: string; type?: string; set?: true }[]; res?: { resource: string; when?: string; part?: string; type?: string }[];
  includes?: string[]; turn?: { part: string }[]; group?: string; self?: string };

/** The parameters of words of an effect. */
export const textParams = (made: { params?: EffectParam[] } | undefined) => (made?.params ?? []).filter(p => p.text !== undefined);

const words = (v: string | undefined) => (v ?? "").split(",").map(x => x.replace(/\s+/g, " ").trim()).filter(Boolean).slice(0, EFFECT_TEXTS.each);

/** The words sent for these effects, cleaned: only their parameters of words, each within limits. */
export function cleanTexts(raw: unknown, made: readonly ({ params?: EffectParam[] } | undefined)[], max = 60): Texts | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const keys = new Set(made.flatMap(m => textParams(m).map(p => varKey(p.name)))), out: Texts = {};
  for (const [name, v] of Object.entries(raw as Record<string, unknown>)) {
    const key = varKey(name), text = typeof v === "string" ? words(v).join(", ").slice(0, max) : "";
    if (keys.has(key) && text) out[key] = text;
  }
  return Object.keys(out).length ? out : undefined;
}

/** The words told, with each parameter none told at its own (Resistência a Energia: "fogo"). */
export function withTexts(texts: Texts | undefined, made: readonly ({ params?: EffectParam[] } | undefined)[]): Texts | undefined {
  let out = texts;
  for (const p of made.flatMap(textParams)) {
    const k = varKey(p.name);
    if (p.text && out?.[k] === undefined) out = { ...out, [k]: p.text };
  }
  return out && Object.keys(out).length ? out : undefined;
}

const CALL = /%\{\s*([^{}%]{1,40}?)\s*\}|%([\p{L}\p{N}_]{1,40})/gu;
/** `s` with the words in: one for each of several ("%Atributo" with "Força, Destreza": both); none when a word it calls is missing. */
function fill(s: string, said: Map<string, string[]>): string[] {
  const asked = [...new Set([...s.matchAll(CALL)].map(m => varKey(m[1] ?? m[2]!)).filter(k => said.has(k)))];
  if (!asked.length) return [s];
  let out: Record<string, string>[] = [{}];
  for (const k of asked) {
    const ws = said.get(k)!;
    if (!ws.length) return [];
    out = out.flatMap(o => ws.map(w => ({ ...o, [k]: w }))).slice(0, EFFECT_TEXTS.made);
  }
  return out.map(o => s.replace(CALL, (all, a?: string, b?: string) => o[varKey(a ?? b!)] ?? all).replace(/\s+/g, " ").trim());
}
function each<T>(items: readonly T[] | undefined, key: (x: T) => string, put: (x: T, s: string) => T, said: Map<string, string[]>, same: (x: T) => string = key): T[] | undefined {
  if (!items) return undefined;
  const out: T[] = [], seen = new Set<string>();
  for (const x of items) for (const s of fill(key(x), said)) {
    const y = put(x, s), k = same(y).toLowerCase();
    if (!seen.has(k)) { seen.add(k); out.push(y); }
  }
  return out;
}

/** What tells an effect's changes apart: the roll's name, and what it does to it. */
export const modKey = (m: { rollable: string; type?: string; set?: true; luck?: string; at?: true; mine?: true }) => `${m.rollable}|${(m.type ?? "").toLowerCase()}${m.set ? "|=" : ""}${m.luck || m.at ? `|${m.at ? "@" : ""}${m.mine ? "mine:" : ""}${m.luck ?? ""}` : ""}`;
const oneRes = (r: { resource: string; when?: string; part?: string; type?: string }) => `${r.resource}|${r.when}|${r.part}|${r.type ?? ""}`;
const made = new WeakMap<object, Map<string, unknown>>();
/** The master's effect as the words told make it (`texts`; a parameter none told: its own). Itself when it has no words. */
export function textsIn<T extends Worded>(e: T, texts: Texts | undefined): T;
export function textsIn<T extends Worded>(e: T | undefined, texts: Texts | undefined): T | undefined;
export function textsIn<T extends Worded>(e: T | undefined, texts: Texts | undefined): T | undefined {
  const ps = textParams(e);
  if (!e || !ps.length) return e;
  const said = new Map(ps.map(p => { const k = varKey(p.name); return [k, words(texts?.[k] ?? p.text)]; }));
  const key = JSON.stringify([...said]), kept = made.get(e) ?? new Map<string, unknown>();
  made.set(e, kept);
  if (kept.has(key)) return kept.get(key) as T;
  const one = (s: string | undefined) => (s === undefined ? undefined : fill(s, said)[0]);
  const group = one(e.group), self = one(e.self);
  const out: T = { ...e,
    ...(e.mods ? { mods: each(each(e.mods, m => m.rollable, (m, rollable) => ({ ...m, rollable }), said, modKey), m => m.type ?? "", (m, type) => (type ? { ...m, type } : m), said, modKey) } : {}),
    ...(e.res ? { res: each(each(e.res, r => r.resource, (r, resource) => ({ ...r, resource }), said, oneRes), r => r.type ?? "", (r, type) => (type ? { ...r, type } : r), said, oneRes) } : {}),
    ...(e.includes ? { includes: each(e.includes, x => x, (_, s) => s, said) } : {}),
    ...(e.turn ? { turn: each(e.turn, c => c.part, (c, part) => ({ ...c, part }), said) } : {}),
    group, self };
  if (!group) delete out.group;
  if (!self) delete out.self;
  kept.set(key, out);
  return out;
}

/** "fogo, frio": the words an effect on a token was told, to show by its name. */
export const textsText = (texts: Texts | undefined) => Object.values(texts ?? {}).join(" · ");

/** `s` with the words told in ("%Elemento" told "fogo, frio": both); `s` itself when it calls none of them. */
export function wordsIn(s: string, texts: Texts | undefined): string[] {
  if (!texts || !s.includes("%")) return [s];
  return fill(s, new Map(Object.entries(texts).map(([k, v]) => [k, words(v)])));
}

/** Damage-taken rules (System -> Effects: "Reduction %Value against %Elemento") with the words and numbers their effect on the token was told. */
export function rulesWithWords<R extends { name: string; types: string[]; except?: string[]; by?: string }>(rules: R[], effects: readonly { name: string; texts?: Texts; vars?: Vars }[] | undefined): R[] {
  const calls = (x: string | undefined) => !!x?.includes("%");
  if (!effects?.some(e => e.texts || e.vars) || !rules.some(r => r.types.some(calls) || r.except?.some(calls) || calls(r.by))) return rules;
  return rules.map(r => {
    const e = r.name ? effects.find(x => (x.texts || x.vars) && x.name.toLowerCase() === r.name.toLowerCase()) : undefined;
    if (!e) return r;
    const all = (list: string[]) => [...new Set(list.flatMap(x => wordsIn(x, e.texts)))];
    // a number it wasn't told stays named: nothing on the token answers to it, so it's worth 0
    const by = r.by?.replace(/%(?:\{([^{}%]+)\}|([\p{L}\p{N}_]+))/gu, (whole, a?: string, b?: string) => { const v = e.vars?.[varKey(a ?? b ?? "")]; return v === undefined ? whole : String(Math.trunc(v)); });
    return { ...r, types: all(r.types), ...(r.except ? { except: all(r.except) } : {}), ...(by ? { by } : {}) };
  });
}
