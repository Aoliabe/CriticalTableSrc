// rollLine.ts — a roll already in the chat, written again as the chat line that makes it: what "Make a macro" starts with.
import { MACROS, aimedRoll, type Roll } from "@criticaltable/shared";

/** What the table adds to a roll's name once it's rolled: "Longsword (critical!)". */
const CAME = /\s*\((?:critical!|a threat!|to confirm|natural -?\d+: a miss)\)$/;
const start = (way: "hurt" | "heal") => (way === "heal" ? "/r heal" : "/r atk");

/** Dice on targets: the plain way when the chat reads it back the same, else Rollem's groups (which any dice fit). */
function onTargets(way: "hurt" | "heal", dice: string[], hit: string | undefined, label: string): string {
  const name = label.replace(/[[\]]/g, "").trim(), named = (d: string, n: string) => `[${n ? `${d} ${n}` : d}]`;
  const plain = `${start(way)} ${dice[0]}${name ? ` ${name}` : ""}`, read = aimedRoll(plain);
  if (!hit && dice.length === 1 && read?.dice === dice[0] && read.label === name) return plain;
  return `${start(way)} ${hit ? `${named(hit, name)} ${dice.map(d => named(d, "")).join(" ")}` : [named(dice[0]!, name), ...dice.slice(1).map(d => named(d, ""))].join(" ")}`;
}

/** `attacks`: those of the token that rolled it (or yours): one of them is used by name, so it follows its sheet. `hidden`: a secret roll.
 *  Null: nothing to roll again (a save an effect asked for). */
export function lineOfRoll(roll: Roll, attacks: string[] = [], hidden = false): { name: string; line: string } | null {
  const t = roll.targeted, said = roll.label.replace(CAME, "").trim();
  // from a sheet: "Aenan: Longsword · Reach", "Aenan: Longsword [Flaming]"
  const whole = t?.roller ? said.replace(/^[^:]+: /, "") : said, label = t?.roller ? whole.split(" · ")[0]! : whole;
  const done = (line: string, name = label) => ({ name: (name || roll.expression).slice(0, MACROS.name).trim(), line: line.slice(0, MACROS.line) });
  if (!t) return roll.expression ? done(`${hidden ? "/gm" : "/r"} ${roll.expression}${label ? ` ${label}` : ""}`) : null;
  if (t.act || t.void) return null;
  const own = attacks.filter(a => { const n = a.toLowerCase(), w = whole.toLowerCase(); return w === n || (!!t.roller && (w.startsWith(`${n} · `) || w.startsWith(`${n} [`))); })
    .sort((a, b) => b.length - a.length)[0];
  if (own && t.way === "hurt") return done(`/r attack:@me:${own}`, own);
  const hit = t.attack && (t.attack.base ?? t.attack.expression);
  if (t.noDamage || !roll.expression) {
    const effect = t.effects?.[0]?.name;
    return effect ? done(`/r effect ${effect}`, label || effect) : hit ? done(`/r ${hit}${label ? ` ${label}` : ""}`) : null;
  }
  return done(onTargets(t.way, [roll.expression, ...(t.second ? [t.second.expression] : []), ...(t.more ?? []).map(m => m.expression)], hit, label));
}
