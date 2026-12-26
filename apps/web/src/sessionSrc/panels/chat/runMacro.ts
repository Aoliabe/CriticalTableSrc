// runMacro.ts — a click on a macro: its lines, filled in with the selected token's numbers (shared/macroLines.ts), sent one after
// the other as if typed. Everything is filled in first: a name the token hasn't sends nothing.
import { fixedPart, type Macro, type Token } from "@criticaltable/shared";
import { t as tr } from "../../../i18n/i18n";
import { asksNumbers, asksToken, fillLines, type MacroLook } from "../../../shared/macroLines";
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

export async function runMacro({ lines: written }: Pick<Macro, "lines">, secret: boolean) {
  let lines = written;
  if (asksToken(lines)) {
    const t = macroToken();
    if (!t) throw new Error(tr("macros.noToken"));
    const handle = handlesNow().all.find(h => h.id === t.id)?.handle;
    if (!handle) throw new Error(tr("macros.noName"));
    const filled = fillLines(lines, handle, asksNumbers(lines) ? await numbersOf(t) : () => undefined);
    if ("missing" in filled) throw new Error(tr("macros.missing", { name: t.name, names: filled.missing.join(", ") }));
    lines = filled.lines;
  }
  for (const line of lines) await sendLine(line, secret, turn);
}
