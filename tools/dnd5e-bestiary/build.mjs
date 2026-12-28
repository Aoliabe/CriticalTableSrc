// Puts the D&D 5e example monsters (docs/examples/dnd5e-*-monsters) into one bestiary file for each edition, one monster per line.
// The keywords come from their stat blocks: type, subtype, size and challenge. Run it again after changing a monster:
//   node tools/dnd5e-bestiary/build.mjs
import { readFileSync, readdirSync, writeFileSync } from "node:fs";

const examples = new URL("../../docs/examples/", import.meta.url);
const SIZES = "Tiny|Small|Medium|Large|Huge|Gargantuan";
const capital = s => s[0].toUpperCase() + s.slice(1);

/** "Medium swarm of Tiny beasts" → Medium, [Swarm, Beast, Medium]; "Medium or Small Humanoid (Cleric)" → Medium, [Humanoid, Cleric, Medium, Small]. */
function sizeAndType(text) {
  const m = new RegExp(`^(${SIZES})(?: or (${SIZES}))? (.+?)(?: \\((.+)\\))?$`).exec(text);
  if (!m) throw new Error(`Not a size and type: ${text}`);
  const [, size, other, type, more] = m, swarm = new RegExp(`^swarm of (?:${SIZES}) (.+?)s?$`, "i").exec(type);
  const types = [...(swarm ? ["swarm", swarm[1]] : [type]), ...(more?.split(", ") ?? []).filter(x => x !== "any race")];
  return { size, keywords: [...types.map(capital), size, ...(other ? [other] : [])] };
}

/** `id`: the name of its file, that never changes: tokens find their monster by it. */
function monster(id, sheet) {
  const said = label => sheet.sections.find(s => s.title === "Monster").entries.find(e => e.label === label).value;
  const { size, keywords } = sizeAndType(said("Size and type")), cr = /^(\d+(?:\/\d+)?) \([^()]+\)$/.exec(said("Challenge"));
  if (!cr) throw new Error(`${sheet.name}: not a challenge: ${said("Challenge")}`);
  return { id, name: sheet.name, size, keywords: [...keywords, `CR ${cr[1]}`], sheet };
}

for (const year of ["2014", "2024"]) {
  const dir = new URL(`dnd5e-${year}-monsters/`, examples);
  const monsters = readdirSync(dir).map(f => monster(f.replace(/\.json$/, ""), JSON.parse(readFileSync(new URL(f, dir), "utf8")))).sort((a, b) => a.name.localeCompare(b.name, "en"));
  const head = { format: "criticaltable-bestiary", version: 1, name: `D&D 5e ${year} monsters`, system: monsters[0].sheet.system };
  const text = `${JSON.stringify(head).slice(0, -1)},"monsters":[\n${monsters.map(m => JSON.stringify(m)).join(",\n")}\n]}\n`;
  writeFileSync(new URL(`dnd5e-${year}-bestiary.json`, examples), text);
  console.log(`dnd5e-${year}-bestiary.json: ${monsters.length} monsters, ${(Buffer.byteLength(text) / 1e6).toFixed(1)} MB`);
}
