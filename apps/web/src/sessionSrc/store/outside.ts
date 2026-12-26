// outside.ts — rolls that other programs on this page ask for: the Beyond20 extension, or anything that sends "CriticalTable_Roll"
// (docs/outside-rolls.md). They're rolled by the server and shown as this person's;
// attacks go to the targets marked here, and a character's hit points and conditions to its token.
import { LIMITS, OUTSIDE_ROLLS, seesHidden, type OutsideRoll } from "@criticaltable/shared";
import { toast } from "../../shared/notice";
import { t as tr } from "../../i18n/i18n";
import { rollOnTargets, rollOutside, say } from "./actions";
import { characterOf, fromBeyond20, type Beyond20Roll } from "./beyond20";
import { integrations, meet, tokenOf, type OutsideCharacter } from "./integrations";
import { labelOf, missedBy, onTargets } from "./outsideAttack";
import { bringConditions, bringHp } from "./outsideToken";
import { aim, isLight, openChat, setTargets, table } from "./tableStore";

/** What's only said: the note, and numbers rolled elsewhere (said as such: they aren't the table's dice). */
export function saidOf(d: OutsideRoll): string {
  const done = (d.rolls ?? []).filter(r => !r.dice && Number.isFinite(r.total)).slice(0, OUTSIDE_ROLLS);
  const title = [d.name, d.title].filter(Boolean).join(": ");
  const numbers = done.map(r => `${r.label ? `${r.label}: ` : ""}${r.total}`);
  if (!d.note && !numbers.length && d.rolls?.length) return "";                 // all of it is dice
  return [[title, d.note].filter(Boolean).join(" — "), ...numbers, ...(numbers.length ? [tr("chat.rolledOutside", { from: d.from || tr("chat.anotherProgram") })] : [])]
    .filter(Boolean).join("\n").replace(/^\/+/, "").slice(0, LIMITS.chatText);
}

/** Attacks rolled whole when only their roll to hit was asked for: their damage, asked for next, was already dealt. */
const whole = new Map<string, number[]>();
const WHOLE_FOR = 60_000;

/** On the targets marked here (T): against their defenses, and the damage goes to them. False: it isn't about targets. */
async function onMarked(d: Beyond20Roll, who: OutsideCharacter | null): Promise<boolean> {
  const { tokens, targets, system, resources, messages, myKey } = table.getState(), marked = isLight() ? [] : targets.filter(id => tokens[id]);
  if (!marked.length) return false;
  const elsewhere = tr("chat.rolledOutside", { from: d.from || tr("chat.anotherProgram") });
  // damage that comes after its roll to hit isn't for those it missed
  const missed = d.part === "damage" ? missedBy(messages, myKey, labelOf(d, elsewhere)) : [], left = marked.filter(id => !missed.includes(id));
  if (!left.length) { toast(tr("chat.missedAll")); return true; }
  // names hidden there (no title came): its token isn't told either
  const roller = who && d.title ? tokenOf(who)?.id : undefined, on = onTargets(d, { system, resources, targets: left, words: { elsewhere, critical: tr("chat.critical") }, ...(roller ? { roller } : {}) });
  if (!on) return false;
  if (d.note && !d.secret) await say(saidOf({ ...d, rolls: [] }));
  if ("ask" in on) { setTargets(left); aim(on.ask); openChat(true); return true; }
  await rollOnTargets(on.roll);
  if (d.part === "hit" && d.attack && !on.roll.noDamage) whole.set(d.attack, [...(whole.get(d.attack) ?? []), Date.now()]);
  return true;
}

export async function takeOutside(d: Beyond20Roll, who: OutsideCharacter | null = null) {
  // a whisper is for those who run the table: only they can have one, and nobody's is ever shown to everyone instead
  if (d.secret && !seesHidden(table.getState().role)) throw new Error(tr("chat.whisperNotSent"));
  if (d.part === "damage" && d.attack) {
    const [dealt, ...others] = (whole.get(d.attack) ?? []).filter(at => Date.now() - at < WHOLE_FOR);
    whole.set(d.attack, others);
    if (dealt) return void toast(tr("chat.damageDealt"));
  }
  if (await onMarked(d, who)) return;
  const said = saidOf(d), rolls = (d.rolls ?? []).filter(r => r.dice);
  if (said && d.secret && !rolls.length) throw new Error(tr("chat.whisperNotSaid"));
  if (said && !d.secret) await say(said);
  if (rolls.length) await rollOutside({ name: d.name, title: d.title, ...(d.secret ? { secret: true } : {}), rolls });
}

const first = (e: Event) => { const d = (e as CustomEvent).detail; return Array.isArray(d) ? d[0] : d; };

/** Beyond20 says hello once: heard from the start of the page, or it might be missed. */
export function hearBeyond20() {
  for (const name of ["Beyond20_Loaded", "Beyond20_NewSettings"]) document.addEventListener(name, () => integrations.setState({ here: true }));
}

export function listenOutside() {
  const work = (what: () => Promise<void> | void) => { Promise.resolve().then(what).catch(err => toast((err as Error).message, "err")); };
  const hello = () => { if (integrations.getState().on) toast(tr("chat.beyond20Here")); };
  if (integrations.getState().here) hello();
  integrations.subscribe((s, before) => { if (s.here && !before.here) hello(); });
  /** What Beyond20 sends, unless it's turned off here; who it's about is known from then on. */
  const from = (name: string, take: (message: unknown, who: OutsideCharacter | null) => Promise<void> | void) => document.addEventListener(`Beyond20_${name}`, e => {
    if (!integrations.getState().here) integrations.setState({ here: true });
    if (!integrations.getState().on) return;
    work(() => { const who = characterOf(first(e)); if (who) meet(who); return take(first(e), who); });
  });
  from("RenderedRoll", async (m, who) => { const d = fromBeyond20(m); if (d) await takeOutside(d, who); });
  from("UpdateHP", async (_, who) => { if (who) await bringHp(who); });
  from("UpdateConditions", async (_, who) => { if (who) await bringConditions(who); });
  document.addEventListener("CriticalTable_Roll", e => work(async () => { const d = first(e); if (d && typeof d === "object") await takeOutside(d as OutsideRoll); }));
}
