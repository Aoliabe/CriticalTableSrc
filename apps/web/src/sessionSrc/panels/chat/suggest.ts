// suggest.ts — what could come next while someone writes in the chat: a command after "/r", a name after "@", an effect. Only text.
import { CHECK_EXAMPLE, readAttack, readCommand, readName, type Handle, type RollWay, type Rolls } from "@criticaltable/shared";
import { t } from "../../../i18n/i18n";

export type Suggestion = { label: string; hint?: string; /** put in place of what was typed since `from` */ insert: string; token?: string };
export type Suggestions = { from: number; items: Suggestion[] };
export type Names = {
  /** every token, and those this person controls */
  all: Handle[]; mine: Handle[];
  people: string[];
  effects: string[];
  /** those of the token an attack command names, once read (a light table has none of this) */
  attacks?: string[];
  /** how the table's game rolls */
  rolls: Rolls;
};

const MOST = 9;
const check = ({ way }: Rolls) => `${way === "total" ? "+" : ""}${CHECK_EXAMPLE[way]}`;
const HINT: Record<RollWay, string> = { total: t("chat.checkWithBonus"), under: t("chat.checkUnderNumber"), pool: t("chat.checkWithManyDice") };
const commands = ({ rolls: r, attacks }: Names): Suggestion[] => [
  { label: `${check(r)} ${t("chat.attack")}`, hint: HINT[r.way], insert: r.way === "total" ? "+" : "" },
  ...(r.advantage ? [{ label: `adv ${check(r)}`, hint: t("chat.withAdvantageDisDisadvantage"), insert: "adv " }] : []),
  { label: t("chat.2d63Sword"), hint: t("chat.diceWhatTheyRe"), insert: "2d6+" },
  { label: "4d6kh3", hint: t("chat.keepHighest3Kl"), insert: "4d6kh3" },
  { label: "3d6!", hint: t("chat.explodeOnMax"), insert: "3d6!" },
  { label: "4dF+1", hint: t("chat.fateDice"), insert: "4dF+" },
  ...(attacks ? [{ label: t("chat.attackCommand"), hint: t("chat.attackCommandHint"), insert: "attack:@" }] : []),
  { label: "initiative:@name+8", hint: t("chat.rollJoinTurnOrder"), insert: "initiative:@" },
  { label: "effect:@name:blind:2", hint: t("chat.putThem2Their"), insert: "effect:@" },
];
const starts = (text: string, part: string) => text.toLowerCase().startsWith(part.toLowerCase());

/** `text`, with the caret at `caret`. */
export function suggest(text: string, caret: number, names: Names): Suggestions | null {
  const before = text.slice(0, caret);
  const some = (from: number, items: Suggestion[]) => (items.length ? { from, items: items.slice(0, MOST) } : null);
  const bare = /^\/(r|gm)?$/i.exec(before), as = bare?.[1]?.toLowerCase() ?? "r";
  if (bare) return some(0, commands(names).map(c => ({ ...c, label: `/${as} ${c.label}`, insert: `/${as} ${c.insert}` })));

  const asked = /^\/(?:r|roll|gm)\s+/i.exec(before)?.[0].length;
  const command = asked === undefined ? null : readCommand(before.slice(asked)), attack = names.attacks ? readAttack(before) : null;
  if (asked !== undefined && !command && !attack) {
    const word = before.slice(asked);
    return /^\p{L}*$/u.test(word) ? some(asked, commands(names).filter(c => !word || starts(c.insert, word))) : null;
  }

  // the effect's own name, once it's known on whom
  if (command?.kind === "effect") {
    const { who, rest } = readName(command.rest, names.all);
    const typed = who.length ? /^\s*:\s*([^:]*)$/.exec(rest)?.[1] : undefined;
    if (typed !== undefined)
      return some(caret - typed.length, names.effects.filter(e => starts(e, typed)).map(e => ({ label: e, insert: `${e}:` })));
  }

  // which attack, once it's known whose
  const attacker = attack && readName(attack.rest, names.mine);
  if (attacker?.who.length) {
    const typed = /^\s*:\s*([^:@]*)$/.exec(attacker.rest)?.[1];
    if (typed !== undefined) return some(caret - typed.length, names.attacks!.filter(a => starts(a, typed)).map(a => ({ label: a, insert: `${a}:@` })));
  }

  const at = before.lastIndexOf("@");
  if (at < 0 || (at > 0 && !/[\s:(,]/.test(before[at - 1]!))) return null;
  const typed = before.slice(at + 1);
  if (/[\n:]/.test(typed)) return null;
  const after = command?.kind === "effect" ? ":" : command ? "" : " ";
  const called: Suggestion[] = attack ? (/:\s*@/.test(attack.rest) ? tokens(names.all, "") : tokens(names.mine, ":"))
    : command?.kind === "initiative" ? tokens(names.mine, after)
    : command ? tokens(names.all, after)
    : [...new Map([...names.all.map(h => h.name), ...names.people].map(n => [n.toLowerCase(), { label: n, insert: n + after }])).values()];
  const fits = called.filter(c => starts(c.label, typed));
  return fits.length === 1 && fits[0]!.label.toLowerCase() === typed.toLowerCase() ? null : some(at + 1, fits);
}

const tokens = (list: Handle[], after: string): Suggestion[] => list.map(h => ({ label: h.handle, insert: h.handle + after, token: h.id }));

/** The text with a suggestion taken, and where the caret goes. */
export function take(text: string, caret: number, from: number, s: Suggestion): { text: string; caret: number } {
  return { text: text.slice(0, from) + s.insert + text.slice(caret), caret: from + s.insert.length };
}
