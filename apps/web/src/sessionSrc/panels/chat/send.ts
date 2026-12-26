// send.ts — what's written in the chat, on its way: a roll on targets or an attack opens its pop-up, Rollem's groups are one
// roll each, the rest goes to the server as it is. The box (Composer) and the macros (runMacro.ts) both send through here.
import { aimedRoll, handlesOf, readAttack, readAttackName, readName, readNames, rollemGroups, seesHidden, type Handle } from "@criticaltable/shared";
import { t as tr } from "../../../i18n/i18n";
import { say } from "../../store/actions";
import { aim, mayEdit, setTargets, table } from "../../store/tableStore";
import { attacksOfToken } from "../sheets/sheetValues";

/** The tokens the chat can name now, and those I may use. */
export function handlesNow() {
  const { tokens } = table.getState(), all = handlesOf(Object.values(tokens));
  return { all, mine: all.filter(h => mayEdit(tokens[h.id]!)) };
}

/** The names to choose from: those with what was typed in them, else all of them; a caster has many, so the first few. */
const likely = (asked: string, names: string[]) => {
  const near = names.filter(n => asked && n.toLowerCase().includes(asked.toLowerCase())), some = near.length ? near : names;
  return `${some.slice(0, 12).join(", ")}${some.length > 12 ? "…" : ""}`;
};
const nobody = (name: string, many: Handle[]) => new Error(many.length ? tr("chat.severalNamed", { name, names: many.map(h => `@${h.handle}`).join(", ") }) : tr("chat.nobodyNamed", { name }));
/** "/r attack:@Aenan:Longsword:@Goblin": that attack's pop-up, as clicking it on the sheet, on those targets (none named: those marked). */
async function attackFromChat(rest: string, secret: boolean) {
  const { mine, all } = handlesNow(), { who, rest: after } = readName(rest, mine);
  if (who.length !== 1) throw nobody(who[0]?.name ?? /^@?\s*([^:]*)/.exec(rest)![1]!.trim(), who);
  const attacks = await attacksOfToken(who[0]!.id), { attack, asked, rest: on } = readAttackName(after, attacks.map(a => a.label));
  if (attack === null) throw new Error(attacks.length ? tr("chat.whichAttack", { name: asked, names: likely(asked, attacks.map(a => a.label)) }) : tr("chat.noAttacks", { name: who[0]!.name }));
  const { ids, wrong } = readNames(on, all);
  if (wrong) throw nobody(wrong.name, wrong.many);
  if (ids.length) setTargets(ids);
  attacks.find(a => a.label === attack)!.use(secret);
}

/** Refused messages throw, with what to tell people. "popup": it's a pop-up now, and nothing was sent. */
export async function sendLine(what: string, secret: boolean, beforeEach: () => Promise<void> = async () => {}): Promise<"popup" | "sent"> {
  const { mode, role } = table.getState(), attack = readAttack(what), signed = attack ? null : aimedRoll(what);
  if ((signed || attack) && mode === "light") throw new Error(tr("table.lightNoTargets"));
  if (signed) { aim({ ...signed, secret }); return "popup"; }                // "/r atk", "/r heal", "/r save"
  if (attack) {
    if (attack.secret && !seesHidden(role)) throw new Error(tr("chat.secretNotYours"));
    await attackFromChat(attack.rest, secret || attack.secret);
    return "popup";
  }
  // Rollem (Discord): "[2d20dl1+5 Sword] [2d6+3 damage]", or after "/r" or "/gm": one roll each
  const rm = /^(?:\/(r|roll|gm)\s+)?(\[[^]*)$/i.exec(what.trim()), groups = rm ? rollemGroups(rm[2]!) : null;
  const all = groups ? groups.map(g => `/${rm![1]?.toLowerCase() === "gm" ? "gm" : "r"} ${g.dice}${g.label ? ` ${g.label}` : ""}`) : [what];
  for (const one of all) { await beforeEach(); await say(one, secret); }
  return "sent";
}
