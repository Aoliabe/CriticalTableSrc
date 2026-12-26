// macroLines.ts — a macro's lines with their names filled in, before they're sent like anything typed in the chat: %Name and
// %{Name with spaces} are the token's number of that name, %Name.max a resource's most, and @me the token itself.

/** The number of that name, or undefined when the token hasn't it. */
export type MacroLook = (name: string, max: boolean) => number | undefined;

// "50%", "d%" and "2d% x" aren't names: a name comes right after its %, and no digit right before it
const NAME = /(?<!\d)%(?:\{\s*([^{}%]{1,40}?)\s*\}|([\p{L}_][\p{L}\p{N}_]*))(\.max(?![\p{L}\p{N}_]))?/gu;
const ME = /@me(?![\p{L}\p{N}_#])/giu;
const anyOf = (re: RegExp, line: string) => new RegExp(re.source, re.flags.replace("g", "")).test(line);

/** Whether any of these lines asks something of a token. */
export const asksToken = (lines: string[]) => lines.some(l => anyOf(NAME, l) || anyOf(ME, l));
export const asksNumbers = (lines: string[]) => lines.some(l => anyOf(NAME, l));

/** The lines to send, or the names the token hasn't (then nothing is sent). `handle`: what the chat calls the token. */
export function fillLines(lines: string[], handle: string, look: MacroLook): { lines: string[] } | { missing: string[] } {
  const missing = new Set<string>();
  const filled = lines.map(line => line
    .replace(new RegExp(`([+-]\\s*)?${NAME.source}`, NAME.flags), (_m, sign: string | undefined, braced: string | undefined, bare: string | undefined, max: string | undefined) => {
      const name = (braced ?? bare)!, n = look(name, !!max);
      if (n === undefined) { missing.add(`%${name}${max ?? ""}`); return ""; }
      const whole = Math.round(n);
      if (!sign || whole >= 0) return `${sign ?? ""}${whole}`;
      return `${sign.startsWith("+") ? "-" : "+"}${-whole}`;           // "+-2" and "--2" aren't dice
    })
    .replace(ME, () => `@${handle}`));
  return missing.size ? { missing: [...missing] } : { lines: filled };
}
