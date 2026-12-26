// runMacro.ts — a click on a macro: its lines, filled in with the selected token's numbers (shared/macroLines.ts), sent one after
// the other as if typed. What it asks comes first (MacroAsk.tsx), and everything is filled in before: a name the token hasn't sends nothing.
import { fixedPart, type Macro, type Token } from "@criticaltable/shared";
import { t as tr } from "../../../i18n/i18n";
import { answered, asksNumbers, asksTargets, asksToken, fillLines, questionsIn, type MacroLook, type Question } from "../../../shared/macroLines";
import { selectedToken } from "../../engine/tokens/selection";
import { mayEdit, ownResources, table } from "../../store/tableStore";
import { sheetOfToken } from "../sheets/sheetValues";
import { handlesNow, sendLine } from "./send";

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** The selected token, when it's one I may use; else my own character's here (the only one). */
export function macroToken(): Token | null {
  const { tokens, myKey } = table.getState(), selected = tokens[selectedToken() ?? ""];
  if (selected && mayEdit(selected)) return selected;
  const own = Object.values(tokens).filter(t => t.character && t.owner === myKey && mayEdit(t));
  return own.length === 1 ? own[0]! : null;
}

/** As the roll pop-up's formulas: what the token has now of a resource, then its sheet's number, then what a roll of it adds. */
async function numbersOf(t: Token): Promise<MacroLook> {
  const sheet = await sheetOfToken(t.id), resources = ownResources(t);
  return (name, max) => {
    const r = resources.find(x => same(x.name, name)), v = r && t.res?.[r.id];
    if (max) return v?.m ?? undefined;
    if (v && (v.v ?? v.m) !== null) return (v.v ?? v.m)!;
    const n = sheet.numberOf(name);
    if (n !== undefined) return n;
    const roll = sheet.rollables.find(x => x.roll && x.kind !== "damage" && (same(x.label, name) || x.aka?.some(a => same(a, name))));
    return roll && fixedPart(roll.roll);
  };
}

// The server takes 6 messages in 4 seconds from a window (chat.sockets.ts): a longer macro waits its turn.
const BURST = 5, BURST_MS = 4300;
let sent: number[] = [];
async function turn() {
  for (;;) {
    const now = Date.now();
    sent = sent.filter(at => now - at < BURST_MS);
    if (sent.length < BURST) { sent.push(now); return; }
    await new Promise(r => setTimeout(r, sent[0]! + BURST_MS - now));
  }
}

/** The token and the targets these lines need; throws what's missing. */
function whoFor(lines: string[]) {
  const { all } = handlesNow(), handleOf = (id: string) => all.find(h => h.id === id)?.handle;
  const t = asksToken(lines) ? macroToken() : null, { targets, tokens } = table.getState();
  if (!t && asksToken(lines)) throw new Error(tr("macros.noToken"));
  const handle = t ? handleOf(t.id) : "";
  if (handle === undefined) throw new Error(tr("macros.noName"));
  const marked = asksTargets(lines) ? targets.filter(id => tokens[id]).map(handleOf) : [];
  if (asksTargets(lines) && !marked.length) throw new Error(tr("macros.noTargets"));
  if (marked.includes(undefined)) throw new Error(tr("macros.targetNoName"));
  return { t, handle, targets: marked as string[] };
}

/** `ask`: puts the macro's questions to whoever clicked it; null: they gave up, and nothing is sent. */
export async function runMacro({ lines: written }: Pick<Macro, "lines">, secret: boolean, ask: (q: Question[]) => Promise<string[] | null>) {
  let lines = written;
  const questions = questionsIn(lines);
  if (questions.length) {
    whoFor(answered(lines, questions, []));                  // say what's missing before asking
    const answers = await ask(questions);
    if (!answers) return;
    lines = answered(lines, questions, answers).filter(l => l.trim());
  }
  const { t, handle, targets } = whoFor(lines);
  if (t || targets.length) {
    const filled = fillLines(lines, handle, t && asksNumbers(lines) ? await numbersOf(t) : () => undefined, targets);
    if ("missing" in filled) throw new Error(tr("macros.missing", { name: t!.name, names: filled.missing.join(", ") }));
    lines = filled.lines;
  }
  for (const line of lines) await sendLine(line, secret, turn);
}
