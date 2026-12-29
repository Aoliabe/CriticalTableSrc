// "Ficha T20" (the Tormenta20 sheet for Discord) → a CriticalTable sheet with the lines of the Tormenta20 model sheet.
// A table's converter: see docs/sheet-converter-script.md. Its file (tipoDocumento "ficha") holds the choices only: the race,
// each level's class, the powers, the base attributes. Here the rules are applied to them and the finished numbers written.
// Made by generate.mjs from converter.src.js: change that one.
const DATA = /*DATA*/ {};

// --- names: "Nome" (its id is the name in camelCase) or "Nome|id"
const fold = s => String(s ?? "").normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();
const camel = s => fold(s).replace(/[^a-z0-9]+(.)?/g, (_, x) => (x ? x.toUpperCase() : ""));
const table = (text, of) => new Map(text.split(";").map(l => { const [name, id, ...rest] = l.split("|"); return [id || camel(name), of ? of(name, rest) : name]; }));
const ATTRS = [["for", "Força"], ["des", "Destreza"], ["con", "Constituição"], ["int", "Inteligência"], ["sab", "Sabedoria"], ["car", "Carisma"]];
const ATTR = Object.fromEntries(ATTRS);
const SKILLS = [["acrobacia", "des"], ["adestramento", "car"], ["atletismo", "for"], ["atuacao", "car"], ["cavalgar", "des"], ["conhecimento", "int"], ["cura", "sab"],
  ["diplomacia", "car"], ["enganacao", "car"], ["fortitude", "con"], ["furtividade", "des"], ["guerra", "int"], ["iniciativa", "des"], ["intimidacao", "car"],
  ["intuicao", "sab"], ["investigacao", "int"], ["jogatina", "car"], ["ladinagem", "des"], ["luta", "for"], ["misticismo", "int"], ["nobreza", "int"], ["oficio", "int"],
  ["percepcao", "sab"], ["pilotagem", "des"], ["pontaria", "des"], ["reflexos", "des"], ["religiao", "sab"], ["sobrevivencia", "sab"], ["vontade", "sab"]];
const SAVES = ["fortitude", "reflexos", "vontade"], WITH_PENALTY = ["acrobacia", "furtividade", "ladinagem"];
const CRAFTS = { artesao: "Artesão" };
const SIZE = { minusculo: 5, pequeno: 2, medio: 0, grande: -2, enorme: -5, colossal: -10 };
const PROFS = { simples: "Armas simples", marcial: "Armas marciais", armasMarciais: "Armas marciais", armasMarciaisCorpoACorpo: "Armas marciais corpo a corpo", armasDeFogo: "Armas de fogo",
  armasDeFogoLevesEUmaMao: "Armas de fogo leves e de uma mão", armadurasLeves: "Armaduras leves", armadurasPesadas: "Armaduras pesadas", escudos: "Escudos" };
const REACH = { toque: "Toque", curto: "Curto", medio: "Médio", longo: "Longo" };
const DAMAGE = { corte: "Corte", impacto: "Impacto", perfuracao: "Perfuração", essencia: "Essência", acido: "Ácido" };

// --- the sheet's columns, as in the model
const TRAINING = "=2+2*min(1,floor(%Nível/7))+2*min(1,floor(%Nível/15))+2*min(1,floor(%Nível/22))";
const column = (name, type, list) => ({ name, type, ...(list ? { options: [], list } : {}) });
const ARMOUR = [{ name: "Defesa", type: "number", total: true }, { name: "Penalidade", type: "number", total: true }, { name: "Espaços", type: "number", total: "all" }];
const GEAR = [{ name: "Vestido", type: "check", total: true }, { name: "Quantidade", type: "number", blank: 1 }, { name: "Espaços", type: "number" },
  { name: "TOTAL", type: "number", total: "all", formula: "=%Quantidade*%Espaços" }];
const LOAD = { label: "Carga", value: "=%{Equipamento.TOTAL}+%{Ataques.Espaços}+%{Armadura e Escudo.Espaços}+floor(%{Dinheiro.Peso})", max: "=10+2*max(0,%Força)+min(0,%Força)",
  text: "Espaços do que você leva; moedas, pela coluna Por espaço em Dinheiro (1.000 ocupam 1).\nAcima do limite: sobrecarregado, penalidade de armadura –5 e deslocamento –3m. Nunca mais que o dobro do limite." };
const WORN = { label: "Itens vestidos", value: "=%{Equipamento.Vestido}", max: 4,
  text: "Marque Vestido só nos itens com benefício em regras: no máximo quatro contam. A caixa do item liga ou desliga os bônus dele." };
const MONEY = [{ name: "Quantidade", type: "number" }, { name: "Por espaço", type: "number", blank: 1000 }, { name: "Peso", type: "number", total: "all", formula: "=%Quantidade/%{Por espaço}" }];
const TABS = { Personagem: "Personagem", Atributos: "Personagem", "Armadura e Escudo": "Personagem", Deslocamento: "Personagem", Proficiências: "Personagem", Perícias: "Perícias",
  Ataques: "Ataques", Habilidades: "Poderes", Poderes: "Poderes", Equipamento: "Itens", Dinheiro: "Itens" };
const ATTACK = [column("Bônus Ataque", "number"), column("Dano", "number"), column("Dano Extra", "number"), column("Crítico", "number"), column("Multiplicador", "number"),
  column("Tipo de Dano", "choice", "@damage"), column("Perícia utilizada", "choice", "@attacks"), column("Alcance", "choice", "Alcance"),
  column("Atributo no dano", "choice", "Atributo"), column("Efeito", "choice", "@effects"), column("Custo", "number"), { name: "Espaços", type: "number", total: "all" }];
const POWER = [column("Tipo", "choice", "Poder"), column("Fonte", "text"), column("Execução", "choice", "Execução"), column("Custo PM", "number"), column("Custo PV", "number"),
  column("Pré-requisito", "text"), column("Efeito", "choice", "@effects"), column("Cura", "number"), column("Dano", "number"), column("Dano Extra", "number"),
  column("Bônus Ataque", "number"), column("Perícia utilizada", "choice", "@attacks")];
const SPELL = [column("Tipo", "choice", "Tipo de Magia"), column("Círculo", "choice", "Círculo"), column("Escola", "choice", "Escola"), column("CD", "number"),
  column("Execução", "choice", "Execução"), column("Alcance", "choice", "Alcance"), column("Alvo", "text"), column("Área", "text"), column("Duração", "choice", "Duração"),
  column("Resistência", "choice", "Resistência"), column("Efeito", "choice", "@effects"), column("Dano", "number")];

// --- the rules' small language: 2 + piso(nivel / 2), em(jogada.arma.base, ['lanca']) e nao possui('x')
const TOKEN = /\s*(?:(\d+(?:\.\d+)?)|'([^']*)'|([\p{L}_][\p{L}\d_]*(?:\.[\p{L}_][\p{L}\d_]*)*)|(==|!=|>=|<=|[-+*/()[\],<>]))/uy;
const parsed = new Map();
function tokens(text) {
  if (parsed.has(text)) return parsed.get(text);
  const out = [];
  let at = 0;
  while (at < text.length && /\S/.test(text.slice(at))) {
    TOKEN.lastIndex = at;
    const m = TOKEN.exec(text);
    if (!m) throw new Error("expressão: " + text);
    out.push(m[1] !== undefined ? { v: Number(m[1]) } : m[2] !== undefined ? { v: m[2] } : m[3] ? { id: m[3] } : { op: m[4] });
    at = TOKEN.lastIndex;
  }
  parsed.set(text, out);
  return out;
}
/** `names(id)` gives a name's value, `calls[id]` its function. What isn't known throws: that number is left out and told. */
function evaluate(text, names, calls) {
  const t = tokens(text);
  let i = 0;
  const is = x => t[i] && (t[i].op === x || t[i].id === x), take = x => is(x) && !!++i;
  const need = x => { if (!take(x)) throw new Error("expressão: " + text); };
  const list = end => { const out = []; while (!is(end)) { out.push(either()); if (!take(",")) break; } need(end); return out; };
  function atom() {
    if (take("(")) { const v = either(); need(")"); return v; }
    if (take("[")) return list("]");
    if (take("-")) return -atom();
    const k = t[i++];
    if (!k || k.op) throw new Error("expressão: " + text);
    if ("v" in k) return k.v;
    if (!take("(")) return names(k.id);
    const args = list(")");
    if (!Object.hasOwn(calls, k.id)) throw new Error(k.id);
    return calls[k.id](...args);
  }
  function times() { let v = atom(); for (;;) if (take("*")) v *= atom(); else if (take("/")) v /= atom(); else return v; }
  function plus() { let v = times(); for (;;) if (take("+")) v += times(); else if (take("-")) v -= times(); else return v; }
  function compare() {
    const v = plus();
    for (const [op, f] of [["==", (a, b) => a === b], ["!=", (a, b) => a !== b], [">=", (a, b) => a >= b], ["<=", (a, b) => a <= b], [">", (a, b) => a > b], ["<", (a, b) => a < b]])
      if (take(op)) return f(v, plus());
    return v;
  }
  function not() { return take("nao") ? !not() : compare(); }
  function both() { let v = not(); while (take("e")) { const w = not(); v = v && w; } return v; }
  function either() { let v = both(); while (take("ou")) { const w = both(); v = v || w; } return v; }
  const v = either();
  if (i < t.length) throw new Error("expressão: " + text);
  return v;
}

function accepts(data) {
  return !!data && data.tipoDocumento === "ficha" && !!data.atributosBase && Array.isArray(data.niveis);
}

function convert(data) {
  const arr = v => (Array.isArray(v) ? v : []), csv = s => (s ? String(s).split(",") : []);
  const cut = (s, n) => ((s = String(s)).length <= n ? s : s.slice(0, n - 1) + "…"), sign = n => (n < 0 ? "" + n : "+" + n);
  const notes = [], skipped = new Set(), unknown = new Set();

  // --- the rules' tables
  const POWERS = new Map(), GROUP = new Map();
  for (const g in DATA.powers) for (const [id, name] of table(DATA.powers[g])) { POWERS.set(id, name); GROUP.set(id, g); }
  const SKILL = table(DATA.skills), GODS = table(DATA.gods), IMPROVE = table(DATA.improvements), STATES = table(DATA.states);
  const SPELLS = table(DATA.spells, (name, [circle, school]) => ({ name, circle: Number(circle), school }));
  const WEAPONS = table(DATA.weapons, (name, [prof, use, hold, dice, crit, mult, types, reach, traits, families, spaces, natural, strength]) => ({ name, prof, use, hold, dice, crit: Number(crit),
    mult: Number(mult), types: csv(types), reach, traits: csv(traits), families: csv(families), spaces: Number(spaces), natural: !!natural, strength }));
  const ARMOURS = table(DATA.armour, (name, [kind, defence, penalty, spaces]) => ({ name, kind, defence: Number(defence), penalty: Number(penalty), spaces: Number(spaces) }));
  const THINGS = table(DATA.gear, (name, [spaces]) => ({ name, spaces: spaces ? Number(spaces) : 1 }));
  const FROM = new Map(DATA.from.split(";").map(l => { const [id, source] = l.split("~"); return source ? [id, POWERS.get(id) + " (" + source + ")"] : l.split("|"); }));
  const passive = new Set(csv(DATA.passive)), itemPassive = new Set(csv(DATA.itemPassive));
  /** An id nobody named: "peleDeFerro" → "Pele de ferro". */
  const plain = id => { const s = String(id).replace(/([a-z])([A-Z0-9])/g, "$1 $2").toLowerCase(); return s.charAt(0).toUpperCase() + s.slice(1); };
  const nameIn = (map, id) => { const v = map.get(id); if (v === undefined) unknown.add(plain(id)); return v?.name ?? v ?? plain(id); };
  const skillName = id => { const [k, craft] = String(id).split(":"); return k !== "oficio" ? SKILL.get(k) ?? plain(k) : craft ? "Ofício (" + (CRAFTS[craft] ?? plain(craft)) + ")" : "Ofício"; };
  const skillId = x => (typeof x === "string" ? x : x?.id === "oficio" && x.tipoOficio ? "oficio:" + x.tipoOficio : x?.id);

  // --- race, classes
  const race = data.raca ?? {}, [raceName, raceAttrs, raceChoice, raceSize, raceMove, racePowers, variants, groups, times] = DATA.races[race.id] ?? [race.id ? nameIn(new Map(), race.id) : "", "", 0, "medio", 9, "", [], {}, 0];
  const chosen = race.escolhas ?? {};
  const kinds = [variants.find(v => v[0] === race.variante), ...Object.entries(groups).map(([g, std]) => variants.find(v => v[2] === g && v[0] === (chosen[g] ?? std)))].filter(Boolean);
  const levels = data.niveis.map(n => n.classe).filter(Boolean), level = Math.max(1, levels.length), counts = {};
  for (const c of levels) counts[c] = (counts[c] ?? 0) + 1;
  const classLevel = id => Object.entries(counts).reduce((n, [c, k]) => n + (c === id || DATA.classes[c]?.[1] === id ? k : 0), 0);
  for (const c in counts) if (!DATA.classes[c]) unknown.add(plain(c));

  // --- powers: the race's, the classes' by level, the origin's, those in the file, and those these give
  const file = arr(data.habilidades).filter(h => h?.id), used = new Set(), have = [];
  const add = (id, how) => {
    const mine = file.find(h => h.id === id && !used.has(h));
    if (mine) used.add(mine);
    have.push({ id, params: mine?.parametros ?? {}, how });
  };
  for (const id of [...csv(racePowers), ...kinds.flatMap(k => csv(k[7]))]) for (let k = 0; k < (times?.[id] ?? 1); k++) add(id, "race");
  for (const c in counts) for (const step of (DATA.classes[c]?.[9] ?? "").split(";")) {
    const [at, ids] = step.split(":");
    if (ids && Number(at) <= counts[c]) for (const id of ids.split(",")) add(id, "class");
  }
  const origin = data.origem ?? {}, book = DATA.origins[origin.id];
  if (book?.[1] && book[2]) add(book[1], "origin");
  for (const h of file) if (!used.has(h)) have.push({ id: h.id, params: h.parametros ?? {}, how: h.obtidaPor?.tipo ?? h.obtidaPor });
  for (const id of arr(origin.poderes)) if (!have.some(h => h.id === (id?.id ?? id))) have.push({ id: id?.id ?? id, params: id?.parametros ?? {}, how: "origin" });

  // --- what's worn and held
  const items = arr(data.inventario?.itens).filter(i => i?.base).map(i => ({ ...i, weapon: WEAPONS.get(i.base), armour: ARMOURS.get(i.base), on: i.estado === "vestido" || i.estado === "empunhado" }));
  const suit = items.find(i => i.armour && i.armour.kind !== "e" && i.estado === "vestido"), shield = items.find(i => i.armour?.kind === "e" && i.on);
  const held = items.filter(i => i.estado === "empunhado"), arms = held.filter(i => i.weapon);
  const handsUsed = held.reduce((n, i) => n + (String(i.mao).startsWith("duas") || i.weapon?.hold === "d" ? 2 : 1), 0);

  // --- the evaluator's names
  const attr = Object.fromEntries(ATTRS.map(([a]) => [a, Number(data.atributosBase[a]) || 0]));
  const trained = new Set([...arr(data.periciasTreinadas), ...arr(origin.pericias)].map(skillId).filter(Boolean));
  const profs = Object.keys(counts).flatMap(c => csv(DATA.classes[c]?.[8]));
  const has = id => have.some(h => h.id === id), count = tag => { const ids = csv(DATA.tags[tag]); return have.filter(h => ids.includes(h.id)).length; };
  let speed = raceMove, weaponProf = new Map();
  const circle = id => { const n = classLevel(id); return id === "vassalo" ? (n >= 20 ? 5 : n >= 16 ? 4 : n >= 11 ? 3 : n >= 6 ? 2 : 1) : id === "bardo" || id === "druida" ? Math.min(4, 1 + Math.floor((n - 2) / 4)) : Math.min(5, 1 + Math.floor((n - 1) / 4)); };
  const profOf = (id, w) => weaponProf.get(id) ?? w?.prof;
  /** Where a weapon's proficiency comes from: how many times it's had. */
  const sources = id => {
    const w = WEAPONS.get(id), p = profOf(id, w);
    if (!w) return 0;
    return (p === "simples" || w.natural ? 1 : 0) + profs.filter(x => x === id || w.families.includes(x) || (p === "marcial" && (x === "armasMarciais" || x === "marcial" || (x === "armasMarciaisCorpoACorpo" && w.use === "c")))
      || (p === "fogo" && (x === "armasDeFogo" || (x === "armasDeFogoLevesEUmaMao" && w.hold !== "d")))).length;
  };
  const calls = {
    nivelClasse: classLevel, atr: a => { if (!(a in attr)) throw new Error("atr"); return attr[a]; }, piso: Math.floor, teto: Math.ceil, maximo: Math.max, minimo: Math.min, se: (c, a, b) => (c ? a : b ?? 0),
    possui: has, contar: count, contarDependentes: id => count("dep:" + id), poderesDaDistincao: id => count("dist:" + id),
    possuiComParametro: (id, p, v) => have.some(h => h.id === id && [h.params[p]].flat().includes(v)), paramDe: (id, p) => have.find(h => h.id === id)?.params[p] ?? "",
    em: (x, list) => { const l = [list].flat(); return Array.isArray(x) ? x.some(v => l.includes(v)) : l.includes(x); }, circuloMaximo: circle,
    tabela: (id, n) => { const rows = DATA.tables[id]; return rows[Math.max(...Object.keys(rows).map(Number).filter(k => k <= n))] ?? 0; },
    vestindo: x => (x === "armadura" ? !!suit : x === "armaduraPesada" ? suit?.armour.kind === "p" : x === "armaduraLeve" ? suit?.armour.kind === "l" : x === "escudo" ? !!shield : items.some(i => i.base === x && i.on)),
    empunhando: x => (x === "escudo" ? !!shield : x === "arma" ? arms.length > 0 : held.some(i => i.base === x)),
    armasEmpunhadas: k => arms.filter(i => !k || i.weapon.hold === { leve: "l", umaMao: "u", duasMaos: "d" }[k]).length, maosTotais: () => 2, maosLivres: () => Math.max(0, 2 - handsUsed),
    proficiente: id => sources(id) > 0, fontesDeProficiencia: sources, treinado: id => trained.has(id), interruptor: () => false, efeitoAtivo: () => false, condicaoAtiva: () => false,
  };
  const names = extra => id => {
    if (extra && Object.hasOwn(extra, id)) return extra[id];
    if (id === "nivel") return level;
    if (id === "patamar") return level >= 17 ? 4 : level >= 11 ? 3 : level >= 5 ? 2 : 1;
    if (id === "deslocamento") return speed;
    if (id === "deslocamentoRaca") return raceMove;
    if (id === "maosLivres") return calls.maosLivres();
    if (id === "raca") return race.id ?? "";
    if (id === "devocao") return data.devocao?.deus ?? "";
    if (id === "energia") return data.devocao?.energia ?? "";
    throw new Error(id);
  };
  /** A value of a row: a number, or an expression. */
  const value = (v, from, extra) => (typeof v !== "string" ? v ?? 0 : evaluate(v, names(extra), { ...calls, param: p => from.params?.[p] ?? "" }));
  const fill = (text, from, extra) => String(text ?? "").replace(/\{([^{}]*)\}/g, (_, x) => value(x, from, extra));

  // --- what those give: other powers, training, proficiencies
  const gained = [];
  for (let k = 0; k < have.length && k < 200; k++) {
    const h = have[k];
    for (const id of [...csv(DATA.gives[h.id]), ...csv(DATA.picks[h.id]).flatMap(p => h.params?.[p] ?? []).filter(x => POWERS.has(x))]) if (!has(id)) have.push({ id, params: {}, how: "given" });
    for (const [op, target, , when, extra] of DATA.mods[h.id] ?? []) if (op === "h") try {
      if (when && !value(when, h)) continue;
      const id = fill(target, h);
      if (!has(id)) have.push({ id, params: h.params ?? {}, how: h.how });
      else if (have.find(x => x.id === id).how !== "given") for (const r of extra ?? []) gained.push([h, r]);
    } catch { skipped.add(h.id); }
  }
  // the numbers, with who gives them: of the powers, and of what's worn or held
  const rows = [...have.flatMap(h => (DATA.mods[h.id] ?? []).map(r => [h, r])), ...gained,
    ...items.flatMap(i => { const from = { id: i.base, item: i, params: i.parametros ?? {} }; return (DATA.itemMods[i.base] ?? []).filter(r => i.on || r[1] === "carga:limite").map(r => [from, r]); })];
  const forWeapon = r => /^(ataque|dano|critico)(:|$)/.test(r[1] ?? "") || r[0] === "c" || /jogada\.arma|item\./.test(r.join(" "));
  const applies = ([from, r], extra) => { try { return !r[3] || !!value(r[3], from, extra); } catch { skipped.add(from.id); return false; } };
  for (const x of rows) if ("tf".includes(x[1][0]) && applies(x)) try {
    for (const id of [fill(x[1][1], x[0])].flatMap(csv)) if (id) (x[1][0] === "t" ? trained.add(id) : profs.push(id));
  } catch { skipped.add(x[0].id); }
  const active = new Set();                               // whose passive, in the library, counts now
  /** The rows of an operator and a target, worked out: each { from, target, n }. */
  const sum = (ops, test) => {
    const out = [];
    for (const x of rows) {
      const [from, r] = x;
      if (!ops.includes(r[0]) || forWeapon(r)) continue;
      try {
        const target = fill(r[1], from);
        if (!test(target) || !applies(x)) continue;
        if (r[0] === "u") { out.push({ from, target, to: r[2], de: r[4], optional: !!r[5] }); continue; }
        let n = r[0] === "s" ? attr[r[2]] : value(r[2], from);
        if (r[0] === "s" && r[4] !== undefined) n = Math.min(n, value(r[4], from));
        if (typeof n !== "number" || Number.isNaN(n)) throw new Error("número");
        // the library's entry gives it, with its box: only the difference is written
        const ours = r[0] === "b" ? r[4] : undefined;
        if (ours !== undefined) active.add(from.item ?? from);
        out.push({ from, target, n, rest: ours === undefined ? n : ours === "=" ? 0 : n - ours });
      } catch { skipped.add(from.id); }
    }
    return out;
  };
  const total = list => list.reduce((n, x) => n + x.n, 0), written = list => list.reduce((n, x) => n + x.rest, 0);
  const swap = (test, base) => sum("u", test).filter(x => ATTR[x.to] && (!x.de || x.de === base)).reduce((best, x) => (!x.optional || attr[x.to] > attr[best] ? x.to : best), base);

  // --- attributes: the race's, those it lets choose, then the powers'
  const free = raceChoice || kinds.map(k => k[4]).find(Boolean);
  for (const pair of [raceAttrs, ...kinds.map(k => k[3])].flatMap(csv)) attr[pair.slice(0, 3)] += Number(pair.slice(3));
  if (free) for (const a of arr(chosen.atributos)) if (a in attr && !csv(free[1]).includes(a)) attr[a] += free[0];
  const shown = { ...attr };
  for (const [a] of ATTRS) { const more = sum("b", t => t === "atributo:" + a); shown[a] = attr[a] + written(more); attr[a] += total(more); }

  // --- the key attribute of each class's spells
  const keyOf = c => {
    const k = DATA.classes[c];
    if (!k?.[10]) return undefined;
    const by = k[7], v = by && have.find(h => h.id === by.habilidade)?.params[by.parametro];
    return (by && by.mapa[v]) || (k[6] in ATTR ? k[6] : undefined);
  };
  const casters = Object.keys(counts).filter(keyOf).sort((a, b) => counts[b] - counts[a]);
  const file1 = arr(data.magias).filter(m => m?.id);
  const powerKey = id => have.map(h => (Object.values(h.params ?? {}).flat().includes(id) ? DATA.keys[h.id] : undefined)).find(Boolean);
  const key = (casters.length ? keyOf(casters[0]) : undefined) ?? file1.map(m => powerKey(m.id)).find(Boolean);

  // --- resources
  const life = swap(t => t === "pv:maximo", "con");
  let pv = 0, pm = 0;
  levels.forEach((c, i) => { const k = DATA.classes[c]; if (k) { pv += Math.max(1, (i ? k[3] : k[2]) + attr[life]); pm += k[4]; } });
  for (const c in counts) { const by = DATA.classes[c]?.[5]; if (by) { const a = by === "atributoChave" ? swap(t => t === "pm:atributoChave", keyOf(c)) : by; pm += attr[a] ?? 0; } }
  pv += written(sum("bs", t => t === "pv:maximo"));
  pm += written(sum("bs", t => t === "pm:maximo"));

  // --- movement
  const moves = {}, WAYS = { natacao: "Aquático", voo: "Voo", escalada: "Escalada", escavacao: "Escavação" };
  for (const k of kinds) if (k[6]) speed = k[6];
  for (const x of sum("d", t => t === "deslocamento")) speed = x.n;
  speed += total(sum("b", t => t === "deslocamento"));
  for (const x of sum("d", t => /^deslocamento:/.test(t))) { const w = x.target.slice(13); moves[w] = Math.max(moves[w] ?? 0, x.n); }
  for (const x of sum("b", t => /^deslocamento:/.test(t))) { const w = x.target.slice(13); if (moves[w]) moves[w] += x.n; }

  // --- defence: 10 + Destreza (none above the limit in heavy armour) + the armour's column + the rest
  const quick = swap(t => t === "defesa", "des"), heavy = suit?.armour.kind === "p";
  const limit = total(sum("b", t => t === "defesa:limiteDesArmaduraPesada"));
  let defence = "=10" + (heavy ? "+min(" + limit + ",%" + ATTR[quick] + ")" : "+%" + ATTR[quick]) + "+%{Armadura e Escudo.Defesa}";
  const guard = written(sum("bs", t => t === "defesa"));
  if (guard) defence += sign(guard);

  // --- skills
  const relief = written(sum("b", t => t === "penalidadeArmadura"));
  const size = kinds.map(k => k[5]).find(Boolean) || raceSize;
  const crafts = [...trained].filter(id => id.startsWith("oficio:"));
  const skillRows = SKILLS.flatMap(([id, a]) => (id === "oficio" ? (crafts.length ? crafts : trained.has(id) ? [id] : []).map(c => [c, a]) : [[id, a]]));
  const skills = skillRows.map(([id, base]) => {
    const kind = id.split(":")[0], a = swap(t => t === "pericia:" + id || t === "pericia:" + kind, base), worn = WITH_PENALTY.includes(kind);
    const mine = t => t === "pericia:" + id || t === "pericia:" + kind || t === "pericias:todas" || t === "pericias:atributo:" + a || (t === "pericias:resistencia" && SAVES.includes(kind));
    const rest = written(sum("bs", mine)) + (kind === "furtividade" ? SIZE[size] ?? 0 : 0);
    const train = trained.has(id), sum0 = attr[a] + Math.floor(level / 2) + (train ? (level < 7 ? 2 : level < 15 ? 4 : 6) : 0) + rest;
    return { label: skillName(id), roll: sign(sum0), parts: [{ label: a.toUpperCase(), of: ATTR[a] }, { label: "½ nível", value: "=floor(%Nível/2)" }, { label: "treino", value: TRAINING, check: true, on: train },
      { label: "outros", value: rest }, ...(worn ? [{ label: "penalidade", value: "=-max(0,%{Armadura e Escudo.Penalidade}" + (relief ? sign(relief) : "") + ")" }] : [])] };
  });

  // --- attacks: one per weapon, with what changes it as modifications
  const attacks = [], gear = [];
  const natural = [];
  for (const x of rows) if (x[1][0] === "a" && applies(x)) try { natural.push({ id: fill(x[1][1], x[0]), n: value(x[1][2], x[0]) }); } catch { skipped.add(x[0].id); }
  const changes = rows.filter(x => x[1][0] === "c");
  const itemNames = (id, w) => ({ "item.base": id, "item.arma.familias": w.families, "item.arma.dano": w.dice, "item.arma.proposito": { c: "corpoACorpo", a: "arremesso", d: "disparo" }[w.use] });
  const alter = (id, w) => {
    let dice = w.dice;
    for (const x of changes) try {
      const extra = itemNames(id, w);
      if (!value(x[1][4], x[0], extra) || !applies(x, extra)) continue;
      const v = value(x[1][2], x[0], extra);
      if (x[1][1] === "proficiencia") { if (v === "simples" || w.prof === "exotica") weaponProf.set(id, v); }
      else dice = v;
    } catch { skipped.add(x[0].id); }
    return dice;
  };
  const attack = (id, w, item) => {
    const dice = alter(id, w), first = dice !== w.dice;
    const extra = { ...itemNames(id, w), "jogada.arma.base": id, "jogada.arma.proposito": itemNames(id, w)["item.arma.proposito"], "jogada.arma.leve": w.hold === "l", "jogada.arma.agil": w.traits.includes("agil"),
      "jogada.arma.alongada": w.traits.includes("alongada"), "jogada.arma.categoria": profOf(id, w), "jogada.arma.natural": w.natural && id !== "desarmado", "jogada.arma.desarmado": id === "desarmado",
      "jogada.arma.empunhadura": { l: "leve", u: "umaMao", d: "duasMaos" }[w.hold] ?? "", "jogada.arma.familias": w.families, "jogada.arma.tiposDano": w.types, "jogada.arma.magica": arr(item?.encantos).length > 0,
      "jogada.arma.mao": item?.mao ?? "", "jogada.arma.escudo": false, "jogada.critico": false };
    const mods = [], seen = new Set();
    const push = m => { const n = typeof m === "string" ? m : m.label; if (mods.length < 12 && !seen.has(n)) { seen.add(n); mods.push(m); } };
    for (const m of [...arr(item?.melhorias), ...(item?.material ? [item.material] : []), ...arr(item?.encantos)]) push(cut(nameIn(IMPROVE, m?.id ?? m), 80));
    const melee = w.use === "c", strong = melee || w.use === "a" || w.strength === "1";
    const byPower = new Map();
    for (const x of rows) {
      const [from, r] = x;
      if (!forWeapon(r) || r[0] === "c" || (from.item && from.item !== item)) continue;
      try {
        const [t, where] = fill(r[1], from, extra).split(":");
        if (!/^(ataque|dano|critico)$/.test(t) || (where && where !== (melee ? "corpoACorpo" : "distancia")) || !applies(x, extra)) continue;
        const f = byPower.get(from) ?? { hit: 0, dmg: 0, dice: "", steps: 0, crit: 0, mult: 0 };
        if (r[0] === "u") {
          const base = r[4] ?? "for";
          if (!(r[2] in attr) || (t === "dano" && !strong) || (t === "ataque" && base !== (melee ? "for" : "des") && r[4])) continue;
          const d = attr[r[2]] - attr[t === "ataque" ? (melee ? "for" : "des") : "for"];
          if (r[5] && d <= 0) continue;
          if (t === "ataque") f.hit += d; else f.dmg += d;
        } else if (r[0] === "e") f.dice += "+" + fill(r[2], from, extra);
        else {
          let n = r[0] === "s" ? attr[r[2]] : value(r[2], from, extra);
          if (r[0] === "s" && r[4] !== undefined) n = Math.min(n, value(r[4], from, extra));
          if (typeof n !== "number" || Number.isNaN(n)) throw new Error("número");
          if (r[0] === "p") f.steps += n; else if (r[0] === "m") f.crit += n; else if (r[0] === "x") f.mult += n; else if (t === "ataque") f.hit += n; else if (t === "dano") f.dmg += n;
        }
        byPower.set(from, f);
      } catch { skipped.add(from.id); }
    }
    for (const [from, f] of byPower) {
      const fields = { ...(f.hit ? { "Bônus Ataque": sign(f.hit) } : {}), ...(f.dmg ? { "Dano Extra": sign(f.dmg) } : {}), ...(f.steps ? { Dano: sign(f.steps) } : f.dice ? { Dano: f.dice } : {}),
        ...(f.crit ? { Crítico: sign(-f.crit) } : {}), ...(f.mult ? { Multiplicador: sign(f.mult) } : {}) };
      if (!Object.keys(fields).length) continue;
      const name = from.item ? "Regra da arma" : nameIn(POWERS, from.id), ours = DATA.weaponMods[name];
      // the library's own modification when it does the same
      const same = ours && Object.keys(ours).length === Object.keys(fields).length && Object.keys(fields).every(k => fields[k] === ours[k]);
      push(same ? name + " (arma)" : { label: cut(name, 80), passive: { fields } });
      if (f.steps && f.dice) push({ label: cut(name + " (dados)", 80), passive: { fields: { Dano: f.dice } } });
    }
    if (item && sources(id) === 0) push({ label: "Sem proficiência", passive: { fields: { "Bônus Ataque": "-5" } } });
    // a weapon of the table's library brings its own numbers; the cells are for one that isn't there
    const cells = { "Bônus Ataque": 0, Dano: dice, "Dano Extra": 0, Crítico: w.crit, Multiplicador: w.mult, ...(DAMAGE[w.types[0]] ? { "Tipo de Dano": DAMAGE[w.types[0]] } : {}),
      "Perícia utilizada": melee ? "Luta" : "Pontaria", ...(REACH[w.reach] ? { Alcance: REACH[w.reach] } : {}), "Atributo no dano": strong ? "Força" : "Nenhum", Espaços: item ? w.spaces : 0 };
    if (first && !w.natural) push({ label: "Dano alterado", passive: { fields: { Dano: "=" + dice } } });
    attacks.push({ label: cut(item?.nome || w.name, 80), ...(w.natural ? {} : { from: w.name }), ...(item?.descricao ? { text: cut(item.descricao, 1500) } : {}), cells, ...(mods.length ? { mods } : {}) });
  };
  const fists = WEAPONS.get("desarmado");
  for (const i of items) if (i.weapon) {
    attack(i.base, i.weapon, i);
    if (i.quantidade > 1) gear.push({ label: cut((i.nome || i.weapon.name) + " (reserva)", 80), cells: { Quantidade: i.quantidade - 1, Espaços: i.weapon.spaces } });
  }
  for (const { id } of natural) if (WEAPONS.has(id)) { if (!attacks.some(a => a.label === WEAPONS.get(id).name)) attack(id, WEAPONS.get(id)); } else unknown.add(plain(id));
  if (fists && alter("desarmado", fists) !== fists.dice) attack("desarmado", fists);

  // --- armour and gear
  const improved = i => [...arr(i.melhorias), ...(i.material ? [i.material] : []), ...arr(i.encantos)].map(m => cut(nameIn(IMPROVE, m?.id ?? m), 80)).slice(0, 12);
  const said = i => ({ ...(i.descricao ? { text: cut(i.descricao, 1500) } : {}), ...(improved(i).length ? { mods: improved(i) } : {}) });
  const armour = items.filter(i => i.armour).map(i => ({ label: cut(i.nome || i.armour.name, 80), from: i.armour.name, ...said(i), check: true, on: i === suit || i === shield,
    cells: { Espaços: i.armour.spaces },
    action: { kind: "Armadura", fields: { Tipo: { e: "Escudo", l: "Armadura leve", p: "Armadura pesada" }[i.armour.kind], Defesa: i.armour.defence, Penalidade: i.armour.penalty } } }));
  for (const i of items) if (!i.weapon && !i.armour) {
    const known = THINGS.get(i.base), stored = i.magiaArmazenada?.id, name = known?.name ?? nameIn(THINGS, i.base), box = itemPassive.has(i.base);
    gear.push({ label: cut((i.nome || name) + (stored ? " (" + nameIn(SPELLS, stored) + ")" : ""), 80), from: name, ...said(i),
      cells: { Quantidade: i.quantidade ?? 1, Espaços: known?.spaces ?? 1, ...(i.estado === "vestido" && (box || DATA.itemMods[i.base]) ? { Vestido: true } : {}) },
      ...(box ? { check: true, on: active.has(items.find(x => x === i)) } : {}) });
  }

  // --- spells
  const spells = [[], [], [], [], []], keyName = a => "%" + (ATTR[a] ?? "{Atributo-chave}");
  for (const m of file1) {
    const s = SPELLS.get(m.id), by = m.obtidaPor ?? {}, own = counts[by.id] ? keyOf(by.id) : DATA.keys[by.id] ?? (by.tipo === "classe" ? undefined : powerKey(m.id)), more = written(sum("b", t => t === "cd:magia" || (!!s && t === "cd:magia:" + s.school)));
    const cd = more || (own && own !== key) ? { CD: "=10+floor(%Nível/2)+" + (own && own !== key ? keyName(own) : "%{Atributo-chave}") + (more ? sign(more) : "") } : {};
    const c = Math.min(5, Math.max(1, s?.circle ?? 1));
    spells[c - 1].push({ label: cut(m.nome || nameIn(SPELLS, m.id), 80), from: s?.name ?? plain(m.id), cells: { Círculo: String(c), ...cd } });
  }

  // --- the powers' lines
  const VALUES = [SKILL, WEAPONS, SPELLS, ARMOURS, THINGS, POWERS];
  const worth = v => { if (typeof v !== "string") return typeof v === "number" ? String(v) : ""; if (ATTR[v]) return ATTR[v]; if (v.startsWith("oficio:")) return skillName(v); if (PROFS[v]) return PROFS[v];
    for (const map of VALUES) if (map.has(v)) return map.get(v).name ?? map.get(v); return plain(v); };
  const abilities = [], powers = [], lines = new Set();
  for (const h of have) {
    const group = GROUP.get(h.id);
    if (group === "x" && h.how === "given") continue;
    const name = nameIn(POWERS, h.id).replace(/ \(classe\)$/, ""), picked = Object.values(h.params ?? {}).flat().map(worth).filter(Boolean).join(", ");
    const label = cut(picked && !/\(/.test(name) ? name + " (" + picked + ")" : name, 80);
    if (lines.has(label)) continue;
    lines.add(label);
    ("rcx".includes(group ?? "-") || h.how === "race" || h.how === "class" || h.how === "given" ? abilities : powers).push({ label, from: FROM.get(h.id) ?? name, ...(passive.has(h.id) ? { check: true, on: active.has(h) } : {}) });
  }
  if (data.configuracao?.regrasOpcionais?.defesaEpica) powers.unshift({ label: "Defesa Épica", from: "Defesa Épica", check: true, on: true });

  // --- the rest
  const state = data.estado ?? {}, who = data.identidade ?? {}, coins = data.inventario?.moedas ?? {};
  const more = (list, of) => arr(list).map(of).filter(Boolean).join(", ");
  const temp = list => arr(list).reduce((n, x) => n + (Number(x?.valor) || 0), 0);
  const stated = x => nameIn(STATES, x?.id ?? x);
  const tell = (title, text) => { if (text) notes.push(title + ": " + text + "."); };
  if (temp(state.pvTemporarios)) tell("PV temporários", temp(state.pvTemporarios));
  if (temp(state.pmTemporarios)) tell("PM temporários", temp(state.pmTemporarios));
  if (state.danoNaoLetal) tell("Dano não letal", state.danoNaoLetal);
  tell("Condições", more(state.condicoes, stated));
  tell("Doenças", more(data.doencas ?? state.doencas, d => stated(d) + (d?.estagio ? " (estágio " + d.estagio + ")" : "")));
  tell("Efeitos ativos no app, não contados aqui", more(data.efeitosAtivos ?? state.efeitosAtivos, e => { const id = e?.id ?? e?.habilidade ?? e?.origem ?? e; return typeof id === "string" ? POWERS.get(id) ?? SPELLS.get(id)?.name ?? plain(id) : ""; }));
  tell("Parceiros", more(data.parceiros, p => (p?.nome ?? "Parceiro") + (arr(p?.tipos).length ? " (" + more(p.tipos, t => stated(t?.tipo) + (t?.patamar ? " " + t.patamar : "")) + ")" : "")));
  if (arr(data.alteracoesPermanentes).length) notes.push("Alterações permanentes do app: confira, não foram contadas.");
  if (suit && ((heavy && !profs.includes("armadurasPesadas"))) || (shield && !profs.includes("escudos"))) notes.push("Armadura ou escudo sem proficiência: a penalidade vale para mais testes, veja a regra.");
  if (skipped.size) tell("Bônus que dependem do momento, não contados", [...skipped].map(id => POWERS.get(id) ?? WEAPONS.get(id)?.name ?? THINGS.get(id)?.name ?? plain(id)).join(", "));
  if (unknown.size) tell("Fora dos livros que este conversor conhece", [...unknown].join(", "));
  for (const [title, text] of [["Conceito", who.conceito], ["Aparência", who.aparencia], ["Histórico", who.historico]]) if (text) notes.push("\n" + title + "\n" + cut(text, 6000));

  const line = (label, v) => ({ label, ...(v ? { value: cut(v, 200) } : {}) });
  const power = { columns: 1, fields: POWER, addable: true, kind: "Poder", look: { width: 6 } };
  const circleOf = c => ({ title: "Magias de " + c + "º círculo", columns: 1, fields: SPELL, addable: true, kind: "Magia", look: { width: 6 }, entries: spells[c - 1] });
  const set = sum("d", t => t === "carga:limite"), room = total(sum("bs", t => t === "carga:limite"));
  const profLines = [...new Set(["Armas simples", "Armaduras leves", ...profs.map(worth)])];
  const ways = Object.entries(moves).filter(([w, n]) => WAYS[w] && n), name = cut(who.nomeCompleto || who.apelido || data.nome || "Personagem", 80);
  const god = data.devocao?.deus;
  return {
    format: "criticaltable-sheet", name, system: "Tormenta20", look: { width: 7, background: "#000000", text: "#f2eded", page: "#000000" },
    sections: [
      { title: "Personagem", look: { width: 6 }, entries: [line("Jogador", who.jogador), line("Raça", [raceName, ...kinds.map(k => k[1])].filter(Boolean).join(", ")),
        line("Origem", origin.id ? book?.[0] ?? nameIn(new Map(), origin.id) : ""), line("Classe", Object.entries(counts).map(([c, n]) => (DATA.classes[c]?.[0] ?? plain(c)) + " " + n).join(", ")),
        { label: "Nível", value: level, say: true }, ...(god ? [line("Divindade", nameIn(GODS, god))] : []), { label: "Experiência", ...(state.xp ?? data.xp ? { value: state.xp ?? data.xp } : {}), say: true },
        { label: "PV", value: state.pv ?? pv, max: pv }, { label: "PM", value: state.pm ?? pm, max: pm }, { label: "Defesa", value: defence, say: true },
        ...(key ? [{ label: "Atributo-chave", value: "=%" + ATTR[key] }] : []), { ...LOAD, max: set.length ? set[0].n : LOAD.max + (room ? sign(room) : "") }, WORN] },
      { title: "Atributos", columns: 3, look: { width: 6 }, entries: ATTRS.map(([a, label]) => ({ label, value: shown[a], roll: sign(shown[a]) })) },
      { title: "Armadura e Escudo", fields: ARMOUR, labels: { value: "Armadura ou escudo" }, look: { width: 6 }, addable: true, kind: "Armadura", entries: armour },
      { title: "Perícias", look: { width: 12 }, entries: skills },
      { title: "Deslocamento", fields: [column("Terrestre", "number"), column("Aquático", "number"), ...["Voo", "Escalada", "Escavação"].filter(w => ways.some(([k]) => WAYS[k] === w)).map(w => column(w, "number"))],
        look: { width: 3 }, addable: true, entries: [{ label: "Metros", cells: { Terrestre: speed, ...Object.fromEntries(ways.map(([w, n]) => [WAYS[w], n])) } }] },
      { title: "Proficiências", columns: 1, fields: [column("Proficiência", "text")], addable: true, look: { width: 3 }, entries: profLines.map(label => ({ label })) },
      { title: "Ataques", columns: 1, fields: ATTACK, addable: true, kind: "Ataque", look: { width: 12 }, entries: attacks },
      { title: "Habilidades", ...power, entries: abilities }, { title: "Poderes", ...power, entries: powers },
      circleOf(1), circleOf(2), circleOf(3), circleOf(4), circleOf(5),
      { title: "Equipamento", fields: GEAR, labels: { value: "Equipamento" }, addable: true, look: { width: 6, rows: 3 }, kind: "Item", entries: gear },
      { title: "Dinheiro", fields: MONEY, labels: { value: "Moeda" }, addable: true, look: { width: 6 },
        entries: [["T$", coins.prata], ["TO$", coins.ouro], ["TC", coins.cobre]].filter(([l, n]) => n || l !== "TC").map(([label, n]) => ({ label, ...(n ? { cells: { Quantidade: n } } : {}) })) },
    ].map(s => ({ ...s, tab: TABS[s.title] ?? "Magias" })),
    ...(notes.length ? { notes: notes.join("\n").trim() } : {}),
  };
}
