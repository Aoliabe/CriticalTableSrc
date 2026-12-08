// sheetPdf.ts — a small fillable sheet, made here: printed words, fields, a formula, and a field whose saved value is older than what
// it shows.
type Field = { name: string; x: number; y: number; w: number; shown: string; saved?: string; formula?: string };

const ROWS: [string, string, string][] = [["Luta", "total1", "10"], ["Iniciativa", "total2", "3"], ["Vontade", "total3", "-"]];
const FIELDS: Field[] = [
  ...ROWS.flatMap(([, name, total], i): Field[] => [
    { name, x: 200, y: 700 - i * 30, w: 40, shown: total, saved: name === "total1" ? "2" : undefined, formula: `event.value = this.getField("nivel").value + this.getField("treino${i}").value;` },
    { name: `treino${i}`, x: 260, y: 700 - i * 30, w: 40, shown: "2" },
  ]),
  { name: "Nome", x: 60, y: 760, w: 160, shown: "Zed the Bold" },
  { name: "nivel", x: 400, y: 740, w: 40, shown: "4" },
  { name: "ataque1", x: 60, y: 500, w: 100, shown: "Espada" }, { name: "tAtak1", x: 180, y: 500, w: 50, shown: "7" },
  { name: "dano1", x: 250, y: 500, w: 60, shown: "1d8+4" }, { name: "critico1", x: 330, y: 500, w: 50, shown: "2/x3" },
  { name: "sorte", x: 60, y: 400, w: 60, shown: "5" },
  { name: "PVs Totais", x: 60, y: 340, w: 60, shown: "24" }, { name: "PVs Atuais", x: 130, y: 340, w: 60, shown: "20" }, { name: "Energia", x: 60, y: 310, w: 60, shown: "6" },
];

const text = (s: string) => s.replace(/[\\()]/g, c => `\\${c}`);

/** Another one, with nothing to fill in. */
const PRINTED: [string, number, number][] = [
  ["STEALTH", 60, 700], ["+5", 75, 684], ["INITIATIVE", 160, 700], ["+3", 180, 684], ["Arcana +4, History +2*, Sleight of Hand -1", 60, 640], ["Bow. Ranged Weapon Attack: +6 to hit, range 80 ft.", 60, 450], ["Hit: 1d8 + 3 piercing damage.", 60, 437], ["longsword +7 [+2/-3], 1d8+4 slashing", 60, 600],
  ["You gain a +2 bonus to your next roll and the target takes 2d6 fire", 60, 500], ["damage, or half as much.", 60, 487],
];

export function sheetPdf(printed = false): Buffer {
  const objects: string[] = [];
  const add = (body: string) => objects.push(body);               // its number
  const stream = (dict: string, body: string) => `<< ${dict} /Length ${body.length} >>\nstream\n${body}\nendstream`;
  const FONT = 1, PAGE = 4, words = printed ? PRINTED : ROWS.map(([word], i): [string, number, number] => [word, 60, 703 - i * 30]), fields = printed ? [] : FIELDS;
  const page = `BT /F 12 Tf ${words.map(([word, x, y]) => `1 0 0 1 ${x} ${y} Tm (${text(word)}) Tj`).join(" ")} ET`;
  add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>");
  const first = 6, widgets = fields.map((_, i) => `${first + i * 2} 0 R`).join(" ");
  add(`<< /Type /Catalog /Pages 3 0 R /AcroForm << /Fields [${widgets}] /DR << /Font << /F ${FONT} 0 R >> >> /DA (/F 12 Tf 0 g) >> >>`);
  add(`<< /Type /Pages /Kids [${PAGE} 0 R] /Count 1 >>`);
  add(`<< /Type /Page /Parent 3 0 R /MediaBox [0 0 500 800] /Resources << /Font << /F ${FONT} 0 R >> >> /Contents 5 0 R /Annots [${widgets}] >>`);
  add(stream("", page));
  for (const [i, f] of fields.entries()) {
    const look = first + i * 2 + 1;
    add(`<< /Type /Annot /Subtype /Widget /FT /Tx /T (${text(f.name)}) /V (${text(f.saved ?? f.shown)}) /DA (/F 12 Tf 0 g) /F 4 /P ${PAGE} 0 R /Rect [${f.x} ${f.y} ${f.x + f.w} ${f.y + 18}] /AP << /N ${look} 0 R >>${f.formula ? ` /AA << /C << /S /JavaScript /JS (${text(f.formula)}) >> >>` : ""} >>`);
    add(stream(`/Type /XObject /Subtype /Form /BBox [0 0 ${f.w} 18] /Resources << /Font << /F ${FONT} 0 R >> >>`, `/Tx BMC q BT /F 12 Tf 0 g 1 0 0 1 2 5 Tm (${text(f.shown)}) Tj ET Q EMC`));
  }
  let out = "%PDF-1.7\n";
  const at: number[] = [];
  objects.forEach((body, i) => { at.push(out.length); out += `${i + 1} 0 obj\n${body}\nendobj\n`; });
  const xref = out.length;
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${at.map(n => `${String(n).padStart(10, "0")} 00000 n \n`).join("")}trailer\n<< /Size ${objects.length + 1} /Root 2 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, "latin1");
}
