// outsideToken.ts — a character of another program's (D&D Beyond, through Beyond20) and the token that stands for it: which of the
// table's resources and effects its numbers and conditions are, and what changes on the token when they do.
import { LIMITS, forKind, playEffects, type Effect, type Resource, type ResourceValue, type TableEffect, type TokenKind } from "@criticaltable/shared";
import { addEffect, changeToken, removeEffect } from "./actions";
import { hear, heardOf, integrations, tokenOf, type OutsideCharacter } from "./integrations";
import { isLight, ownResources, startToken, table } from "./tableStore";

const plain = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/** What tables call each of these, in English and Portuguese. The first is what Beyond20 calls it (`numbers`). */
const HP = ["hp", "hit points", "health", "life", "pv", "pontos de vida", "vida"];
const TEMP = ["temp hp", "thp", "temporary hp", "temporary hit points", "temp hit points", "hp temp", "pv temp", "pv temporarios", "pvt", "pontos de vida temporarios", "vida temporaria"];
const NUMBERS = [
  ["ac", "armor class", "armour class", "ca", "classe de armadura", "defense", "defesa"], ["level", "lvl", "nivel"], ["speed", "deslocamento", "movimento"],
  ["proficiency", "proficiency bonus", "proficiencia", "bonus de proficiencia"],
  ["strength", "str", "forca", "for"], ["dexterity", "dex", "destreza", "des"], ["constitution", "con", "constituicao"],
  ["intelligence", "int", "inteligencia"], ["wisdom", "wis", "sabedoria", "sab"], ["charisma", "cha", "carisma", "car"],
];

/** The resources a character's numbers fill in, by id; the maximum too where there is one. */
export function resourcesOf(c: OutsideCharacter, resources: Resource[]): Record<string, ResourceValue> {
  const out: Record<string, ResourceValue> = {}, called = (names: string[]) => resources.find(r => names.includes(plain(r.name)));
  // a table with one resource damage goes to: that's its hit points, whatever it calls them
  const others = resources.filter(r => r.target && !TEMP.includes(plain(r.name)));
  const hp = called(HP) ?? (others.length === 1 ? others[0] : undefined), temp = called(TEMP);
  if (hp && c.hp !== undefined) out[hp.id] = { v: c.hp, m: hp.kind === "bar" ? c.maxHp ?? null : null };
  if (temp && c.tempHp !== undefined) out[temp.id] = { v: c.tempHp, m: null };
  for (const names of NUMBERS) {
    const n = c.numbers?.[names[0]!] ?? c.numbers?.[names[1]!], r = n === undefined ? undefined : called(names);
    if (r && !out[r.id]) out[r.id] = { v: n!, m: r.kind === "bar" ? n! : null };
  }
  return out;
}

/** The conditions of D&D, as a table in Portuguese calls them. */
const CONDITIONS: Record<string, string[]> = {
  blinded: ["cego"], charmed: ["enfeiticado", "encantado"], deafened: ["surdo"], exhaustion: ["exausto", "exaustao"], frightened: ["amedrontado", "assustado"],
  grappled: ["agarrado"], incapacitated: ["incapacitado"], invisible: ["invisivel"], paralyzed: ["paralisado"], petrified: ["petrificado"], poisoned: ["envenenado"],
  prone: ["caido"], restrained: ["impedido", "contido"], stunned: ["atordoado"], unconscious: ["inconsciente"],
};
/** The table's own effect for a condition, by its name in either language; else the condition's name ("Exhaustion 2"). */
export function effectFor(condition: string, effects: Pick<TableEffect, "name">[]): string {
  const said = plain(condition), bare = said.replace(/ \d+$/, ""), names = [said, bare, ...(CONDITIONS[bare] ?? [])];
  for (const n of names) { const e = effects.find(x => plain(x.name) === n); if (e) return e.name; }
  return condition.slice(0, LIMITS.effectName);
}
/** From the conditions last heard to those it has now: the effects to put on a token, and the ones on it to take off. */
export function conditionChanges(was: string[], now: string[], effects: Pick<TableEffect, "name">[], on: Pick<Effect, "id" | "name">[]): { add: string[]; remove: string[] } {
  const as = (all: string[]) => [...new Set(all.map(c => effectFor(c, effects)))], before = as(was), after = as(now);
  const has = (name: string) => on.filter(e => plain(e.name) === plain(name));
  return { add: after.filter(n => !has(n).length), remove: before.filter(n => !after.includes(n)).flatMap(n => has(n).map(e => e.id)) };
}

const hpSaid = (c: OutsideCharacter) => [c.hp, c.maxHp, c.tempHp].map(n => n ?? "").join("/");

/** Brings a character's hit points to its token, if they aren't the ones last heard (`again`: even then). */
export async function bringHp(c: OutsideCharacter, again = false) {
  const t = tokenOf(c), said = hpSaid(c);
  if (!t || (!again && heardOf(c.key).hp === said)) return;
  // only these: the rest of its numbers is for a new token
  const found = resourcesOf({ key: c.key, name: c.name, hp: c.hp, maxHp: c.maxHp, tempHp: c.tempHp }, ownResources(t)), res = { ...t.res };
  for (const [id, r] of Object.entries(found)) res[id] = { v: r.v, m: r.m ?? t.res[id]?.m ?? null };
  hear(c.key, { hp: said });
  if (Object.keys(found).some(id => res[id]!.v !== (t.res[id]?.v ?? null) || res[id]!.m !== (t.res[id]?.m ?? null))) await changeToken(t.id, { res });
}

/** Brings a character's conditions to its token: those that came or went since last heard. */
export async function bringConditions(c: OutsideCharacter) {
  const t = tokenOf(c);
  if (!t || !c.conditions || isLight()) return;
  const { add, remove } = conditionChanges(heardOf(c.key).conditions ?? [], c.conditions, playEffects(table.getState().system), t.effects ?? []);
  hear(c.key, { conditions: c.conditions });
  for (const id of remove) await removeEffect(t.id, id);
  for (const name of add) await addEffect(t.id, name, null);
}

/** A new token for it, filled in: it still needs its picture and its place. */
export function tokenFrom(c: OutsideCharacter) {
  const kind: TokenKind = c.monster ? "monster" : "pc";
  startToken({ known: { name: c.name.slice(0, LIMITS.tokenName), res: resourcesOf(c, forKind(table.getState().resources, kind)), notes: (c.about ?? "").slice(0, LIMITS.tokenNotes), monster: !!c.monster } });
}

/** What's known of a character goes to the token chosen for it. */
export async function bringAll(key: string) {
  const c = integrations.getState().characters[key];
  if (!c) return;
  if (c.hp !== undefined) await bringHp(c, true);
  await bringConditions(c);
}
