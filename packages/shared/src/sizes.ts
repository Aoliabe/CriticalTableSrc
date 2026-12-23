// sizes.ts — the system's own token sizes: one of its lists (System -> Lists; `actions.sizes` names it). Each option is a size, its
// number how many squares wide it is. The list's "Modifies" columns say what a size changes, each with its target: a roll of the
// sheet (Furtividade), a resource (Defesa), or a list, which is each of its options (Perícias).
// Rolls and the sheet count it while the token has that size. A resource is lent it on the token (`sizeGave`), as an effect's is,
// and gives it back when the size changes. One that's empty on the token is lent it once it has a value.
import type { ActionList, ActionRules } from "./actionRules";
import { listNames } from "./effectLists";
import { give, takeBack, type EffectRes } from "./effectResources";
import { LIMITS } from "./limits";
import type { EffectMod, TableEffect } from "./system";
import type { Resource, Token } from "./tokens";

type Rules = Pick<ActionRules, "lists" | "sizes">;
type Kinds = Pick<Resource, "id" | "name" | "kind">[];
type Res = Token["res"];
type Lent = Pick<Token, "sizeGave" | "sizeTook">;
export type TokenSize = { name: string; cells: number };

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
/** The list the token sizes come from; undefined: the standard ones. */
export const sizeList = (a: Rules): ActionList | undefined => (a.sizes ? a.lists.find(l => same(l.name, a.sizes!)) : undefined);
/** The system's sizes; null: the standard ones. Less than a square is one, and none is over the most a token may be. */
export function tokenSizes(a: Rules): TokenSize[] | null {
  const l = sizeList(a);
  return l?.options.length ? l.options.map(o => ({ name: o.name, cells: Math.min(LIMITS.tokenSize, Math.max(1, Math.round(o.value ?? 1))) })) : null;
}
/** The system's size of that name (any case). */
export const sizeNamed = (a: Rules, name: string | undefined): TokenSize | undefined => (name ? tokenSizes(a)?.find(s => same(s.name, name)) : undefined);

/**
 * What a size does, as an effect no one can take off: `mods` on rolls, `res` on the resources of that name. A target named on its
 * own wins over the same one from a list. Undefined when the size isn't the system's or changes nothing.
 */
export function sizeEffect(a: Rules, name: string | undefined, all: Kinds): TableEffect | undefined {
  const list = sizeList(a), size = list && name ? list.options.find(o => same(o.name, name)) : undefined;
  if (!list || !size) return undefined;
  const to = new Map<string, { target: string; value: number }>();
  const put = (target: string, value: number) => { const k = target.trim().toLowerCase(); if (!to.has(k)) to.set(k, { target, value }); };
  const cells = (list.columns ?? []).flatMap(c => {
    const v = c.kind === "mod" && c.to ? size.cells?.[c.name] : undefined;
    return typeof v === "number" ? [{ to: c.to!, v, names: listNames(a.lists, c.to!) }] : [];
  });
  for (const c of cells) if (!c.names) put(c.to, c.v);
  for (const c of cells) for (const n of c.names ?? []) put(n, c.v);
  const mods: EffectMod[] = [], res: EffectRes[] = [];
  for (const { target, value } of to.values()) {
    if (!value) continue;
    if (all.some(r => same(r.name, target))) res.push({ resource: target.trim(), value, when: "while", part: "both" });
    else mods.push({ rollable: target.trim(), value });
  }
  return mods.length || res.length ? { name: `${list.name}: ${size.name}`, mods, ...(res.length ? { res } : {}) } : undefined;
}

const empty = (v: Res[string] | undefined) => !v || (v.v === null && v.m === null);
const only = (m: Record<string, number> | undefined, keep: (id: string) => boolean) => Object.fromEntries(Object.entries(m ?? {}).filter(([id]) => keep(id)));

/** A token's resources without what its size lent. A bar gives back all of it, what it has too (an effect leaves that): a size is
 *  picked at will, and going up and back again must not heal. */
export function sizeBack(res: Res, lent: Lent, all: Kinds): Res {
  const out = takeBack(res, { gave: lent.sizeGave, took: lent.sizeTook }, all);
  for (const [id, n] of Object.entries(lent.sizeGave ?? {})) {
    const v = res[id]?.v;
    if (n > 0 && typeof v === "number" && out[id] && all.find(r => String(r.id) === id)?.kind === "bar") out[id] = { ...out[id]!, v: Math.max(Math.min(0, v), v - n) };
  }
  return out;
}
/**
 * A token's resources with what its size lends them. `res`: as they are now, with what `lent` says in them; `name`: the size it has
 * from now on. `changed`: it had another (what that one lent goes back first); otherwise only what was empty (not in `lent`) is lent.
 */
export function lendSize(res: Res, lent: Lent, name: string | undefined, a: Rules, all: Kinds, changed: boolean): { res: Res; sizeGave: Record<string, number>; sizeTook: Record<string, number> } {
  const has = (id: string) => !empty(res[id]);                                            // emptied: there's nothing to give back
  const gave = only(lent.sizeGave, has), took = only(lent.sizeTook, has);
  const base = changed ? sizeBack(res, { sizeGave: gave, sizeTook: took }, all) : res;
  const mods = (sizeEffect(a, name, all)?.res ?? []).filter(m => {
    const r = all.find(x => same(x.name, m.resource));
    return !!r && has(String(r.id)) && (changed || gave[r.id] === undefined);
  });
  const now = give(base, mods, all);
  return { res: now.res, sizeGave: changed ? now.gave : { ...gave, ...now.gave }, sizeTook: changed ? now.took : { ...took, ...now.took } };
}

/** How much of a resource on the token is its size's, not its sheet's. */
export function sizeLent(t: Lent | undefined, r: Pick<Resource, "id" | "kind">): { v: number; m: number } {
  const n = t?.sizeGave?.[r.id] ?? 0;
  return r.kind === "bar" ? { v: n > 0 ? n : -(t?.sizeTook?.[r.id] ?? 0), m: n } : { v: n, m: 0 };
}
