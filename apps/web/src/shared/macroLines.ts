// macroLines.ts — a macro's lines with their names filled in, before they're sent like anything typed in the chat: %Name and
// %{Name with spaces} are the token's number of that name, %Name.max a resource's most, @me the token itself and @target the
// marked targets. Before all that, what it asks: ?{Question}, ?{Question|default} and ?{Question|A|B|C}.

/** The number of that name, or undefined when the token hasn't it. */
export type MacroLook = (name: string, max: boolean) => number | undefined;

// "50%", "d%" and "2d% x" aren't names: a name comes right after its %, and no digit right before it
const NAME = /(?<!\d)%(?:\{\s*([^{}%]{1,40}?)\s*\}|([\p{L}_][\p{L}\p{N}_]*))(\.max(?![\p{L}\p{N}_]))?/gu;
const ME = /@me(?![\p{L}\p{N}_#])/giu;
const TARGET = /@target(?![\p{L}\p{N}_#])/giu;
// what's between the braces may have a %{Name with spaces} in it
const ASK = /\?\{((?:%\{[^{}]*\}|[^{}])*)\}/g;
const anyOf = (re: RegExp, line: string) => new RegExp(re.source, re.flags.replace("g", "")).test(line);

/** Whether any of these lines asks something of a token. */
export const asksToken = (lines: string[]) => lines.some(l => anyOf(NAME, l) || anyOf(ME, l));
export const asksNumbers = (lines: string[]) => lines.some(l => anyOf(NAME, l));

export const asksTargets = (lines: string[]) => lines.some(l => anyOf(TARGET, l));

/** `options`: none, the default, or two or more to choose from (the first is the usual). */
export type Question = { text: string; options: string[] };
const readQuestion = (inside: string): Question | null => {
  const [text, ...options] = inside.split("|").map(x => x.trim());
  return text ? { text, options } : null;
};
const questionKey = (text: string) => text.replace(/\s+/g, " ").toLowerCase();
/** What these lines ask, each question once: the first time it's written with something to choose from, or with a default, counts. */
export function questionsIn(lines: string[]): Question[] {
  const found = new Map<string, Question>();
  for (const m of lines.join("\n").matchAll(ASK)) {
    const q = readQuestion(m[1]!), had = q && found.get(questionKey(q.text));
    if (q && (!had || (!had.options.length && q.options.length))) found.set(questionKey(q.text), had ? { ...had, options: q.options } : q);
  }
  return [...found.values()];
}
/** The lines with the answers in place of the questions; an answer may hold a %Name, filled in after. */
export function answered(lines: string[], questions: Question[], answers: string[]): string[] {
  const said = new Map(questions.map((q, i) => [questionKey(q.text), (answers[i] ?? "").trim()]));
  return lines.map(line => line.replace(new RegExp(`([+-]\\s*)?${ASK.source}`, "g"), (whole, sign: string | undefined, inside: string) => {
    const q = readQuestion(inside), a = q && said.get(questionKey(q.text));
    if (a === null || a === undefined) return whole;
    if (!sign) return a;
    if (!a) return "";                                       // "1d20+" isn't dice
    const own = /^([+-])\s*(.+)$/.exec(a);
    return own ? `${own[1] === sign[0] ? "+" : "-"}${own[2]}` : `${sign}${a}`;
  }));
}

/** The lines to send, or the names the token hasn't (then nothing is sent). `handle`: what the chat calls the token; `targets`: the marked
 *  ones, the same. */
export function fillLines(lines: string[], handle: string, look: MacroLook, targets: string[] = []): { lines: string[] } | { missing: string[] } {
  const missing = new Set<string>();
  const filled = lines.map(line => line
    .replace(new RegExp(`([+-]\\s*)?${NAME.source}`, NAME.flags), (_m, sign: string | undefined, braced: string | undefined, bare: string | undefined, max: string | undefined) => {
      const name = (braced ?? bare)!, n = look(name, !!max);
      if (n === undefined) { missing.add(`%${name}${max ?? ""}`); return ""; }
      const whole = Math.round(n);
      if (!sign || whole >= 0) return `${sign ?? ""}${whole}`;
      return `${sign.startsWith("+") ? "-" : "+"}${-whole}`;           // "+-2" and "--2" aren't dice
    })
    .replace(/@(me|target)(?![\p{L}\p{N}_#])/giu, (_m, who: string) => (who.toLowerCase() === "me" ? `@${handle}` : targets.map(x => `@${x}`).join(" "))));
  return missing.size ? { missing: [...missing] } : { lines: filled };
}
