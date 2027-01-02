// entryAction.ts — what clicking a JSON sheet's entry does (attack, send to chat, roll): on the sheet and on the token card's pins.
import { LIMITS, readRoll, type Luck } from "@criticaltable/shared";
import { reworkAction, signed, type Felt } from "../../../shared/sheet/json";
import { actionDc, actionLasts, actionOf, actionPicks, castable, holdOf, rolledSteps, stepAim, type Action, type ActionStep } from "../../../shared/sheet/action";
import type { EditedEntry, EditedSheet } from "../../../shared/sheet/jsonEdits";
import { cellSpends } from "../../../shared/sheet/spends";
import type { Rollable } from "../../../shared/sheet/types";
import { toast } from "../../../shared/notice";
import { t } from "../../../i18n/i18n";
import { wrongText } from "../../../ui/sheets/JsonSheetForm";
import { diceOnSheet, liveOf, rollFromSheet, say, withEffects } from "../../store/actions";
import { aim, cast, openChat, spendingMode, table, tableRules, type Aim } from "../../store/tableStore";

type Live = ReturnType<typeof liveOf<EditedSheet>>;
/** What an entry's action takes from its sheet's number columns (ammo, charges), when the table counts it; `file`: the sheet's. */
const spendsOf = (live: Live | undefined, file: number | undefined, e: EditedEntry, action = actionOf(e)) =>
  (!live || !file || !action?.spend || spendingMode() === "off" ? [] : cellSpends(live.sheet, e, action, file, table.getState().system.actions.library));

/** An attack's rolls show on the attack alone, not on the item that bears its name (the sword under Equipment). */
export const rollsOf = (rollables: Rollable[], e: EditedEntry) => rollables.filter(r => r.label === e.label && r.field.name === e.label
  && (e.kind === "attack") === (r.kind === "attack" || r.kind === "damage"));

/** An attack into the chat's roll pop-up: this token rolls it, its roll to hit, critical and damage filled in. */
export function attackEntry(character: string, token: string, live: Live, file: number | undefined, rollables: Rollable[], e: EditedEntry, secret = false) {
  const rs = rollsOf(rollables, e), hit = rs.find(r => r.kind === "attack"), hurt = rs.find(r => r.kind === "damage"), spend = spendsOf(live, file, e);
  openAttack(character, token, e.label, hit, hurt, "", { secret, ...(e.cost ? { costs: e.cost } : {}), ...(spend.length ? { spend } : {}), ...(hit?.setup ? { setup: hit.setup } : {}) });
}
/** …one found on a PDF. */
export const attackFound = (character: string, token: string, rollables: Rollable[], hit: Rollable, secret = false) =>
  openAttack(character, token, hit.label, hit, rollables.find(r => r.kind === "damage" && r.of === hit.label), hit.damage ?? "", { secret });

function openAttack(character: string, token: string, name: string, hit: Rollable | undefined, hurt: Rollable | undefined, plain: string, more: Pick<Aim, "secret" | "costs" | "spend" | "setup">) {
  const system = table.getState().system;
  aim({ way: "hurt", dice: hurt ? withEffects(hurt, token).rollable.roll : plain, label: `${character}: ${name}`.slice(0, 90), roller: token, ...more,
    ...(hit?.roll ? { hit: diceOnSheet(withEffects(hit, token).rollable, system), threat: hit.threat, times: hit.times } : {}) });
  openChat(true);
}

/** Said in the chat; one with a `use` ("/r heal 2d8+3") then opens the chat's roll pop-up with it, this token rolling. */
export function shareAndUse(character: string, token: string, live: Live, file: number | undefined, e: EditedEntry) {
  void shareEntry(character, e, live.felt.get(e)).catch(err => toast((err as Error).message, "err"));
  takeAction(character, token, e, live, file);
}

/** An entry whose action rolls something (a spell that attacks, a cure): the dice icon opens it without saying it first. */
export const rolledAction = (e: EditedEntry) => !e.wrong && !!e.action && rolledSteps(e.action).length > 0;

/** A step into the roll pop-up: a bonus alone to hit ("+12") rolled with the table's main dice; labelled `name` when it says
 *  nothing (not a save), its formulas' notes ("[Arma Mágica]") after it. */
export function stepAimed(s: ActionStep, action?: Action, name = "") {
  const a = stepAim(s, action);
  if (!a) return a;
  // an effect named that the table hasn't (a typo, "teste" for "Teste"): said, else it would go quietly unput
  const book = table.getState().system.effects;
  for (const x of [...(a.setup?.effects ?? []), ...(a.with ?? []).map(name => ({ name }))]) if (!book.some(e => e.name === x.name)) toast(t("chat.effectMissing", { name: x.name }), "err");
  const known = new Set(book.flatMap(e => [e.name, ...(e.tags ?? [])]).map(x => x.toLowerCase()));
  for (const x of a.setup?.remove ?? []) if (!known.has(x.toLowerCase())) toast(t("chat.removeMissing", { name: x }), "err");
  const puts = !!a.setup?.effects?.length || a.way === "effect", lasts = puts ? actionLasts(tableRules(), action) : undefined, dc = puts ? actionDc(tableRules(), action) : undefined;
  const label = [a.label || (a.way === "save" ? "" : name), s.notes?.map(n => `[${n}]`).join(" ")].filter(Boolean).join(" ").slice(0, 90);
  return { ...a, label, ...(lasts !== undefined ? { lasts } : {}), ...(dc !== undefined ? { dc } : {}), ...(a.hit ? { hit: readRoll(table.getState().system.rolls, a.hit) } : {}) };
}

/** What an entry does when used: an action with more to it than one roll goes to the cast panel; else its one roll opens the
 *  chat's roll pop-up, this token rolling. */
export function takeAction(character: string, token: string, e: EditedEntry, live?: Live, file?: number, secret = false) {
  if (e.wrong?.field === "use") return toast(`${e.label}: ${wrongText(e.wrong)}`, "err");
  // an action with more to it than one roll (steps, a resistance, its fields): the cast panel, which rolls its steps in turn
  const action = actionOf(e), name = `${character}: ${e.label}`.slice(0, 90);
  // the sheet's passives that change it, with words to say (a trigger the players play)
  for (const p of action?.passives ?? []) if (p.say) void say(`${name} · ${p.label}: ${p.say}`.slice(0, LIMITS.chatText), secret).catch(() => {});
  if (action && castable(action)) {
    // options that change its fields work it out again on the sheet (its costs, DC and dice follow them)
    cast({ label: name, name: e.label, roller: token, action, secret, ...(e.cost ? { costs: e.cost } : {}), ...(live && file ? { spends: (a: Action) => spendsOf(live, file, e, a) } : {}), ...(live && e.action ? { rework: (a: Action) => reworkAction(live.sheet, live.fx, e, a) } : {}) });
    openChat(true);
    return;
  }
  // else its one roll (a `use` is an action of one step)
  const step = action && rolledSteps(action)[0];
  if (step?.wrong) return toast(`${e.label}: ${wrongText(step.wrong)}`, "err");
  const a = step ? stepAimed(step, action, name) : null;
  if (!a) return;
  const { system } = table.getState(), picks = actionPicks(system.actions, action, system.turns.list), hold = holdOf(tableRules(), system.holds, action), spend = spendsOf(live, file, e);
  aim({ ...a, label: (a.label || (a.way === "save" ? "" : name)).slice(0, 90), secret, roller: token, ...(e.cost ? { costs: e.cost } : {}), ...(spend.length ? { spend } : {}),
    ...(e.action ? { action: e.label } : {}), ...(action?.resisted && a.save !== false ? { resisted: action.resisted } : {}), ...(action?.degrees && a.save !== false ? { degrees: action.degrees } : {}), ...(hold ? { hold } : {}), ...(Object.keys(picks).length ? { picks } : {}) });
  openChat(true);
}

/** A pinned entry clicked on the token card: an attack opens the pop-up; one with words or a `/r` goes to the chat;
 *  one with only a roll (a skill) rolls it. */
export function pickEntry(character: string, token: string, live: Live, file: number | undefined, rollables: Rollable[], e: EditedEntry, luck: Luck = null) {
  const rs = rollsOf(rollables, e);
  if (e.kind === "attack" && rs.length) return attackEntry(character, token, live, file, rollables, e);
  const r = rs.find(x => x.roll);
  if (r && !e.text && !e.use && !e.action) { rollFromSheet(character, r, token, luck); openChat(true); return; }
  shareAndUse(character, token, live, file, e);
}

/** An entry said in the chat: its name, its line, what it says. Each roll written in it ("Teste: [[1d20+22]]") is then
 *  rolled on its own, by the server, named after the entry and the words before it. */
export async function shareEntry(character: string, e: EditedEntry, felt?: Felt) {
  const name = `${character}: ${e.label}`;
  const inline = /\[\[([^\]]+)\]\]/g, text = e.text ?? "";
  const value = e.value !== undefined && e.value !== "" ? `${e.value}${felt ? ` (${feltText(felt)})` : ""}` : felt ? feltText(felt) : "";
  const roll = e.say && e.roll ? e.roll : "";                                  // a roll the sheet says rather than rolls
  const body = [name, [value, roll].filter(Boolean).join(" · "), text.replace(inline, "$1")].filter(Boolean).join("\n");
  const cut = LIMITS.chatText;
  await say(body.length > cut ? body.slice(0, cut - 1) + "…" : body);
  for (const m of [...text.matchAll(inline)].slice(0, 3)) {                      // the chat takes 6 messages in 4 s
    const before = text.slice(0, m.index).split("\n").pop()!.replace(/[:\s]+$/, "").trim();
    // one the table's dice can't read ("[[floor((1d4cs>4)/4)]]", Roll20's own) is a notice; the next ones are still rolled
    await say(`/r ${m[1]!.trim()} ${[name, before.length <= 30 ? before : ""].filter(Boolean).join(" · ")}`.slice(0, cut))
      .catch(err => toast(`${m[0]}: ${(err as Error).message}`, "err"));
  }
}

/** "Enfraquecido −5, Fraco": the effects on an entry (with their numbers) and those reaching it through its formula (named). */
export function feltText(f: Felt) {
  const own = new Map<string, string[]>();                       // each number of the same name once: its value and its roll go together
  for (const x of f.own) {
    const v = `${x.set ? "= " : ""}${x.text ?? (x.set ? x.n : signed(x.n).replace("-", "−"))}`;
    if (!own.get(x.name)?.includes(v)) own.set(x.name, [...(own.get(x.name) ?? []), v]);
  }
  return [...[...own].map(([name, v]) => `${name} ${v.join(" ")}`), ...f.through].join(", ");
}
