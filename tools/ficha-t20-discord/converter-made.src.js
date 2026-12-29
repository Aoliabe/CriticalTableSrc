// "Ficha T20" (the Tormenta20 sheet for Discord) → a CriticalTable sheet as one made here: what the player chose, on the table's own
// model sheet. The system file adds the numbers and abilities of the race, the classes and the powers (docs/system-file.md, Grants).
// A table's converter: see docs/sheet-converter-script.md. Its file (tipoDocumento "ficha") holds the choices only.
// Made by generate.mjs from converter-made.src.js: change that one.
const DATA = /*DATA*/ {};

// --- names: "Nome" (its id is the name in camelCase) or "Nome|id"
const fold = s => String(s ?? "").normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();
const camel = s => fold(s).replace(/[^a-z0-9]+(.)?/g, (_, x) => (x ? x.toUpperCase() : ""));
const table = (text, of) => new Map(text.split(";").map(l => { const [name, id, ...rest] = l.split("|"); return [id || camel(name), of ? of(name, rest) : name]; }));
const ATTRS = [["for", "Força"], ["des", "Destreza"], ["con", "Constituição"], ["int", "Inteligência"], ["sab", "Sabedoria"], ["car", "Carisma"]];
const ATTR = Object.fromEntries(ATTRS), CRAFTS = { artesao: "Artesão" };

function accepts(data) {
  return !!data && data.tipoDocumento === "ficha" && !!data.atributosBase && Array.isArray(data.niveis);
}

function convert(data) {
  const arr = v => (Array.isArray(v) ? v : []), csv = s => (s ? String(s).split(",") : []), same = (a, b) => fold(a) === fold(b);
  const cut = (s, n) => ((s = String(s)).length <= n ? s : s.slice(0, n - 1) + "…"), sign = n => (n < 0 ? "" + n : "+" + n);
  const notes = [], unknown = new Set(), apart = [];
  const POWERS = new Map(), GROUP = new Map();
  for (const g in DATA.powers) for (const [id, name] of table(DATA.powers[g])) { POWERS.set(id, name); GROUP.set(id, g); }
  const SKILL = table(DATA.skills), GODS = table(DATA.gods), IMPROVE = table(DATA.improvements), STATES = table(DATA.states);
  const spaced = (name, [spaces, kind]) => ({ name, kind, spaces: spaces ? Number(spaces) : 1 });
  const WEAPONS = table(DATA.weapons, spaced), ARMOURS = table(DATA.armour, spaced), THINGS = table(DATA.gear, spaced);
  const SPELLS = table(DATA.spells, (name, [circle]) => ({ name, circle: Number(circle) }));
  /** An id nobody named: "peleDeFerro" → "Pele de ferro". */
  const plain = id => { const s = String(id).replace(/([a-z])([A-Z0-9])/g, "$1 $2").toLowerCase(); return s.charAt(0).toUpperCase() + s.slice(1); };
  const nameIn = (map, id) => { const v = map.get(id); if (v === undefined) unknown.add(plain(id)); return v?.name ?? v ?? plain(id); };
  const craft = id => CRAFTS[id] ?? plain(id);
  const skillId = x => (typeof x === "string" ? x : x?.id === "oficio" && x.tipoOficio ? "oficio:" + x.tipoOficio : x?.id);
  const skillName = id => { const [k, of] = String(id).split(":"); return k === "oficio" && of ? "Ofício (" + craft(of) + ")" : SKILL.get(k) ?? plain(k); };
  const worth = v => {
    if (typeof v !== "string") return typeof v === "number" ? String(v) : "";
    if (ATTR[v]) return ATTR[v];
    if (v.startsWith("oficio:")) return skillName(v);
    for (const map of [SKILL, WEAPONS, SPELLS, ARMOURS, THINGS, POWERS]) if (map.has(v)) return map.get(v).name ?? map.get(v);
    return plain(v);
  };

  // --- the model sheet, filled in
  const sheet = JSON.parse(JSON.stringify(DATA.model)), section = title => sheet.sections.find(s => same(s.title, title));
  const all = () => sheet.sections.flatMap(s => s.entries), line = label => all().find(e => same(e.label, label));
  const put = (label, v) => { const e = line(label); if (e && v !== undefined && v !== null && v !== "") e.value = typeof v === "string" ? cut(v, 200) : v; };
  const into = (title, entry) => { section(title)?.entries.push(entry); return entry; };
  const trained = new Set();
  const train = id => {
    if (!id || trained.has(id)) return;
    trained.add(id);
    const base = line(SKILL.get(String(id).split(":")[0]) ?? "");
    if (!base) { unknown.add(skillName(id)); return; }
    let e = base;
    if (id.includes(":")) { e = JSON.parse(JSON.stringify(base)); e.label = cut(skillName(id), 80); const list = section("Perícias").entries; list.splice(list.indexOf(base) + 1, 0, e); }
    for (const p of e.parts ?? []) if (p.check && same(p.label, "treino")) p.on = true;
  };
  for (const [a, label] of ATTRS) put(label, Number(data.atributosBase[a]) || 0);

  /** What was chosen in an entry of the table's, by its own choices (DATA.asks): from `mine`, names. */
  const choose = (entry, mine) => {
    const left = [...mine], asks = DATA.asks[entry.from] ?? [];
    for (const [key, does, n, from] of asks) {
      const fits = x => (does === "number" ? Object.values(ATTR).includes(x) : from ? from.some(f => same(f, x) || (same(f, "Perícias") && [...SKILL.values()].includes(x))) : false);
      const got = left.filter(fits).slice(0, n);
      if (!got.length || entry.picks?.[key]) continue;
      // "+2 in one or +1 in two": the one as many as were chosen
      if (does === "number" && mine.length !== n && asks.some(a => a[1] === does && a[2] === mine.length)) continue;
      for (const x of got) left.splice(left.indexOf(x), 1);
      entry.picks = { ...entry.picks, [key]: got.map(x => (does === "number" ? x + " " + sign(from ?? 1) : x)) };
    }
    return left;
  };

  // --- race
  const race = data.raca ?? {}, book = DATA.races[race.id], variants = [race.variante, ...Object.values(race.escolhas ?? {}).filter(v => typeof v === "string")];
  const kinds = variants.map(v => book?.variants.find(x => x[0] === v)).filter(Boolean), kind = kinds.find(k => k[2]), ours = kind?.[2] ?? book?.from;
  const powersToAdd = [];
  if (race.id) {
    const entry = into("Habilidades", { label: cut(ours ?? book?.name ?? plain(race.id), 80), ...(ours ? { from: ours } : {}) });
    const attrs = arr(race.escolhas?.atributos).map(a => ATTR[a?.id ?? a]).filter(Boolean);
    if (ours) {
      choose(entry, attrs);
      // a heritage, a nature, a size: entries of the table's own, chosen in the race's
      for (const [, name] of kinds) for (const [key, does, , options] of DATA.asks[ours] ?? []) {
        const one = does === "entry" && !entry.picks?.[key] ? options?.find(o => { const [a, b] = [o.replace(/ \(.*$/, ""), name].map(x => " " + fold(x) + " "); return a.includes(b) || b.replace(/[(,)]/g, " ").includes(a); }) : undefined;
        if (!one) continue;
        entry.picks = { ...entry.picks, [key]: [one] };
        into("Habilidades", { label: one.replace(/ \(.*$/, ""), from: one });
      }
    }
    else {
      put("Raça", [entry.label, ...kinds.map(k => k[1])].join(", "));
      apart.push(entry.label);
      const fixed = [...csv(book?.attrs), ...kinds.flatMap(k => csv(k[3]))].map(x => [ATTR[x.slice(0, 3)], Number(x.slice(3))]);
      const lines = [...fixed, ...attrs.map(a => [a, 1])].filter(([a, n]) => a && n).map(([a, n]) => a + " " + sign(n));
      if (lines.length) Object.assign(entry, { check: true, on: true, passive: { changes: lines.join("\n") } });
      const metres = line("Metros");
      if (book && metres) metres.cells = { ...metres.cells, Terrestre: book.move };
      powersToAdd.push(...csv(book?.powers), ...kinds.flatMap(k => csv(k[4])));
    }
  }

  // --- classes: one entry each, its level its value
  const levels = data.niveis.map(n => n.classe).filter(Boolean), counts = {}, classes = {};
  for (const c of levels) counts[c] = (counts[c] ?? 0) + 1;
  put("Nível", Math.max(1, levels.length));
  Object.entries(counts).forEach(([id, n], at) => {
    const c = DATA.classes[id], entry = into("Habilidades", { label: cut(c?.from ?? c?.name ?? plain(id), 80), value: n, ...(c?.from ? { from: c.from } : {}) });
    classes[id] = entry;
    if (c?.from) return;
    apart.push(entry.label);
    put("Classe", [line("Classe")?.value, entry.label].filter(Boolean).join(", "));
    if (!c) { unknown.add(entry.label); return; }
    const per = Number(c.pv[1]), first = at === 0 ? Number(c.pv[0]) - per : 0;
    Object.assign(entry, { check: true, on: true, passive: { changes: "PV (max) " + sign(first + n * per) + "+" + n + "*%Constituição\nPM (max) +" + n * Number(c.pm) + (c.key ? "+%{" + (ATTR[c.key] ?? "Atributo-chave") + "}" : "") } });
    for (const step of c.powers.split(";")) { const [lvl, ids] = step.split(":"); if (ids && Number(lvl) <= n) powersToAdd.push(...ids.split(",")); }
  });

  // --- origin
  const origin = data.origem ?? {}, from = DATA.origins[origin.id];
  if (origin.id) {
    const mine = arr(origin.poderes).map(p => { const id = p?.id ?? p; return DATA.from[id] ?? POWERS.get(id) ?? plain(id); });
    if (from?.from) choose(into("Habilidades", { label: from.from, from: from.from }), [...arr(origin.pericias).map(x => skillName(String(skillId(x)).split(":")[0])), ...mine]);
    else { put("Origem", from?.name ?? plain(origin.id)); if (from?.power) powersToAdd.push(from.power); if (!from) unknown.add(plain(origin.id)); }
  }
  for (const x of [...arr(data.periciasTreinadas), ...arr(origin.pericias)]) train(skillId(x));

  // --- powers: those in the file, those chosen in them, and those of a race or class the table has no entry for
  const classAt = (id, at) => levels.slice(0, at).filter(c => c === id).length, seen = new Set(all().map(e => fold(e.label))), had = new Set();
  const addPower = (id, params = {}, by, at) => {
    const name = (POWERS.get(id) ?? nameIn(POWERS, id)).replace(/ \(classe\)$/, ""), worths = Object.values(params).flat().map(worth).filter(Boolean), ours = DATA.from[id] ?? name;
    had.add(id);
    for (const p of DATA.trains[id] ?? []) for (const v of [params[p]].flat()) if (SKILL.has(String(v).split(":")[0])) train(v);
    // a path inside a class is an entry of the table's own ("Mago", "Linhagem Dracônica")
    for (const owner of [...Object.values(classes), ...all().filter(e => e.path)]) for (const [key, does, , options] of DATA.asks[owner.from] ?? []) {
      const path = does === "entry" && !/^\d+\|Pode/.test(key) ? options?.find(o => worths.some(w => same(w, o))) : undefined;
      if (!path || owner.picks?.[key]) continue;
      owner.picks = { ...owner.picks, [key]: [path] };
      if (!seen.has(fold(path))) { seen.add(fold(path)); into("Habilidades", { label: path, from: path, path: true }); }
    }
    if (DATA.paths.includes(id)) return;
    const label = cut(worths.length && !/\(/.test(name) ? name + " (" + worths.join(", ") + ")" : name, 80), many = DATA.asks[ours]?.some(a => a[1] === "number");
    if (seen.has(fold(label)) && !many) return;
    seen.add(fold(label));
    const group = GROUP.get(id), own = "rcx".includes(group ?? "-");
    choose(into(own ? "Habilidades" : "Poderes", { label, from: ours }), worths);
    const c = by?.id && classes[by.id] ? by.id : (by === "classe" || by?.tipo === "classe") && at ? levels[at - 1] : undefined, taken = c && at ? classAt(c, at) + "|Poder" : "";
    if (!own && taken && classes[c].from && DATA.asks[classes[c].from]?.some(a => a[0] === taken) && !classes[c].picks?.[taken]) classes[c].picks = { ...classes[c].picks, [taken]: [ours] };
  };
  const file = arr(data.habilidades).filter(h => h?.id);
  for (const h of file) addPower(h.id, h.parametros ?? {}, h.obtidaPor, Number(h.nivelAquisicao) || 0);
  for (const h of file) for (const p of csv(DATA.picks[h.id])) for (const id of [h.parametros?.[p]].flat()) if (POWERS.has(id) && !had.has(id)) addPower(id);
  for (const id of [...powersToAdd, ...arr(origin.poderes).map(p => p?.id ?? p)]) if (id && !had.has(id)) addPower(id);
  for (const id of [...had]) for (const more of csv(DATA.gives[id])) if (!had.has(more) && GROUP.get(more) !== "x") addPower(more);
  if (data.configuracao?.regrasOpcionais?.defesaEpica) into("Poderes", { label: "Defesa Épica", from: "Defesa Épica" });
  for (const e of all()) delete e.path;
  // the first class's skills: those trained that the origin didn't give
  const first = classes[levels[0]], byOrigin = arr(origin.pericias).map(skillId);
  if (first?.from) choose(first, [...trained].filter(x => !byOrigin.includes(x)).map(x => skillName(x.split(":")[0])));

  // --- items
  const items = arr(data.inventario?.itens).filter(i => i?.base).map(i => ({ ...i, on: i.estado === "vestido" || i.estado === "empunhado" }));
  const improved = i => [...arr(i.melhorias), ...(i.material ? [i.material] : []), ...arr(i.encantos)].map(m => cut(nameIn(IMPROVE, m?.id ?? m), 80));
  const said = (i, mods = improved(i)) => ({ ...(i.descricao ? { text: cut(i.descricao, 1500) } : {}), ...(mods.length ? { mods: mods.slice(0, 12) } : {}) });
  for (const i of items) {
    const weapon = WEAPONS.get(i.base), armour = ARMOURS.get(i.base);
    if (weapon) {
      const powers = file.filter(h => Object.values(h.parametros ?? {}).flat().includes(i.base)).map(h => POWERS.get(h.id)).filter(n => DATA.weaponMods.includes(n)).map(n => n + " (arma)");
      into("Ataques", { label: cut(i.nome || weapon.name, 80), from: weapon.name, ...said(i, [...improved(i), ...powers]), cells: { Espaços: weapon.spaces } });
      if (i.quantidade > 1) into("Equipamento", { label: cut((i.nome || weapon.name) + " (reserva)", 80), cells: { Quantidade: i.quantidade - 1, Espaços: weapon.spaces } });
    } else if (armour) into("Armadura e Escudo", { label: cut(i.nome || armour.name, 80), from: armour.name, ...said(i), check: true, on: i.on, cells: { Espaços: armour.spaces } });
    else {
      const thing = THINGS.get(i.base), stored = i.magiaArmazenada?.id, name = thing?.name ?? nameIn(THINGS, i.base), box = DATA.itemPassive.includes(i.base), worn = i.estado === "vestido";
      into("Equipamento", { label: cut((i.nome || name) + (stored ? " (" + nameIn(SPELLS, stored) + ")" : ""), 80), from: name, ...said(i),
        cells: { Quantidade: i.quantidade ?? 1, Espaços: thing?.spaces ?? 1, ...(worn && box ? { Vestido: true } : {}) }, ...(box ? { check: true, on: worn } : {}) });
    }
  }
  if (items.some(i => i.estado === "vestido" && ARMOURS.get(i.base)?.kind === "p")) {
    put("Defesa", "=10+%{Armadura e Escudo.Defesa}");
    notes.push("Armadura pesada: a Destreza ficou fora da Defesa; sem a armadura, some %Destreza à fórmula.");
  }
  const coins = data.inventario?.moedas ?? {};
  for (const [label, n] of [["T$", coins.prata], ["TO$", coins.ouro], ["TC", coins.cobre]]) if (n) { const e = line(label) ?? into("Dinheiro", { label }); e.cells = { ...e.cells, Quantidade: n }; }

  // --- spells
  for (const m of arr(data.magias).filter(x => x?.id)) {
    const s = SPELLS.get(m.id), c = Math.min(5, Math.max(1, s?.circle ?? 1));
    into("Magias de " + c + "º círculo", { label: cut(m.nome || nameIn(SPELLS, m.id), 80), from: s?.name ?? plain(m.id), cells: { Círculo: String(c) } });
  }

  // --- the rest
  const state = data.estado ?? {}, who = data.identidade ?? {}, god = data.devocao?.deus;
  put("Jogador", who.jogador);
  put("Experiência", state.xp ?? data.xp);
  put("PV", state.pv);
  put("PM", state.pm);
  if (god) { const list = section("Personagem").entries; list.splice(list.findIndex(e => same(e.label, "Nível")) + 1, 0, { label: "Divindade", value: nameIn(GODS, god) }); }
  const more = (list, of) => arr(list).map(of).filter(Boolean).join(", "), temp = list => arr(list).reduce((n, x) => n + (Number(x?.valor) || 0), 0);
  const stated = x => nameIn(STATES, x?.id ?? x), tell = (title, text) => { if (text) notes.push(title + ": " + text + "."); };
  tell("Sem ficha própria na mesa: confira os números e as habilidades", apart.join(", "));
  tell("PV temporários", temp(state.pvTemporarios));
  tell("PM temporários", temp(state.pmTemporarios));
  tell("Dano não letal", state.danoNaoLetal);
  tell("Condições", more(state.condicoes, stated));
  tell("Doenças", more(data.doencas ?? state.doencas, d => stated(d) + (d?.estagio ? " (estágio " + d.estagio + ")" : "")));
  tell("Parceiros", more(data.parceiros, p => (p?.nome ?? "Parceiro") + (arr(p?.tipos).length ? " (" + more(p.tipos, t => stated(t?.tipo) + (t?.patamar ? " " + t.patamar : "")) + ")" : "")));
  if (arr(data.alteracoesPermanentes).length) notes.push("Alterações permanentes do app: confira, não foram contadas.");
  if (unknown.size) tell("Fora dos livros que este conversor conhece", [...unknown].join(", "));
  for (const [title, text] of [["Conceito", who.conceito], ["Aparência", who.aparencia], ["Histórico", who.historico]]) if (text) notes.push("\n" + title + "\n" + cut(text, 6000));
  return { ...sheet, name: cut(who.nomeCompleto || who.apelido || data.nome || "Personagem", 80), system: "Tormenta20", made: true, ...(notes.length ? { notes: notes.join("\n").trim() } : {}) };
}
