// sizes.ts — the system's own token sizes: one of its lists (System -> Lists; `actions.sizes` names it). Each option is a size, its
// number how many squares wide it is. The list's "Modifies" columns say what a size changes, each with its target: a roll of the
// sheet (Furtividade), a resource (Defesa), or a list, which is each of its options (Perícias).
// Rolls and the sheet count it while the token has that size. A resource is lent it on the token (`sizeGave`), as an effect's is,
// and gives it back when the size changes. A column's `for` makes it count only on some rolls (a maneuver of the list Manobra).
// An effect may set the size, or move it along the list (small to large), while it lasts (`sizedBy`). One that's empty on the token is lent it once it has a value.
import type { ActionList, ActionRules } from "./actionRules";
import { listNames } from "./effectLists";
import { give, takeBack, type EffectRes } from "./effectResources";
import { LIMITS } from "./limits";
import type { EffectMod, TableEffect } from "./system";
import type { Resource, Token, TokenPatch } from "./tokens";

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
  const to = new Map<string, { target: string; value: number; only?: string[] }>();
  const put = (target: string, value: number, limit?: string[]) => {
    const k = [target, ...(limit ?? [])].map(x => x.trim().toLowerCase()).join("|");
    if (!to.has(k)) to.set(k, { target, value, ...(limit ? { only: limit } : {}) });
  };
  const cells = (list.columns ?? []).flatMap(c => {
    const v = c.kind === "mod" && c.to ? size.cells?.[c.name] : undefined;
    return typeof v === "number" ? [{ to: c.to!, v, names: listNames(a.lists, c.to!), limit: c.for ? listNames(a.lists, c.for) ?? [c.for] : undefined }] : [];
  });
  for (const c of cells) if (!c.names) put(c.to, c.v, c.limit);
  for (const c of cells) for (const n of c.names ?? []) put(n, c.v, c.limit);
  const mods: EffectMod[] = [], res: EffectRes[] = [];
  for (const { target, value, only: limit } of to.values()) {
    if (!value) continue;
    if (limit) mods.push({ rollable: target.trim(), value, only: limit });          // some rolls only: never a resource
    else if (all.some(r => same(r.name, target))) res.push({ resource: target.trim(), value, when: "while", part: "both" });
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
  const lends = (sizeEffect(a, name, all)?.res ?? []).flatMap(m => {
    const r = all.find(x => same(x.name, m.resource));
    return r && has(String(r.id)) ? [{ id: String(r.id), m }] : [];
  });
  // what stays lent the same isn't touched: a bar would lose what it had in it on the way
  const stays = (id: string) => gave[id] !== undefined && (!changed || lends.some(l => l.id === id && l.m.value === gave[id]));
  const kept = { gave: only(gave, stays), took: only(took, stays) };
  const base = sizeBack(res, { sizeGave: only(gave, id => !stays(id)), sizeTook: only(took, id => !stays(id)) }, all);
  const now = give(base, lends.filter(l => !stays(l.id)).map(l => l.m), all);
  return { res: now.res, sizeGave: { ...kept.gave, ...now.gave }, sizeTook: { ...kept.took, ...now.took } };
}

type Sized = Pick<Token, "size" | "sizeName" | "sizeOwn" | "effects" | "res"> & Lent;
/** The size of a token with these effects on: the last one that sets it, then the steps of them all (each effect once; of a group,
 *  only the biggest up and the biggest down), within the system's list. null: none of them says. */
function sizeWith(own: { size: number; sizeName: string }, names: string[], a: Rules, book: readonly TableEffect[]): { size: number; sizeName: string } | null {
  const sizes = tokenSizes(a), up = new Map<string, number>(), down = new Map<string, number>();
  let at: number | null = null, says = false;
  for (const name of new Set(names.map(n => n.trim().toLowerCase()))) {
    const e = book.find(x => same(x.name, name));
    if (e?.size === undefined) continue;
    if (typeof e.size === "string") {
      const i = sizes?.findIndex(s => same(s.name, e.size as string)) ?? -1;
      if (i >= 0) { at = i; says = true; }
      continue;
    }
    const k = e.group ? `group ${e.group.trim().toLowerCase()}` : `effect ${name}`, by = e.size > 0 ? up : down;
    if (Math.abs(e.size) > Math.abs(by.get(k) ?? 0)) by.set(k, e.size);
    says = true;
  }
  if (!says) return null;
  const steps = [...up.values(), ...down.values()].reduce((s, n) => s + n, 0);
  if (!sizes) return { size: Math.min(LIMITS.tokenSize, Math.max(1, own.size + steps)), sizeName: "" };
  if (at === null) {
    if (!steps) return own;
    // a plain number of squares is the largest size that takes them (one square: Medium, not Tiny)
    at = sizes.findIndex(s => same(s.name, own.sizeName));
    if (at < 0) at = Math.max(0, sizes.reduce((best, s, i) => (s.cells <= own.size ? i : best), 0));
  }
  const s = sizes[Math.min(sizes.length - 1, Math.max(0, at + steps))]!;
  return { size: s.cells, sizeName: s.name };
}
/**
 * What `patch` (new effects, or another size of its own in `sizeOwn`) does to a token's size, to add to it: its squares, its name,
 * what that lends its resources, and the size to go back to. Empty when nothing moves.
 */
export function sizedBy(t: Sized, patch: TokenPatch, a: Rules, book: readonly TableEffect[], all: Kinds): TokenPatch {
  const own = patch.sizeOwn ?? t.sizeOwn ?? { size: t.size, sizeName: t.sizeName ?? "" };
  const moved = sizeWith(own, (patch.effects ?? t.effects ?? []).map(e => e.name), a, book), now = moved ?? own;
  const lent = patch.sizeGave ? patch : t;                                  // a turn taken back brings what was lent then
  if (!moved && !t.sizeOwn && !patch.sizeOwn && !patch.sizeGave) return {};
  const other = now.size !== t.size || now.sizeName !== (t.sizeName ?? "");
  const back = moved ? own : null, kept = JSON.stringify(back) === JSON.stringify(t.sizeOwn ?? null);
  return { ...(other ? { size: now.size, sizeName: now.sizeName } : {}), ...(kept ? {} : { sizeOwn: back }),
    ...(other || patch.sizeGave ? lendSize(patch.res ?? t.res, lent, now.sizeName, a, all, true) : {}) };
}
/** Resources of `t` as they were (`res`, some of them), with what its size had lent them then (`was`): for `sizedBy` to carry on from. */
export function resBefore(t: Pick<Token, "res"> & Lent, res: Res, was: Lent): Pick<Token, "res"> & Required<Lent> {
  const ids = Object.keys(res).filter(id => t.res[id]);
  const mix = (now?: Record<string, number>, then?: Record<string, number>) => ({ ...only(now, id => !ids.includes(id)), ...only(then, id => ids.includes(id)) });
  return { res: { ...t.res, ...Object.fromEntries(ids.map(id => [id, res[id]!])) }, sizeGave: mix(t.sizeGave, was.sizeGave), sizeTook: mix(t.sizeTook, was.sizeTook) };
}

/** How much of a resource on the token is its size's, not its sheet's. */
export function sizeLent(t: Lent | undefined, r: Pick<Resource, "id" | "kind">): { v: number; m: number } {
  const n = t?.sizeGave?.[r.id] ?? 0;
  return r.kind === "bar" ? { v: n > 0 ? n : -(t?.sizeTook?.[r.id] ?? 0), m: n } : { v: n, m: 0 };
}
