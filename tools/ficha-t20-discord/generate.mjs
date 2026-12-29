// Writes the two "Ficha T20" converters: converter.src.js (finished numbers) and converter-made.src.js (the choices only, for a system
// file with grants, which does the numbers), each with the rules data it needs in it.
//   node generate.mjs <the app's rules data .json> <Tormenta20 system file .json> [system file to put it in]
// The rules data is { document: catalogue | [catalogues] }, as the app's page holds it (see README.md).
// The system file's library says what its own entries already do (their passives), so the converter doesn't count it twice.
import fs from "node:fs";
import path from "node:path";
import { minify } from "rolldown/utils";
import { fileURLToPath } from "node:url";

const [, , rulesFile, systemFile, into] = process.argv;
const here = path.dirname(fileURLToPath(import.meta.url));
const read = f => JSON.parse(fs.readFileSync(f, "utf8"));
const NAME = "Ficha T20 (Discord)", MADE = "Ficha T20, contas da mesa";

const books = Object.entries(read(rulesFile)).filter(([doc]) => !/exemplo|caseiro/i.test(doc)).flatMap(([, x]) => x);
const all = key => books.flatMap(b => b[key] ?? []);
const system0 = read(systemFile), library = system0.actions.library;

const fold = s => String(s ?? "").normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[\s-]+/g, " ").trim();
const camel = s => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^a-z0-9]+(.)?/g, (_, x) => (x ? x.toUpperCase() : ""));
/** "Name" when the id is the name in camelCase, else "Name|id". */
const named = x => (camel(x.nome) === x.id ? x.nome : x.nome + "|" + x.id);
const names = list => list.map(named).join(";");

const SKILL = Object.fromEntries(all("pericias").map(p => [p.id, p.nome]));
const ATTR = { for: "Força", des: "Destreza", con: "Constituição", int: "Inteligência", sab: "Sabedoria", car: "Carisma" };

// --- the library: which entry a power is, and what its passive gives
const powers = new Map();
for (const e of library) if (e.action?.kind === "Poder") {
  const base = fold(e.label.replace(/\s*\(.*$/, ""));
  powers.set(base, [...(powers.get(base) ?? []), e]);
}
const things = new Map(library.filter(e => ["Item", "Armadura", "Ataque"].includes(e.action?.kind)).map(e => [fold(e.label), e]));
const given = entry => {
  const out = {};
  for (const c of entry?.passive?.changes ?? []) for (const to of c.to.split(",")) out[to.trim()] = String(c.add);
  return out;
};
/** The sheet's names of a target: undefined when it isn't one name for all. */
const sheetNames = target => {
  if (target === "defesa") return ["Defesa"];
  if (target === "pericias:resistencia") return ["Fortitude", "Reflexos", "Vontade"];
  const [k, id] = target.split(":");
  if (k === "pericia" && SKILL[id]) return [SKILL[id]];
  if (k === "atributo" && ATTR[id]) return [ATTR[id]];
  if (target === "pv:maximo") return ["PV"];
  return undefined;
};

// --- modifiers
const OPS = { bonus: "b", somarAtributo: "s", definirValor: "d", passoDano: "p", margemAmeaca: "m", multiplicadorCritico: "x", substituirAtributo: "u", dadoExtra: "e",
  concederTreinamento: "t", concederProficiencia: "f", concederHabilidade: "h", concederArma: "a", alterarCategoriaItem: "c" };
const WANTED = /^(pv:maximo|pm:maximo|pm:atributoChave|defesa(:limiteDesArmaduraPesada)?|deslocamento(:.*)?|atributo:.*|pericias?:.*|carga:limite|cd:magia(:.*)?|penalidadeArmadura|ataque(:(corpoACorpo|distancia))?|dano(:(corpoACorpo|distancia))?|critico)$/;
// only while something is on, against something, or in a use the sheet doesn't know of: left to the player
const PASSING = /interruptor|efeitoAtivo\(|condicaoAtiva|cargas\(|doVinculo|montaria|temParceiro|jogada\.(magia|alvo|itemCategoria|uso|comFerramenta|classe|pericia)|jogada\.arma\.(segundaCabeca|feitaPorMim|deRaca)|Dono|contarEm|contarItens|poderItensVestidos|imunePorOutraFonte/;
const passing = x => PASSING.test(String(x ?? "").replace(/nao (interruptor|efeitoAtivo|condicaoAtiva)\((?:[^()]|\([^()]*\))*\)/g, "sim"));
const short = x => (typeof x === "string" ? x.replace(/\s+/g, " ").trim() : x);

/** The numbers of a power or an item, as short rows: [operator, target, value, when, more]. */
function rows(owner, entry) {
  if (owner.ativacao && owner.ativacao.tipo !== "passiva") return [];
  const covers = given(entry), out = [];
  for (const e of owner.efeitos ?? []) {
    if (e.aplicaEm || e.duracao) continue;
    for (const m of e.modificadores ?? []) {
      const op = OPS[m.operador];
      if (!op || (m.alvo && !WANTED.test(m.alvo))) continue;
      const when = [...(e.quando ?? []), ...(m.quando ?? [])];
      if (when.some(q => q.contra || q.interruptor || passing(q.expressao))) continue;
      if ([m.valor, m.passos, m.dados, m.maximo].some(passing)) continue;
      const q = when.map(w => (when.length > 1 ? "(" + w.expressao + ")" : w.expressao)).join(" e ");
      let row;
      if (op === "b") {
        const to = sheetNames(m.alvo ?? ""), has = to?.every(n => n in covers) ? covers[to[0]] : undefined;
        row = [op, m.alvo, short(m.valor), q];
        if (has !== undefined) {
          // ours gives it: what's left is the difference, nothing when ours is a formula
          row.push(/^[+-]?\d+$/.test(has) ? Number(has) : "=");
          for (const n of to) delete covers[n];
        }
      } else if (op === "s") row = [op, m.alvo, m.atributo, q, short(m.maximo)];
      else if (op === "d") row = [op, m.alvo, short(m.valor), q];
      else if (op === "p") row = [op, m.alvo, short(m.passos ?? m.valor ?? 1), q];
      else if (op === "m" || op === "x") row = [op, m.alvo, short(m.valor), q];
      else if (op === "u") row = [op, m.alvo, m.para, q, m.de, m.opcional ? 1 : undefined];
      else if (op === "e") row = [op, m.alvo, short(m.dados), q];
      else if (op === "t") row = [op, m.pericia, 0, q];
      else if (op === "f") row = [op, m.proficiencia, 0, q];
      else if (op === "h") row = [op, m.habilidade, 0, q, (m.seJaPossui ?? []).filter(x => x.operador === "bonus" && WANTED.test(x.alvo)).map(x => ["b", x.alvo, short(x.valor), ""])];
      else if (op === "a") row = [op, m.item, m.quantidade ?? 1, q];
      else if (op === "c") {
        if (!/^arma\.(dano|proficiencia)$/.test(m.campo)) continue;
        row = [op, m.campo.slice(5), short(m.valor), q, short(m.filtro ?? "item.base == '" + m.item + "'"), m.somenteSeMaior ? 1 : undefined];
      }
      if (op === "h" && !row[4].length) row.pop();
      while (row.length > 3 && (row.at(-1) === undefined || row.at(-1) === "")) row.pop();
      out.push(row);
    }
  }
  return out;
}

// --- powers
const abilities = all("habilidades");
const counted = new Set([...JSON.stringify(books).matchAll(/contar\('([^']+)'\)/g)].map(m => m[1]));
const dependents = new Set([...JSON.stringify(books).matchAll(/contarDependentes\('([^']+)'\)/g)].map(m => m[1]));
const raceOf = {};
for (const r of all("racas")) for (const h of [...(r.habilidades ?? []), ...(r.variantes ?? []).flatMap(v => v.habilidades ?? [])]) raceOf[h] ??= r.nome;
const classOf = Object.fromEntries(all("classes").map(c => [c.id, c.nome]));
const GROUP = { habilidadeClasse: "c", poderRacial: "r", poderOrigem: "o", outro: "x" };
const POWERS = { c: [], r: [], o: [], p: [], x: [] }, MODS = {}, FROM = {}, GIVES = {}, PICKS = {}, TAGS = {}, KEYS = {}, PASSIVE = [], unmatched = [];
for (const h of abilities) {
  POWERS[GROUP[h.tipo] ?? "p"].push(h);
  const same = powers.get(fold(h.nome.replace(/\s*\(.*$/, ""))) ?? [];
  const exact = same.find(e => fold(e.label) === fold(h.nome));
  const about = [raceOf[h.id], classOf[h.classe], ...(h.classes ?? []).map(c => classOf[c])].filter(Boolean).map(fold);
  const entry = exact ?? (same.length === 1 && !/\(/.test(h.nome) ? same[0] : same.find(e => about.some(a => fold(e.label.match(/\((.*)\)$/)?.[1]).includes(a))));
  if (entry && fold(entry.label) !== fold(h.nome)) FROM[h.id] = entry.label;
  if (!entry) unmatched.push(h.id);
  if (entry?.passive?.changes) PASSIVE.push(h.id);
  const m = rows(h, entry);
  if (m.length) MODS[h.id] = m;
  const pick = (h.parametros ?? []).filter(p => p.concedeEscolhido).map(p => p.id);
  if (pick.length) PICKS[h.id] = pick.join();                // the power chosen in it comes too
  if (h.concede?.length) GIVES[h.id] = h.concede.map(c => (typeof c === "string" ? c : c.habilidade ?? c.id)).filter(Boolean).join();
  const tags = (h.tags ?? []).filter(t => counted.has(t));
  if (h.tipo === "poderTormenta" && counted.has("poderTormenta")) tags.push("poderTormenta");
  if (counted.has(h.grupo)) tags.push(h.grupo);
  for (const m of JSON.stringify(h.preRequisitos ?? []).matchAll(/possui\('([^']+)'\)/g)) if (dependents.has(m[1])) tags.push("dep:" + m[1]);
  if (h.distincao && h.grupo !== "marcaDeDistincao") tags.push("dist:" + h.distincao);
  if (tags.length) for (const t of new Set(tags)) (TAGS[t] ??= []).push(h.id);
  if (h.atributoChaveMagia) KEYS[h.id] = h.atributoChaveMagia;
}
for (const t in TAGS) TAGS[t] = TAGS[t].join();

// --- races, classes, origins, gods
const attrs = a => Object.entries(a?.fixos ?? {}).map(([k, v]) => k + v).join();
const choice = a => (a?.escolha ? [a.escolha.valor ?? 1, (a.escolha.exceto ?? []).join()] : 0);
const RACES = {};
for (const r of all("racas")) RACES[r.id] = [r.nome, attrs(r.atributos), choice(r.atributos), r.tamanho ?? "medio", r.deslocamento ?? 9, (r.habilidades ?? []).join(),
  (r.variantes ?? []).map(v => [v.id, v.nome, v.grupo ?? "", attrs(v.atributos), choice(v.atributos), v.tamanho ?? 0, v.deslocamento ?? 0, (v.habilidades ?? []).join()]),
  Object.fromEntries((r.gruposDeVariante ?? []).map(g => [g.id, g.padrao ?? ""])), r.vezesHabilidade ?? 0];
const CLASSES = {};
for (const c of all("classes")) CLASSES[c.id] = [c.nome, c.varianteDe ?? "", c.pv.inicial, c.pv.porNivel, c.pm.porNivel, c.pm.atributo ?? "",
  c.magias?.atributoChave ?? "", c.magias?.atributoChavePorParametro ?? 0, (c.proficiencias ?? []).join(),
  (c.progressao ?? []).filter(p => p.habilidades?.length).map(p => p.nivel + ":" + p.habilidades.map(h => (typeof h === "string" ? h : h.id ?? h.habilidade)).join()).join(";"), c.magias?.tipo ?? ""];
const ORIGINS = {};
for (const o of all("origens")) ORIGINS[o.id] = [o.nome, o.poderUnico ?? "", o.beneficios?.escolhaDoMestre || o.regional || o.especial ? 1 : 0];

// --- items
const LETTER = { corpoACorpo: "c", arremesso: "a", disparo: "d", leve: "l", umaMao: "u", duasMaos: "d" };
const WEAPONS = [], GEAR = [], WORN = [], IMODS = {}, IPASSIVE = [];
for (const i of all("itens")) {
  const entry = things.get(fold(i.nome)), m = rows(i, entry);
  if (m.length) IMODS[i.id] = m;
  if (entry?.passive?.changes) IPASSIVE.push(i.id);
  if (i.arma && !i.protecao) {   // a shield is armour, though one can hit with it
    const a = i.arma;
    WEAPONS.push([named(i), a.proficiencia ?? "", LETTER[a.proposito] ?? "", LETTER[a.empunhadura] ?? "", a.dano ?? "0", a.critico?.margem ?? 20, a.critico?.multiplicador ?? 2,
      (a.tiposDano ?? []).join(), a.alcance ?? "", (a.habilidades ?? []).map(h => (typeof h === "string" ? h : h.id)).join(), (a.familias ?? []).join(), i.espacos ?? 1,
      i.categoria === "armaNatural" ? "n" : "", a.somaForcaNoDano === true ? 1 : a.somaForcaNoDano === false ? 0 : ""].join("|").replace(/^([^|]*)\|/, (s, n) => (named(i).includes("|") ? s : n + "||")));
  } else if (i.protecao) {
    WORN.push([i.nome, camel(i.nome) === i.id ? "" : i.id, i.categoria === "escudo" ? "e" : i.protecao.peso === "pesada" ? "p" : "l", i.protecao.defesa ?? 0, Math.abs(i.protecao.penalidade ?? 0), i.espacos ?? 1].join("|"));
  } else GEAR.push([i.nome, camel(i.nome) === i.id ? "" : i.id, i.espacos === 1 ? "" : i.espacos ?? ""].join("|").replace(/\|+$/, ""));
}

// --- the weapon mods the library has, to use them by name when they do the same
const WMODS = {};
for (const e of library) if (e.action?.kind === "Modificação" && / \(arma\)$/.test(e.label)) WMODS[e.label.replace(/ \(arma\)$/, "")] = e.passive?.fields ?? {};

const tables = {};
for (const t of all("tabelas")) if (JSON.stringify([MODS, IMODS]).includes("tabela('" + t.id + "'")) tables[t.id] = t.valores ?? t.limiares ?? t.linhas ?? t;
/** Our entries' names for the powers, short: "id~Fonte" is the power's own name and " (Fonte)". */
const nameOf = Object.fromEntries(abilities.map(h => [h.id, h.nome]));
const shortFrom = from => Object.entries(from).map(([id, label]) => (label.startsWith(nameOf[id] + " (") ? id + "~" + label.slice(nameOf[id].length + 2, -1) : id + "|" + label)).join(";");
const DATA = {
  powers: Object.fromEntries(Object.entries(POWERS).map(([k, v]) => [k, names(v)])), from: shortFrom(FROM), mods: MODS, gives: GIVES, picks: PICKS, tags: TAGS, keys: KEYS, passive: PASSIVE.join(),
  races: RACES, classes: CLASSES, origins: ORIGINS, gods: names(all("divindades")), skills: names(all("pericias")), tables,
  weapons: WEAPONS.join(";"), armour: WORN.join(";"), gear: GEAR.join(";"), itemMods: IMODS, itemPassive: IPASSIVE.join(), weaponMods: WMODS,
  improvements: names([...all("melhorias"), ...all("materiais"), ...all("encantos")]),
  spells: all("magias").map(m => named(m) + "|".repeat(camel(m.nome) === m.id ? 2 : 1) + m.circulo + "|" + (m.escola ?? "")).join(";"),
  states: names([...all("condicoes"), ...all("doencas"), ...all("tiposParceiro")]),
};
/** The source with its data in it. A table's converter has 200,000 characters at most: the code goes in minified, under its first lines of comment. */
async function build(from, to, data) {
  const lines = "{\n" + Object.entries(data).map(([k, v]) => "  " + k + ": " + JSON.stringify(v)).join(",\n") + "\n}";
  const source = fs.readFileSync(path.join(here, from), "utf8").replace(/\r\n/g, "\n"), [data0] = source.match(/\/\*DATA\*\/ \{\}/);
  const head = source.slice(0, source.indexOf("const DATA")), small = await minify("converter.js", source.slice(head.length).replace(data0, "__DATA__"), { module: false, compress: { unused: false }, mangle: { toplevel: false }, codegen: true });
  if (small.errors?.length) throw new Error(JSON.stringify(small.errors));
  const code = head + small.code.replace("__DATA__", () => lines) + "\n";
  if (code.length > 200000) throw new Error(`${to} is too long: ${code.length} characters`);
  fs.writeFileSync(path.join(here, to), code);
  return code;
}
const code = await build("converter.src.js", "ficha-t20-converter.js", DATA);

// --- the second one: names, and what the system file's own entries let one choose; numbers only for what it has no entry for
const sorted = (sort, names) => library.find(e => e.sort === sort && names.some(n => fold(n) === fold(e.label) || fold(n + " (" + sort + ")") === fold(e.label)))?.label;
const ASKS = {};
for (const e of library) for (const s of e.grants?.steps ?? []) for (const p of s.pick ?? [])
  (ASKS[e.label] ??= []).push([(s.level ?? 1) + "|" + p.title, p.does ?? "entry", p.n ?? 1, ...(!p.from ? [] : p.does !== "number" ? [p.from] : /\+1$/.test(p.from[0]) ? [] : [Number(p.from[0].split(" ").pop())])]);
const TRAINS = {};
for (const h of abilities) for (const e of h.efeitos ?? []) for (const m of e.modificadores ?? []) if (m.operador === "concederTreinamento") {
  const p = /^\{param\('([^']+)'\)\}$/.exec(m.pericia ?? "")?.[1];
  if (p) (TRAINS[h.id] ??= []).push(p);
}
const slim = (text, n) => text.split(";").map(l => { const c = l.split("|"); return [c[0], c[1] ?? "", ...[n].flat().map(x => c[x] ?? "")].join("|").replace(/\|+$/, ""); }).join(";");
const DATA2 = {
  model: { ...system0.models[0].sheet }, powers: DATA.powers, from: FROM, gives: GIVES, picks: PICKS, trains: TRAINS, paths: ["caminhoDoArcanista"], asks: ASKS,
  races: Object.fromEntries(Object.entries(RACES).map(([id, [name, attrs, , , move, powers, variants]]) => {
    const from = sorted("Raça", [name]), kinds = variants.map(([v, n, , a, , , , p]) => { const own = from ? undefined : sorted("Raça", [n, name + " (" + n + ")"]); return [v, n, own ?? "", ...(from || own ? [] : [a, p])]; });
    return [id, from ? { from, variants: kinds } : kinds.some(k => k[2]) ? { name, variants: kinds } : { name, attrs, move, powers, variants: kinds }];
  })),
  classes: Object.fromEntries(Object.entries(CLASSES).map(([id, [name, , first, each, pm, key, , , , powers]]) => {
    const from = sorted("Classe", [name]);
    return [id, from ? { from } : { name, pv: [first, each], pm, key, powers }];
  })),
  origins: Object.fromEntries(Object.entries(ORIGINS).map(([id, [name, power]]) => { const from = sorted("Origem", [name]); return [id, from ? { from } : { name, power }]; })),
  gods: DATA.gods, skills: DATA.skills, weapons: slim(DATA.weapons, 12), armour: slim(DATA.armour, [5, 2]), gear: DATA.gear, itemPassive: IPASSIVE, weaponMods: Object.keys(WMODS),
  improvements: DATA.improvements, spells: slim(DATA.spells, 2), states: DATA.states,
};
const madeCode = library.some(e => e.grants) ? await build("converter-made.src.js", "ficha-t20-made-converter.js", DATA2) : "";
if (madeCode) {
  const bare = o => Object.values(o).filter(x => !x.from && !x.variants?.some(v => v[2])).map(x => x.name).join(", ");
  console.log(MADE + ":", madeCode.length, "characters. No entry of ours: races", bare(DATA2.races) + "; classes", bare(DATA2.classes) + "; origins", Object.values(DATA2.origins).filter(x => !x.from).length);
}
for (const [k, v] of Object.entries(DATA)) process.stdout.write(k + " " + JSON.stringify(v).length + "  ");
console.log("\n" + code.length, "characters;", unmatched.length, "powers with no library entry;", PASSIVE.length, "with a passive of ours");
if (process.env.OUT) fs.writeFileSync(process.env.OUT, JSON.stringify({ unmatched, FROM, PASSIVE: PASSIVE.map(id => [id, MODS[id]]), tables, TAGS, GIVES }, null, 1));

if (into) {
  const raw = fs.readFileSync(into, "utf8"), system = JSON.parse(raw), indent = raw.match(/^\{\r?\n(\s+)"/)?.[1];
  system.converters = [...(system.converters ?? []).filter(c => c.name !== NAME && c.name !== MADE), { name: NAME, code }, ...(madeCode ? [{ name: MADE, code: madeCode }] : [])];
  fs.writeFileSync(into, indent ? JSON.stringify(system, null, indent) : JSON.stringify(system));
  console.log("in", path.basename(into) + ":", system.converters.map(c => c.name + " " + c.code.length).join(", "));
}
