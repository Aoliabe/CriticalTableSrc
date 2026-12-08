// table.ts — reads wordings.csv: a key, then one column per language. Pure, so the tests can read it too.

export type Words = Record<string, Record<string, string>>;

/** CSV rows (quotes and "" inside them); the separator is whichever the header uses: "," or ";" (spreadsheets set to Portuguese often save with ";"). */
export function parseCsv(text: string): string[][] {
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);        // a byte-order mark some editors add
  const head = text.slice(0, text.search(/\r?\n|$/));
  const sep = (head.match(/;/g)?.length ?? 0) > (head.match(/,/g)?.length ?? 0) ? ";" : ",";
  const rows: string[][] = [];
  let row: string[] = [], cell = "", quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!;
    if (quoted) {
      if (c !== '"') cell += c;
      else if (text[i + 1] === '"') { cell += '"'; i++; }
      else quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === sep) { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(cell); rows.push(row); row = []; cell = "";
    } else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.filter(r => r.some(x => x.trim()));
}

/** key → language → text. Rows whose key starts with "#" are titles for whoever fills the table; empty cells are left out. */
export function readTable(text: string): Words {
  const [head = [], ...rows] = parseCsv(text);
  const langs = head.map(h => h.trim());
  const words: Words = {};
  for (const r of rows) {
    const key = r[0]?.trim();
    if (!key || key.startsWith("#")) continue;
    const w: Record<string, string> = {};
    langs.forEach((lang, i) => { if (i > 0 && lang && r[i]?.trim()) w[lang] = r[i]!; });
    words[key] = w;
  }
  return words;
}

/** The {names} a wording takes, sorted. */
export const slots = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map(m => m[1]!).sort();
