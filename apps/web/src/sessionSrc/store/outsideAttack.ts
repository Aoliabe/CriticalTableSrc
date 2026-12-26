// outsideAttack.ts — an attack, a save or a healing another program asked for, as a roll on the targets marked at the table. Only
// works it out: outside.ts sends it.
import { MAX_DAMAGE_PARTS, MAX_TARGETS, critMultipliesAll, critOf, criticalDamage, type ChatMessage, type OutsideRow, type Resource, type System, type TargetRoll } from "@criticaltable/shared";
import type { Beyond20Roll, Beyond20Row } from "./beyond20";
import { takenFrom } from "./attackParts";
import type { Aim } from "./tableStore";

const plain = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/** D&D's damage types, as tables in Portuguese call them. */
const DAMAGE: Record<string, string[]> = {
  acid: ["acido"], bludgeoning: ["concussao", "contundente", "impacto", "esmagamento"], cold: ["frio", "gelido"], fire: ["fogo", "igneo"], force: ["forca", "energia"],
  lightning: ["eletrico", "eletricidade", "raio"], necrotic: ["necrotico", "trevas"], piercing: ["perfurante", "perfuracao"], poison: ["veneno", "venenoso"],
  psychic: ["psiquico"], radiant: ["radiante", "luz"], slashing: ["cortante", "corte"], thunder: ["trovejante", "trovao", "sonico"],
};
/** The table's own name for a kind of damage ("Fire", "Slashing (Two-Hand)"); "" when it has none. */
export function damageNamed(label: string | undefined, names: string[]): string {
  const said = plain(label ?? ""), words = said.split(" ");
  const find = (ws: string[]) => names.find(n => ws.includes(plain(n)));
  return find([said]) ?? find(words) ?? find(words.flatMap(w => DAMAGE[w] ?? [])) ?? "";
}

const ABILITIES = [["strength", "str", "forca", "for"], ["dexterity", "dex", "destreza", "des"], ["constitution", "con", "constituicao"], ["intelligence", "int", "inteligencia"],
  ["wisdom", "wis", "sabedoria", "sab"], ["charisma", "cha", "carisma", "car"]];
/** The table's own name for a save ("Dex" -> "Dexterity save", "Destreza"); else as it was said. */
export function saveNamed(said: string, names: string[]): string {
  const ws = plain(said).split(" "), ability = ABILITIES.find(a => a.some(x => ws.includes(x)));
  return names.find(n => plain(n) === plain(said)) ?? (ability && names.find(n => plain(n).split(" ").some(x => ability.includes(x)))) ?? said;
}

/** The d20 of an attack, apart from what makes it better or worse (the table takes that together with what's on each target). */
function readLuck(dice: string, advantage: boolean) {
  const m = advantage ? /^2d(\d+)k([hl])1(?!\d)/.exec(dice) : null;
  return m ? { attack: `1d${m[1]}${dice.slice(m[0].length)}`, luck: m[2] === "h" ? { better: 1, worse: 0 } : { better: 0, worse: 1 } } : { attack: dice };
}

const text = (r: OutsideRow) => r.dice ?? String(r.total ?? "");
/** What a roll is called at the table; `elsewhere`: said of numbers the table didn't roll ("(rolled on Beyond20)"). */
export const labelOf = (d: Beyond20Roll, elsewhere = "") => {
  const said = d.rolls?.some(r => !r.dice) ? elsewhere : "";
  return [[d.name, d.title].filter(Boolean).join(": ").slice(0, 88 - said.length), said].filter(Boolean).join(" ");
};
type Game = { system: System; resources: Resource[]; targets: string[]; roller?: string; /** said of numbers rolled elsewhere, and of a critical */ words?: { elsewhere: string; critical: string } };
export type OnTargets = { roll: TargetRoll } | /** the save is marked by hand: the pop-up, filled in */ { ask: Aim };

/** `d` on those targets; null: it isn't about any (a check), or it was already decided elsewhere (a natural 1). */
export function onTargets(d: Beyond20Roll, { system, resources, targets, roller, words }: Game): OnTargets | null {
  const { targets: rules, criticals, rolls } = system, rows = d.rolls ?? [], usable = resources.filter(r => r.target), pool = takenFrom(usable, usable[0]?.id ?? null, rules.soak);
  if (!targets.length || !pool.length) return null;
  const hit = rows.find(r => r.kind === "hit"), is = (kind: string) => (r: Beyond20Row) => r.kind === kind && !r.other, fromRows = rows.filter(is("damage"));
  const damage = (fromRows.length ? fromRows : (d.later ?? []).filter(is("damage"))).slice(0, MAX_DAMAGE_PARTS);
  if (!hit && !damage.length) return null;
  // a d20 against a number only means something on a table whose rolls are that
  if (hit && (rolls.way !== "total" || hit.outcome === "miss" || (hit.outcome === "critical" && !damage.length))) return null;

  const label = [labelOf(d, words?.elsewhere), hit?.outcome === "critical" ? words?.critical : ""].filter(Boolean).join(" · ").slice(0, 90), secret = d.secret ? { secret: true as const } : {};
  const kinds = [...rules.types, ...rules.elements], [first, ...rest] = damage, base = first ? text(first) : "";
  if (d.heal && !hit) return { roll: { way: "heal", dice: damage.map(text).join("+"), label, targets: targets.slice(0, MAX_TARGETS), resources: pool, cost: "free", ...(roller ? { roller } : {}), ...secret } };

  const kind = damageNamed(first?.label, kinds), of = kind ? (rules.types.includes(kind) ? { type: kind } : { element: kind }) : {};
  const save = d.save && !hit ? { name: saveNamed(d.save.name, rules.saveFrom).slice(0, 40), dc: d.save.dc } : null;
  if (save && rules.saveBy !== "targets")
    return { ask: { way: "hurt", dice: base, label: `${label.slice(0, 60)} · ${save.name} ${save.dc}`, large: true, secret: !!d.secret, ...(roller ? { roller } : {}), resist: { save: save.name, dc: String(save.dc) },
      setup: { test: false, ...(kind ? { type: kind } : {}) }, ...(rest.length ? { parts: rest.map(r => ({ dice: text(r), kind: damageNamed(r.label, kinds) })) } : {}) } };

  // the critical: the dice the other program has for it, or else the table's own rule
  const extra = [...rows, ...(d.later ?? [])].filter(r => is("critical")(r) && r.dice).map(r => r.dice!), tested = !!hit && hit.outcome !== "critical";
  const crit = tested && hit!.dice ? critOf(criticals, { threat: hit!.threat ?? 20, times: 2 }) : null;
  const ruled = crit && base && !extra.length ? criticalDamage(base, criticals.effect, crit.times) : null;
  const critDice = extra.length ? [base, ...extra].join("+") : ruled && ruled.times === 1 && ruled.roll !== base ? ruled.roll : "";
  const swing = tested ? readLuck(text(hit!), rolls.advantage) : null;
  const once = extra.length > 0 || !critMultipliesAll(criticals.effect);
  return { roll: {
    way: "hurt", dice: base, label, cost: "free", targets: targets.slice(0, MAX_TARGETS), resources: pool, ...(roller ? { roller } : {}), ...secret, ...of, ...swing,
    ...(crit ? { crit: { ...crit, ...(critDice ? { dice: critDice } : {}) } } : {}),
    ...(rest.length ? { more: rest.map(r => { const k = damageNamed(r.label, kinds); return { dice: text(r), ...(k ? { kind: k } : {}), ...(once ? { once: true as const } : {}) }; }) } : {}),
    ...(damage.length ? {} : { noDamage: true }), ...(save ? { save } : {}),
  } };
}

/** The targets an attack's roll to hit missed, when its damage comes after: the last one of mine with that label says it. */
export function missedBy(messages: Pick<ChatMessage, "author" | "result" | "at">[] | null, me: string, label: string, now = Date.now()): string[] {
  const m = [...(messages ?? [])].reverse().find(x => x.author === me && x.result?.targeted?.attack && x.result.label === label);
  if (!m?.result?.targeted?.noDamage || now - Date.parse(m.at) > 120_000) return [];
  const hits = m.result.targeted.hits;
  return [...new Set(hits.map(h => h.token))].filter(id => hits.every(h => h.token !== id || h.outcome === "miss"));
}
