// beyond20.ts — a roll as the Beyond20 extension tells it (its public API: beyond20.here-for-more.info/api), in the table's own form
// (packages/shared/src/outside.ts), and the character it's about. Only its names, numbers and formulas are read, never the HTML it brings.
import type { OutsideRoll, OutsideRow } from "@criticaltable/shared";
import type { OutsideCharacter } from "./integrations";

type Loose = Record<string, any>;
const obj = (v: unknown): Loose => (v && typeof v === "object" ? v as Loose : {});
const list = (v: unknown): any[] => (Array.isArray(v) ? v : []);
const words = (v: unknown, max = 40) => (typeof v === "string" || typeof v === "number" ? String(v).replace(/<[^>]*>/g, "").replace(/\s+/g, " ").trim().slice(0, max) : "");

/** Whisper: 1 is a whisper; 3 only hides who rolls and what. */
const WHISPER = 1, HIDE_NAMES = 3;
/** Rolled with disadvantage, one way or another. */
const LOWEST = [4, 7, 9];
/** What a damage's flags say. */
const VERSATILE = 2, HEALING = 8, CRITICAL = 16;
const BOTH_HANDS = /two.?hand/i;

const TERM = String.raw`(?:\d*d\d+(?:r<?=?\d+|(?:kh|kl|dh|dl)\d+)*|\d+)`, DICE = new RegExp(`^[+-]?${TERM}(?:[+-]${TERM})*$`);
/** A formula the table's dice read, or null: "1d20ro<=1 + 5[Dex]" is "1d20r<=1+5". */
export function tableDice(formula: unknown): string | null {
  const t = String(formula ?? "").replace(/\[[^\]]*\]/g, "").replace(/\s+/g, "").toLowerCase().replace(/ro(?=[<=\d])/g, "r").replace(/r=(?=\d)/g, "r<=")
    .replace(/[+-]{2,}/g, s => ((s.match(/-/g) ?? []).length % 2 ? "-" : "+"));
  return DICE.test(t) ? t : null;
}

/** A row to be rolled here; one already rolled (D&D Beyond's own dice), or that the table's dice can't read, keeps its total. */
function row(roll: unknown, rolled: boolean, more: Omit<OutsideRow, "dice" | "total">): OutsideRow | null {
  const r = typeof roll === "object" ? obj(roll) : { formula: roll }, dice = rolled ? null : tableDice(r.formula);
  if (dice) return { ...more, dice };
  const total = typeof r.total === "number" ? r.total : NaN, asked = words(r.formula, 60);
  return Number.isFinite(total) ? { ...more, total, ...(asked && asked !== String(total) ? { label: [more.label, asked].filter(Boolean).join(" · ") } : {}) } : null;
}

/** `other`: another way of the same damage (a versatile weapon in both hands), never added to it. */
export type Beyond20Row = OutsideRow & { other?: true };
export type Beyond20Roll = Omit<OutsideRoll, "rolls"> & {
  rolls?: Beyond20Row[];
  /** the same for an attack's roll to hit and its damage, when they're sent apart; `part`: which of them this is, if not both */
  attack?: string; part?: "hit" | "damage";
  /** only the roll to hit was sent: what its damage will be */
  later?: Beyond20Row[];
};

/** Who a message is about: a roll says only the name there, and the whole character in what was asked; HP and conditions say it all there. */
const aboutOf = (m: Loose): Loose => {
  const asked = obj(obj(m.request).character), told = obj(m.character);
  return !told.name ? asked : asked.name === told.name ? { ...asked, ...told } : told;
};

/** Null: there's nothing in it to show. */
export function fromBeyond20(message: unknown): Beyond20Roll | null {
  const m = obj(message), q = obj(m.request);
  if (m.action !== "rendered-roll") return null;
  const rolled = m.rendered !== "fallback", attack = q.type === "attack" || q.type === "spell-attack", rows: (Beyond20Row | null)[] = [];

  // the d20s: with advantage they come one by one, those that don't count marked
  const mains = list(m.attack_rolls).map(obj), counted = mains.filter(r => !r.discarded), first = counted[0];
  const natural = rolled && attack ? (first?.["critical-success"] === true ? { outcome: "critical" as const } : first?.["critical-failure"] === true ? { outcome: "miss" as const } : {}) : {};
  const hit = attack ? { kind: "hit" as const, threat: Number(first?.["critical-limit"] ?? q["critical-limit"]) || 20, ...natural } : {};
  const one = !rolled && counted.length === 1 && mains.length > 1 ? tableDice(first!.formula) : null;
  if (one && /^1?d20/.test(one)) rows.push({ ...hit, dice: one.replace(/^1?d20/, `${mains.length}d20${LOWEST.includes(Number(q.advantage)) ? "kl" : "kh"}1`) });
  else for (const r of counted) rows.push(row(r, rolled, hit));

  // a critical is decided by the table's own d20: what Beyond20's fallback gave one is left out, and the dice for it go along
  const notes: string[] = [], decides = !rolled && attack && rows.length > 0;
  let heals = 0, hurts = 0;
  for (const [type, roll, flags] of list(m.damage_rolls).map(list)) {
    if (!flags) { const n = words(type, 200); if (n) notes.push(n); continue; }
    if (decides && Number(flags) & CRITICAL) continue;
    if (Number(flags) & HEALING) heals++; else hurts++;
    // "One-Handed Damage" says nothing of what it is: its type goes before
    const label = words(type), what = words(list(q["damage-types"])[0]), damage = row(roll, rolled, { kind: "damage", label: /(?:one|two).?hand/i.test(label) && !/hand/i.test(what) && what ? words(`${what} (${label.replace(/\s*damage$/i, "")})`) : label });
    if (damage) rows.push(rows.some(r => r?.kind === "damage") && (Number(flags) & VERSATILE || BOTH_HANDS.test(label)) ? { ...damage, other: true } : damage);
  }
  const extra = (kind: "damage" | "critical", d: unknown, type: unknown, i: number): Beyond20Row[] => {
    const dice = tableDice(d), label = words(type);
    return dice ? [{ kind, dice, label, ...(i && BOTH_HANDS.test(label) ? { other: true as const } : {}) }] : [];
  };
  const criticals = () => list(q["critical-damages"]).flatMap((d, i): Beyond20Row[] => extra("critical", d, list(q["critical-damage-types"])[i], i));
  const damaged = heals + hurts > 0;
  if (decides && damaged) rows.push(...criticals());
  // its damage left for another message (Beyond20's "roll damage" off, or only the roll to hit was clicked)
  const later = decides && !damaged ? list(q.damages).flatMap((d, i): Beyond20Row[] => extra("damage", d, list(q["damage-types"])[i], i)) : [];

  const hidden = Number(m.whisper) === HIDE_NAMES, title = words(m.title || q.name, 50).replace(/\s*\([+-]?\d+\)$/, ""), who = words(aboutOf(m).name);
  for (const [name, value] of list(m.roll_info).map(list)) if (/save|\bdc\b/i.test(String(name))) notes.unshift(`${words(name)}: ${words(value, 60)}`);
  const rolls = rows.filter((r): r is Beyond20Row => !!r);
  if (!rolls.length && !title && !notes.length) return null;
  const dc = Number(q["save-dc"]), save = words(q["save-ability"], 30);
  return { from: "Beyond20", ...(hidden ? {} : { ...(who && who !== title ? { name: who } : {}), title }), ...(notes.length && !hidden ? { note: notes.join(" · ") } : {}),
    ...(Number(m.whisper) === WHISPER ? { secret: true } : {}), ...(heals && !hurts ? { heal: true } : {}), ...(save && Number.isFinite(dc) && dc > 0 ? { save: { name: save, dc } } : {}),
    ...(attack ? { attack: `${who}|${title}`, ...(mains.length ? (damaged ? {} : { part: "hit" as const }) : { part: "damage" as const }) } : {}),
    ...(later.length ? { later: [...later, ...criticals()] } : {}), rolls };
}

const number = (v: unknown) => { const n = typeof v === "number" ? v : typeof v === "string" ? parseFloat(v.replace(/^\s*\+/, "")) : NaN; return Number.isFinite(n) ? Math.round(n) : undefined; };
/** Not someone who may stand on the table: a spell's page, an item's. */
const NOBODY = ["spell", "item", "source", "feat"];

/** The character (or monster) a message is about, in the table's own form; null: it's about none. */
export function characterOf(message: unknown): OutsideCharacter | null {
  const about = aboutOf(obj(message)), name = words(about.name);
  if (!name || NOBODY.includes(String(about.type).toLowerCase())) return null;
  const numbers: Record<string, number> = {}, put = (n: string, v: unknown) => { const x = number(v); if (n && x !== undefined) numbers[n.toLowerCase()] = x; };
  put("ac", about.ac); put("level", about.level); put("speed", about.speed); put("proficiency", about.proficiency);
  const abilities = list(about.abilities).map(list).filter(a => a.length >= 3).slice(0, 6);
  for (const [long, short, score] of abilities) { put(words(long), score); put(words(short), score); }
  const hp = number(about.hp), maxHp = number(about["max-hp"]) ?? (about.type === "Monster" ? hp : undefined), tempHp = number(about["temp-hp"]);
  const tired = number(about.exhaustion) ?? 0;
  const conditions = Array.isArray(about.conditions) ? [...new Set([...about.conditions.map((x: unknown) => words(x)).filter(x => x && !/^exhaustion/i.test(x)), ...(tired > 0 ? [`Exhaustion ${tired}`] : [])])] : undefined;
  const classes = Object.entries(obj(about.classes)).map(([k, v]) => `${words(k)} ${words(v)}`.trim()).join(" / ");
  const said = [[words(about.race), classes].filter(Boolean).join(", "), abilities.map(([, short, score, mod]) => `${words(short, 4)} ${words(score, 3)}${mod !== undefined ? ` (${words(mod, 4)})` : ""}`).join(" · ")].filter(Boolean).join("\n");
  return { key: words(about.id ?? about.url ?? "", 120) || name.toLowerCase(), name, ...(about.type === "Character" ? {} : { monster: true }), ...(hp !== undefined ? { hp } : {}), ...(maxHp !== undefined ? { maxHp } : {}),
    ...(tempHp !== undefined ? { tempHp } : {}), ...(conditions ? { conditions } : {}), ...(Object.keys(numbers).length ? { numbers } : {}), ...(said ? { about: said } : {}) };
}
