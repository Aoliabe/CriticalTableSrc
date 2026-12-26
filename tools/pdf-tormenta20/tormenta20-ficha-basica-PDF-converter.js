// Tormenta20 "Ficha Básica" (the fillable PDF, 1.2) → a CriticalTable sheet with the lines of the Tormenta20 model sheet.
// A table's converter: see docs/sheet-converter-script.md. It's given what's written in the PDF's fields:
//   { format: "pdf-form", title, fields: { Personagem: "…", "Acro Treino": true, … } }
// Totals are worked out on the sheet, not copied; one that differs in the PDF is told in the notes.

const num = v => { const m = String(v ?? "").replace(/[−–]/g, "-").replace(",", ".").match(/[+-]?\s*\d+(\.\d+)?/); return m ? Number(m[0].replace(/\s/g, "")) : 0; };
const fold = s => String(s ?? "").normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[\s-]+/g, " ").trim();
const sign = n => (n < 0 ? "" + n : "+" + n);
const cut = (s, n) => (s.length <= n ? s : s.slice(0, n - 1) + "…");

const ATTRS = [["For", "Força"], ["Des", "Destreza"], ["Con", "Constituição"], ["Int", "Inteligência"], ["Sab", "Sabedoria"], ["Car", "Carisma"]];
const SKILLS = [["Acro", "Acrobacia", "Des"], ["Ades", "Adestramento", "Car"], ["Atle", "Atletismo", "For"], ["Atua", "Atuação", "Car"], ["Cava", "Cavalgar", "Des"],
  ["Conh", "Conhecimento", "Int"], ["Cura", "Cura", "Sab"], ["Dipl", "Diplomacia", "Car"], ["Enga", "Enganação", "Car"], ["Fort", "Fortitude", "Con"],
  ["Furt", "Furtividade", "Des"], ["Guer", "Guerra", "Int"], ["Inic", "Iniciativa", "Des"], ["Inti", "Intimidação", "Car"], ["Intu", "Intuição", "Sab"],
  ["Inve", "Investigação", "Int"], ["Joga", "Jogatina", "Car"], ["Ladi", "Ladinagem", "Des"], ["Luta", "Luta", "For"], ["Mist", "Misticismo", "Int"],
  ["Nobr", "Nobreza", "Int"], ["Ofic", "Ofício", "Int"], ["Ofic_2", "Ofício_2", "Int"], ["Perc", "Percepção", "Sab"], ["Pilo", "Pilotagem", "Des"],
  ["Pont", "Pontaria", "Des"], ["Refl", "Reflexos", "Des"], ["Reli", "Religião", "Sab"], ["Sobr", "Sobrevivência", "Sab"], ["Vont", "Vontade", "Sab"]];
const WITH_PENALTY = ["Acro", "Furt", "Ladi"];
const TRAINING = "=2+2*min(1,floor(%Nível/7))+2*min(1,floor(%Nível/15))+2*min(1,floor(%Nível/22))";

const LISTS = {
  Escola: ["Abjuração", "Adivinhação", "Convocação", "Encantamento", "Evocação", "Ilusão", "Necromancia", "Transmutação"],
  Execução: ["Livre", "Reação", "Movimento", "Padrão", "Completa"],
  Alcance: ["Pessoal", "Toque", "Curto", "Médio", "Longo", "Ilimitado"],
  Duração: ["Instantânea", "1 Rodada", "1d4 rodadas", "Sustentada", "Cena", "1 dia", "Permanente"],
  Resistência: ["Fortitude", "Reflexos", "Vontade"],
  "Tipo de Dano": ["Corte", "Impacto", "Perfuração"],
};
/** The option written: whole, or shortened ("Abjur", "perf."); undefined when it's none of them. */
function choose(list, v) {
  const f = fold(v).replace(/\.$/, "").replace(/^acao /, "");
  if (!f) return undefined;
  return LISTS[list].find(o => fold(o) === f) ?? (/^\p{L}+$/u.test(f) ? LISTS[list].find(o => fold(o).startsWith(f)) : undefined);
}

/** The book's spells by circle: the PDF doesn't say it. */
const SPELLS = {
  1: "Armadura Arcana|Toque Chocante|Imagem Espelhada|Visão Mística|Primor Atlético|Abençoar Alimentos|Acalmar Animal|Açoite Flamejante|Adaga Mental|Alarme|Amedrontar|Arma de Jade|Arma Espiritual|Arma Mágica|Armadura Elemental|Armamento da Natureza|Arsenal de Allihanna|Assobio Perigoso|Aviso|Bênção|Bofetada de Nimb|Caminhos da Natureza|Comando|Compreensão|Concentração de Combate|Conjurar Monstro|Consagrar|Controlar Plantas|Criar Elementos|Criar Ilusão|Curar Ferimentos|Dardo Gélido|Descobrir Fraqueza|Despedaçar|Detectar Ameaças|Discrição|Disfarce Ilusório|Distração Fugaz|Enfeitiçar|Escapatória de Hyninn|Escudo da Fé|Escuridão|Espírito Balístico|Euforia de Valkaria|Execução de Thwor|Explosão de Chamas|Farejar Fortuna|Flecha de Luz|Frescor de Lena|Fúria dos Antepassados|Futuro Melhor|Hipnotismo|Infligir Ferimentos|Infortúnio de Sszzaas|Instante Estoico|Jato Corrosivo|Leque Cromático|Luz|Maaais Klunc|Magia Dadivosa|Névoa|Orbe do Oceano|Orientação|Ossos de Adamante|Paixão de Marah|Percepção Rubra|Perdição|Perturbação Sombria|Poder de Kallyadranoch|Posse de Arsenal|Profanar|Proteção de Tauron|Proteção Divina|Punho de Mitral|Queda Suave|Raio do Enfraquecimento|Resistência à Energia|Santuário|Seta Infalível de Talude|Sigilo de Sszzaas|Siroco de Azgher|Sono|Sorriso da Fortuna|Suporte Ambiental|Teia|Toque de Megalokk|Toque do Horizonte|Tranca Arcana|Tranquilidade|Transmutar Objetos|Vitalidade Fantasma|Voz da Razão|Área Escorregadia",
  2: "Bola de Fogo|Aliado Animal|Alterar Tamanho|Amarras Etéreas|Aparência Perfeita|Augúrio|Aura de Morte|Campo de Força|Camuflagem Ilusória|Condição|Conjurar Armadilha|Conjurar Mortos-Vivos|Controlar Fogo|Controlar Madeira|Couraça de Allihanna|Crânio Voador de Vladislav|Círculo da Justiça|Desafio Corajoso|Desespero Esmagador|Desfazer Engenhoca|Dissipar Magia|Emular Magia|Enxame de Pestes|Esculpir Sons|Flecha Ácida|Físico Divino|Globo da Verdade de Gwen|Invisibilidade|Invocar Fagulha Elemental|Ligação Telepática|Localização|Mapear|Máquina de Combate|Marca da Obediência|Mente Divina|Metamorfose|Miasma Mefítico|Momento de Tormenta|Montaria Arcana|Oração|Piscar|Poção Explosiva|Punição do Profano|Purificação|Raio Solar|Refúgio|Relâmpago|Rogar Maldição|Runa de Proteção|Salto Dimensional|Servos Invisíveis|Silêncio|Soco de Arsenal|Sopro das Uivantes|Sussurros Insanos|Tempestade Divina|Toque Vampírico|Traição da Lâmina|Traição Mágica|Transposição|Velocidade|Vestimenta da Fé|Viagem Onírica|Voz Divina",
  3: "Anular a Luz|Banimento|Coluna de Chamas|Comunhão com a Natureza|Contato Extraplanar|Controlar Terra|Controlar Água|Convocação Instantânea|Coração Imortal|Despertar Consciência|Dificultar Detecção|Dispersar as Trevas|Enxame Rubro de Ichabod|Erupção Glacial|Ferver Sangue|Globo de Invulnerabilidade|Heroísmo|Ilusão Lacerante|Imobilizar|Lança Ígnea de Aleph|Lendas e Histórias|Manto de Sombras|Miragem|Missão Divina|Muralha Elemental|Pele de Pedra|Poeira da Podridão|Potência Divina|Proteção Contra Magia|Selo de Mana|Servo Divino|Servo Morto-Vivo|Sopro da Salvação|Telecinésia|Teletransporte|Tentáculos de Trevas|Transformação de Guerra|Viagem Arbórea|Vidência|Voo|Âncora Dimensional",
  4: "Alterar Memória|Animar Objetos|Assassino Fantasmagórico|Campo Antimagia|Conceder Milagre|Conjurar Elemental|Controlar a Gravidade|Controlar o Clima|Círculo da Restauração|Cólera de Azgher|Cúpula de Repulsão|Desintegrar|Duplicata Ilusória|Explosão Caleidoscópica|Forma Etérea|Guardião Divino|Libertação|Ligação Sombria|Manto do Cruzado|Marionete|Muralha de Ossos|Mão Poderosa de Talude|Premonição|Raio Polar|Relâmpago Flamejante de Reynard|Sonho|Talho Invisível de Edauros|Terremoto|Transformação em Dragão|Viagem Planar|Visão da Verdade",
  5: "Alterar Destino|Aprisionamento|Aura Divina|Barragem elemental de Vectorius|Buraco Negro|Chuva de Meteoros|Controlar o Tempo|Deflagração de Mana|Desejo|Engenho de Mana|Fúria do Panteão|Intervenção Divina|Invulnerabilidade|Katana Celestial|Legião|Lágrimas de Wynna|Mata-Dragão|Palavra Primordial|Possessão|Projetar Consciência|Reanimação Impura|Roubar a Alma|Réquiem|Segunda Chance|Semiplano|Sombra Assassina|Toque da Morte",
};
const CIRCLE = new Map(Object.entries(SPELLS).flatMap(([c, names]) => names.split("|").map(n => [fold(n), [Number(c), n]])));

const column = (name, type, list) => ({ name, type, ...(list ? { options: [], list } : {}) });
const ARMOUR = [{"name": "Defesa", "type": "number", "total": true}, {"name": "Penalidade", "type": "number", "total": true}, {"name": "Espaços", "type": "number", "total": "all"}];
const GEAR = [{"name": "Vestido", "type": "check", "total": true}, {"name": "Quantidade", "type": "number", "blank": 1}, {"name": "Espaços", "type": "number"}, {"name": "TOTAL", "type": "number", "total": "all", "formula": "=%Quantidade*%Espaços"}];
const LOAD = {"label": "Carga", "value": "=%{Equipamento.TOTAL}+%{Ataques.Espaços}+%{Armadura e Escudo.Espaços}+floor(%{Dinheiro.Peso})", "max": "=10+2*max(0,%Força)+min(0,%Força)", "text": "Espaços do que você leva; moedas, pela coluna Por espaço em Dinheiro (1.000 ocupam 1).\nAcima do limite: sobrecarregado, penalidade de armadura –5 e deslocamento –3m. Nunca mais que o dobro do limite."};
const WORN = {"label": "Itens vestidos", "value": "=%{Equipamento.Vestido}", "max": 4, "text": "Marque Vestido só nos itens com benefício em regras: no máximo quatro contam. A caixa do item liga ou desliga os bônus dele."};
const MONEY = [{"name": "Quantidade", "type": "number"}, {"name": "Por espaço", "type": "number", "blank": 1000}, {"name": "Peso", "type": "number", "total": "all", "formula": "=%Quantidade/%{Por espaço}"}];
const TABS = {"Personagem": "Personagem", "Atributos": "Personagem", "Armadura e Escudo": "Personagem", "Deslocamento": "Personagem", "Proficiências": "Personagem", "Perícias": "Perícias", "Ataques": "Ataques", "Habilidades": "Poderes", "Poderes": "Poderes", "Equipamento": "Itens", "Dinheiro": "Itens"};
const ATTACK = [column("Bônus Ataque", "number"), column("Dano", "number"), column("Dano Extra", "number"), column("Crítico", "number"), column("Multiplicador", "number"),
  column("Tipo de Dano", "choice", "@damage"), column("Perícia utilizada", "choice", "@attacks"), column("Alcance", "choice", "Alcance"),
  column("Atributo no dano", "choice", "Atributo"), column("Efeito", "choice", "@effects"), column("Custo", "number"), { name: "Espaços", type: "number", total: "all" }];
const POWER = [column("Tipo", "choice", "Poder"), column("Fonte", "text"), column("Execução", "choice", "Execução"), column("Custo PM", "number"), column("Custo PV", "number"),
  column("Pré-requisito", "text"), column("Efeito", "choice", "@effects"), column("Cura", "number"), column("Dano", "number"), column("Dano Extra", "number"),
  column("Bônus Ataque", "number"), column("Perícia utilizada", "choice", "@attacks")];
const SPELL = [column("Tipo", "choice", "Tipo de Magia"), column("Círculo", "choice", "Círculo"), column("Escola", "choice", "Escola"), column("CD", "number"),
  column("Execução", "choice", "Execução"), column("Alcance", "choice", "Alcance"), column("Alvo", "text"), column("Área", "text"), column("Duração", "choice", "Duração"),
  column("Resistência", "choice", "Resistência"), column("Efeito", "choice", "@effects"), column("Dano", "number")];

/** Its fields: names only this sheet has together. */
function accepts(data) {
  const f = data && data.format === "pdf-form" && data.fields;
  return !!f && ["Personagem", "Acro Treino", "Ofic_2 Total", "Arm Def", "MAGIA.0"].every(n => n in f);
}

function convert(data) {
  const f = data.fields, text = n => (typeof f[n] === "string" ? f[n].replace(/\r\n?/g, "\n").trim() : "");
  const on = n => f[n] === true || (typeof f[n] === "string" && !!f[n] && f[n] !== "Off");
  const notes = [], differs = [];
  const mod = Object.fromEntries(ATTRS.map(([a]) => [a, num(f[a])])), nameOf = Object.fromEntries(ATTRS);
  const level = num(f.Nivel) || 1, half = Math.floor(level / 2), trained = level < 7 ? 2 : level < 15 ? 4 : 6;
  const penalty = Math.abs(num(f["Arm Pen"])) + Math.abs(num(f["Esc Pen"]));
  /** A total the PDF has, not worked out the same here. */
  const check = (name, field, ours) => { if (text(field) && num(f[field]) && num(f[field]) !== ours) differs.push(name + ": " + ours + " (no PDF, " + num(f[field]) + ")"); };

  // --- spells: the rows of page 2, and those written among the abilities
  const spells = [[], [], [], [], []], seen = new Set();
  const keyAttr = ATTRS.find(([a, name]) => { const k = fold(text("Atr Chave")); return k && (fold(name).startsWith(k) || k.startsWith(fold(a))); })?.[0];
  const known = name => CIRCLE.get(fold(name.replace(/\s*\(.*$/, "")));
  const addSpell = (name, cells, words) => {
    const book = known(name), circle = book?.[0] ?? 1;
    seen.add(fold(book?.[1] ?? name));
    spells[circle - 1].push({ label: cut(name, 80), ...(book ? { from: book[1] } : {}), ...(words ? { text: cut(words, 1500) } : {}), cells: { Círculo: String(circle), ...cells } });
    return !!book;
  };
  const unknown = [];
  for (let i = 0; i < 24; i++) {
    const name = text("MAGIA." + i).replace(/\s+/g, " ");
    if (!name) continue;
    // what the row says; where the table's library has the spell, the library's own fields and text take its place
    const cells = {}, words = [];
    for (const [cell, field] of [["Escola", "Escola."], ["Execução", "Execucao."], ["Alcance", "Alcance."], ["Duração", "Duração."], ["Resistência", "Resistencia."]]) {
      const v = text(field + i), is = choose(cell, v);
      // the PDF's list starts at Transmutação: on a spell of the book that may be nobody's choice
      if (is === "Transmutação" && known(name)) continue;
      if (is) cells[cell] = is;
      else if (v && v !== "-") words.push(cell + ": " + v);
    }
    if (text("Área." + i)) cells.Área = cut(text("Área." + i), 120);
    if (text("Efeito." + i)) words.unshift(text("Efeito." + i));
    if (!addSpell(name, cells, words.join("\n"))) unknown.push(name);
  }

  // --- abilities: a line each, "name: what it does" or the name alone
  const lines = [["HABILIDADES  MAGIAS", "1_9", "2_9", "3_6", "4_6", "5_6", "6", "7", "8", "9", "10", "11", "12"],
    ["1_10", "2_10", "3_7", "4_7", "5_7", "6_2", "7_2", "8_2", "9_2", "10_2", "11_2", "12_2", "13"]].flat().map(text).filter(l => /\p{L}/u.test(l));
  const abilities = [];
  for (const line of lines) {
    const bare = line.replace(/^[•*\-–\s]+/, ""), at = bare.search(/:\s|\s[-–]\s/), name = (at > 0 ? bare.slice(0, at) : bare).trim();
    if (known(name)) { if (!seen.has(fold(known(name)[1]))) addSpell(name, {}, ""); continue; }
    const more = at > 0 ? bare.slice(at).replace(/^[\s:–-]+/, "") : "", whole = cut(name, 80);
    const from = name.replace(/\s*\(.*$/, "").replace(/[.;,\s]+$/, "");
    abilities.push({ label: whole, ...(from && from.length <= 80 ? { from } : {}), ...(more || whole !== name ? { text: whole !== name ? bare : more } : {}) });
  }
  for (const [field, label] of [["Habilidades de Raca", "Habilidades de raça"], ["Habilidades de Classe", "Habilidades de classe"]])
    if (text(field)) abilities.push({ label, text: cut(text(field), 4000) });

  // --- skills: as parts, so they follow the attributes, the level and the armour
  const totals = {}, skills = [];
  for (const [key, label, attr] of SKILLS) {
    const craft = key.startsWith("Ofic"), what = craft ? text(key === "Ofic" ? "Ofício" : "Ofício_2") : "";
    const other = num(f[key + " Outros"]), train = on(key + " Treino");
    if (craft && !what && !other && !train) continue;
    const by = key === "Luta" && on("Acuidade") ? "Des" : attr, worn = WITH_PENALTY.includes(key);
    const total = mod[by] + half + (train ? trained : 0) + other - (worn ? penalty : 0);
    const name = craft ? (what ? "Ofício (" + cut(what, 60) + ")" : key === "Ofic" ? "Ofício" : "Ofício 2") : label;
    totals[label] = total;
    check(name, key + " Total", total);
    skills.push({ label: name, roll: sign(total), parts: [{ label: by.toUpperCase(), of: nameOf[by] }, { label: "½ nível", value: "=floor(%Nível/2)" },
      { label: "treino", value: TRAINING, check: true, on: train }, { label: "outros", value: other },
      ...(worn ? [{ label: "penalidade", value: "=-max(0,%{Armadura e Escudo.Penalidade})" }] : [])] });
  }

  // --- attacks: the bonus written is the whole one; what isn't the skill's goes in Bônus Ataque, so it follows the skill
  const attacks = [];
  for (let n = 1; n <= 5; n++) {
    const name = text("ATAQUES " + n), [test, damage, critical, type, range] = ["", "_2", "_3", "_4", "_5"].map(s => text(n + s));
    if (!name && !damage) continue;
    const bonus = test.replace(/\d*d\d+/gi, "").match(/[+\-−–]?\s*\d+/), reach = choose("Alcance", range);
    // the skill: named, or the one whose total is the bonus, or by the range
    const same = ["Luta", "Pontaria"].filter(s => bonus && totals[s] === num(bonus[0]));
    const skill = /pontaria/i.test(test) ? "Pontaria" : /luta/i.test(test) ? "Luta" : same.length === 1 ? same[0]
      : (reach ? !/^(Pessoal|Toque)$/.test(reach) : num(range) > 3) ? "Pontaria" : "Luta";
    const flat = damage.replace(/\s+/g, "").replace(/[−–]/g, "-"), dice = flat.match(/^\d*d\d+/i)?.[0], rest = dice ? flat.slice(dice.length) : "";
    const tidy = /^([+-]\d+(d\d+)?)*$/i.test(rest);                      // "1d8+4", not "1d8+4 fogo"
    const times = critical.match(/[x×*]\s*(\d+)/i), threat = critical.replace(/[x×*]\s*\d+/gi, "").match(/\d+/);
    const kind = choose("Tipo de Dano", type), said = [];
    if (damage && !(dice && tidy)) said.push("Dano: " + damage);
    if (type && !kind) said.push("Tipo: " + type);
    if (range && !reach) said.push("Alcance: " + range);
    attacks.push({
      label: cut(name || "Ataque " + n, 80), ...(said.length ? { text: said.join("\n") } : {}),
      cells: { "Bônus Ataque": bonus ? num(bonus[0]) - totals[skill] : 0, Dano: dice ?? (/^\d+$/.test(flat) ? Number(flat) : 0), "Dano Extra": tidy && rest ? rest.replace(/^\+/, "") : 0,
        Crítico: threat ? Number(threat[0]) : 20, Multiplicador: times ? Number(times[1]) : 2, ...(kind ? { "Tipo de Dano": kind } : {}), "Perícia utilizada": skill,
        ...(reach ? { Alcance: reach } : {}), "Atributo no dano": "Nenhum" },
    });
  }

  // --- equipment: "2x Bálsamo restaurador", "Bálsamo restaurador (2)", several in a line
  const items = [];
  for (let n = 1; n <= 9; n++) for (const piece of text("EQUIPAMENTO " + n).split(/[;\n]|,\s+(?![^(]*\))/)) {
    let name = piece.trim(), many;
    const m = name.match(/^(\d+)\s*[x×]?\s+(?=\p{L})/iu) ?? name.match(/\s*(?:\(\s*[x×]?\s*(\d+)\s*[x×]?\s*\)|\s[x×]\s*(\d+))$/i);
    if (m) { many = Number(m[1] ?? m[2]); name = name.replace(m[0], "").trim(); }
    if (/\p{L}/u.test(name)) items.push({ label: cut(name, 80), from: cut(name, 80), ...(many !== undefined ? { cells: { Quantidade: many } } : {}) });
  }

  // --- armour, defence, resources
  const dex = on("Des Def"), rest = num(f["Outros Def"]);
  const armour = [["Armadura", "Arm"], ["Escudo", "Esc"]].filter(([label, k]) => text(label) || num(f[k + " Def"]) || num(f[k + " Pen"]))
    .map(([label, k]) => ({ label: cut(text(label), 80) || label, check: true, on: true, ...(text(label).length > 80 ? { text: text(label) } : {}),
      action: { kind: "Armadura", fields: { Tipo: k === "Esc" ? "Escudo" : dex ? "Armadura leve" : "Armadura pesada", Defesa: num(f[k + " Def"]), Penalidade: Math.abs(num(f[k + " Pen"])) } } }));
  check("Defesa", "Defesa", 10 + (dex ? mod.Des : 0) + num(f["Arm Def"]) + num(f["Esc Def"]) + rest);
  const caster = spells.some(s => s.length), key = keyAttr ?? (caster ? ["Int", "Sab", "Car"].sort((a, b) => mod[b] - mod[a])[0] : undefined);
  const cdMore = key && num(f.CD) ? num(f.CD) - (10 + half + mod[key]) : 0;
  if (cdMore) for (const e of spells.flat()) e.cells.CD = "=10+floor(%Nível/2)+%{Atributo-chave}" + sign(cdMore);
  const pool = (label, now, max) => ({ label, value: num(f[now]), ...(num(f[max]) ? { max: num(f[max]) } : {}) });

  if (caster && !keyAttr) notes.push("Atributo-chave das magias não estava no PDF: usado " + nameOf[key] + ".");
  if (unknown.length) notes.push("Magias que não são do livro, postas no 1º círculo: " + unknown.join(", ") + ".");
  if (differs.length) notes.push("Totais diferentes do PDF: " + differs.join("; ") + ".");
  if (num(f.LimCarga)) notes.push("Limite de carga: " + text("LimCarga"));
  for (const [title, field] of [["Descrição", "Descricao"], ["Anotações", "Anotacoes"]]) if (text(field)) notes.push("\n" + title + "\n" + text(field));

  const line = (label, field) => ({ label, ...(text(field) ? { value: cut(text(field), 200) } : {}) });
  const power = { columns: 1, fields: POWER, addable: true, kind: "Poder", look: { width: 6 } };
  const circle = c => ({ title: "Magias de " + c + "º círculo", columns: 1, fields: SPELL, addable: true, kind: "Magia", look: { width: 6 }, entries: spells[c - 1] });
  return {
    format: "criticaltable-sheet", name: cut(text("Personagem") || data.title || "Personagem", 80), system: "Tormenta20",
    look: { width: 7, background: "#000000", text: "#f2eded", page: "#000000" },
    sections: [
      { title: "Personagem", look: { width: 6 }, entries: [line("Jogador", "Jogador"), line("Raça", "Raca"), line("Origem", "Origem"), line("Classe", "Classe"),
        { label: "Nível", value: level, say: true }, ...(text("Divindade") ? [line("Divindade", "Divindade")] : []), { label: "Experiência", say: true },
        pool("PV", "PV", "Max PV"), pool("PM", "PM", "Max PM"),
        { label: "Defesa", value: "=10" + (dex ? "+%Destreza" : "") + "+%{Armadura e Escudo.Defesa}" + (rest ? sign(rest) : ""), say: true },
        ...(key ? [{ label: "Atributo-chave", value: "=%" + nameOf[key] }] : []), LOAD, WORN] },
      { title: "Atributos", columns: 3, look: { width: 6 }, entries: ATTRS.map(([a, label]) => ({ label, value: mod[a], roll: sign(mod[a]) })) },
      { title: "Armadura e Escudo", fields: ARMOUR, labels: { value: "Armadura ou escudo" }, look: { width: 6 }, addable: true, kind: "Armadura", entries: armour },
      { title: "Perícias", look: { width: 12 }, entries: skills },
      { title: "Deslocamento", fields: [column("Terrestre", "number"), column("Aquático", "number")], look: { width: 3 }, addable: true, entries: [] },
      { title: "Proficiências", columns: 1, fields: [column("Proficiência", "text")], addable: true, look: { width: 3 },
        entries: [1, 2, 3, 4, 5].map(n => text("PROFICIÊNCIAS  OUTRAS CARACTERÍSTICAS " + n)).filter(Boolean).map(l => ({ label: cut(l, 80), ...(l.length > 80 ? { text: l } : {}) })) },
      { title: "Ataques", columns: 1, fields: ATTACK, addable: true, kind: "Ataque", look: { width: 12 }, entries: attacks },
      { title: "Habilidades", ...power, entries: abilities },
      { title: "Poderes", ...power, entries: [] },
      circle(1), circle(2), circle(3), circle(4), circle(5),
      { title: "Equipamento", fields: GEAR,
        labels: { value: "Equipamento" }, addable: true, look: { width: 6, rows: 3 }, kind: "Item", entries: items },
      { title: "Dinheiro", fields: MONEY, labels: { value: "Moeda" }, addable: true, look: { width: 6 }, entries: [{ label: "T$", ...(text("Tibares") ? { cells: { Quantidade: num(f.Tibares) } } : {}) }, { label: "TO$" }] },
    ].map(s => ({ ...s, tab: TABS[s.title] ?? "Magias" })),
    ...(notes.length ? { notes: notes.join("\n").trim() } : {}),
  };
}
