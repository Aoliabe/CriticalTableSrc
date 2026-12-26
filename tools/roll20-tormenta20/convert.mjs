// Roll20 Tormenta20 character export (the older "Tormenta20" sheet or "Tormenta20 - Jogo do Ano") → CriticalTable sheet JSON (docs/character-sheet-json.md).
//
//   node tools/roll20-tormenta20/convert.mjs <tormenta20.html> <out dir> <character.json>...
//   node tools/roll20-tormenta20/convert.mjs <tormenta20.html> --script <tormenta20-converter.js>
//
// The second form writes the same conversion as a self-contained converter script for the table (Game master panel →
// System → Sheets; docs/sheet-converter-script.md): the sheet's formulas and defaults inlined, and convert(data).
//
// The sheet's HTML is read for its own formulas (disabled/hidden inputs whose value is an @{…} formula) and select
// defaults, so totals are computed the way Roll20 shows them. What Roll20 computes in sheet workers is redone here
// (attribute modifiers, training bonus, armor and load penalties, Defense). Temporary buffs and conditions (*temp, condicao*) count
// as 0: the import is a clean sheet. Mapping notes: tools/roll20-tormenta20/README.md.
import fs from 'node:fs';
import path from 'node:path';

const [sheetHtml, outDir, ...files] = process.argv.slice(2);
const script = outDir === '--script' ? files[0] : null;
if (!sheetHtml || !outDir || !files.length) {
  console.error('usage: node convert.mjs <tormenta20.html> <out dir> <character.json>...\n       node convert.mjs <tormenta20.html> --script <out.js>');
  process.exit(1);
}

// ---------- the sheet: formulas and defaults ----------
const html = fs.readFileSync(sheetHtml, 'utf8');
const formulas = {}; // attr → formula text (autocalc fields)
for (const m of html.matchAll(/<input\b[^>]*>/g)) {
  const tag = m[0];
  const name = /name="attr_(\w+)"/.exec(tag)?.[1];
  const value = /value="([^"]*)"/.exec(tag)?.[1];
  if (!name || !value || !/@\{|floor\(/.test(value)) continue;
  if (!/disabled|readonly|type="hidden"/.test(tag)) continue;
  formulas[name.toLowerCase()] ??= value;
}
const defaults = {}; // attr → default value (selects and inputs)
for (const m of html.matchAll(/<select\b[^>]*name="attr_(\w+)"[^>]*>([\s\S]*?)<\/select>/g)) {
  const opts = m[2];
  const sel = /<option\b[^>]*value="([^"]*)"[^>]*selected/.exec(opts) ?? /<option\b[^>]*selected[^>]*value="([^"]*)"/.exec(opts);
  const first = /<option\b[^>]*value="([^"]*)"/.exec(opts);
  defaults[m[1].toLowerCase()] ??= (sel ?? first)?.[1] ?? '';
}
for (const m of html.matchAll(/<input\b[^>]*>/g)) {
  const name = /name="attr_(\w+)"/.exec(m[0])?.[1]?.toLowerCase();
  let value = /value="([^"]*)"/.exec(m[0])?.[1];
  // A box's value is what it holds when ticked; unticked (as an attribute never touched in Roll20 is) it's 0. A radio
  // button counts only when it's the one ticked.
  const type = /type="(checkbox|radio)"/i.exec(m[0])?.[1]?.toLowerCase();
  const ticked = /\schecked\b/i.test(m[0]);
  if (type === 'radio' && !ticked) continue;
  if (type === 'checkbox' && !ticked) value = '0';
  if (name && value !== undefined && !/@\{/.test(value)) defaults[name] ??= value;
}
// Which sheet: the older "Tormenta20" keeps attribute scores (and a worker computes for_mod); Jogo do Ano keeps modifiers.
const oldSheet = /calc_mod|for_mod_fake/.test(html);

// ---- core: from here to "core end" also goes, as is, into the converter script ----
const ATTRS = [['for', 'Força'], ['des', 'Destreza'], ['con', 'Constituição'], ['int', 'Inteligência'], ['sab', 'Sabedoria'], ['car', 'Carisma']];
const SKILLS = [
  ['acrobacia', 'Acrobacia'], ['adestramento', 'Adestramento'], ['atletismo', 'Atletismo'], ['atuacao', 'Atuação'],
  ['cavalgar', 'Cavalgar'], ['conhecimento', 'Conhecimento'], ['cura', 'Cura'], ['diplomacia', 'Diplomacia'],
  ['enganacao', 'Enganação'], ['fortitude', 'Fortitude'], ['furtividade', 'Furtividade'], ['guerra', 'Guerra'],
  ['iniciativa', 'Iniciativa'], ['intimidacao', 'Intimidação'], ['intuicao', 'Intuição'], ['investigacao', 'Investigação'],
  ['jogatina', 'Jogatina'], ['ladinagem', 'Ladinagem'], ['luta', 'Luta'], ['misticismo', 'Misticismo'],
  ['nobreza', 'Nobreza'], ['oficio', 'Ofício'], ['oficio2', 'Ofício'], ['percepcao', 'Percepção'],
  ['pilotagem', 'Pilotagem'], ['pontaria', 'Pontaria'], ['reflexos', 'Reflexos'], ['religiao', 'Religião'],
  ['sobrevivencia', 'Sobrevivência'], ['vontade', 'Vontade'],
];

// ---------- which Roll20 sheet an export is from ----------
// 'old' (the older "Tormenta20": attribute scores), 'jda' (Jogo do Ano: modifiers), or null when it isn't a Tormenta20 export.
// A converter script's accepts(data) uses it, so a table with both scripts reads each export with the right one.
function sheetModel(doc) {
  const attribs = (doc?.character ?? doc)?.attribs;
  if (!Array.isArray(attribs)) return null;
  const names = new Set(attribs.map((a) => String(a?.name).toLowerCase()));
  if (['charnivel', 'vida', 'mana', 'trace', 'tlevel', 'for', 'des'].filter((n) => names.has(n)).length < 3) return null;
  // marks only one of them stores
  if (['defesadestreza', 'for_mod_fake', 'equipweight'].some((n) => names.has(n))) return 'old';
  if (['fakefor', 'cstype', 'modatributodefesa', 'equipslot'].some((n) => names.has(n)) || [...names].some((n) => n.startsWith('menace_'))) return 'jda';
  // otherwise by the attributes: scores are around 10, modifiers around 2
  const vals = ATTRS.map(([a]) => Number(attribs.find((x) => String(x?.name).toLowerCase() === a)?.current)).filter(Number.isFinite);
  return vals.length && vals.reduce((n, v) => n + v, 0) / vals.length >= 6 ? 'old' : 'jda';
}

// ---------- one character ----------
const ROW =/^repeating_([a-z0-9]+)_(-[A-Za-z0-9_-]{19})_(.+)$/;

function convertDoc(doc, fileName) {
  const ch = doc.character ?? doc;
  const stored = {}; // last one wins, as in Roll20
  const lists = {}; // list → Map(rowId → {field: value})
  for (const a of ch.attribs ?? []) {
    const name = String(a.name);
    const row = ROW.exec(name);
    if (row) {
      const [, list, id, field] = row;
      lists[list] ??= new Map();
      if (!lists[list].has(id)) lists[list].set(id, {});
      lists[list].get(id)[field.toLowerCase()] = a.current;
    } else {
      stored[name.toLowerCase()] = a.current;
      if (a.max !== '' && a.max !== undefined) stored[name.toLowerCase() + '_max_stored'] = a.max;
    }
  }
  const warnings = [];
  const num = (v) => { const n = parseFloat(String(v ?? '').replace(',', '.')); return Number.isFinite(n) ? n : 0; };
  const sign = (n) => (n >= 0 ? `+${n}` : `${n}`);

  // Worker values, redone here.
  const level = num(stored.charnivel ?? 1) || 1;
  const fixed = {
    bonus_treino: level >= 22 ? 8 : level >= 15 ? 6 : level >= 7 ? 4 : 2,
    penalidades_armadura: Math.abs(num(stored.armadurapenalidade1)) + Math.abs(num(stored.armadurapenalidade2)),
  };
  for (const [a] of ATTRS) {
    // The old sheet keeps the score: modifier = floor(score / 2) − 5 (9 → −1, 26 → +8). Jogo do Ano keeps the modifier.
    // Exports often carry stale or duplicated *_mod values (Roll20 then shows 0), so the stored ones aren't used.
    const raw = num(stored[a]);
    fixed[a + '_mod'] = oldSheet ? Math.floor(raw / 2) - 5 : raw;
  }
  // Carga: quantity × weight of each item (the old sheet's "equipweight", Jogo do Ano's "equipslot"); over 3 × the Força
  // score, the old sheet takes 2 more from the skills with armor penalty.
  const weightKey = oldSheet ? 'equipweight' : 'equipslot';
  const gear = [];
  for (const r of lists.equipment?.values() ?? []) gear.push(r);
  const load = gear.reduce((n, r) => n + num(r.equipquantity) * num(r[weightKey]), 0);
  fixed.penalidades_armadura_carga = oldSheet ? (load > 3 * num(stored.for) ? 2 : 0) : num(stored.penalidades_armadura_carga);

  // Evaluate any attribute the way Roll20 would.
  const seen = new Set();
  const value = (name, ctx = {}) => {
    name = name.toLowerCase();
    if (name in ctx) return ctx[name];
    if (name in fixed) return fixed[name];
    if (/temp$|^condicao/.test(name)) return 0; // buffs and conditions off
    if (name in formulas) return evaluate(formulas[name], ctx, name);
    const v = name in stored ? stored[name] : defaults[name];
    if (typeof v === 'string' && /@\{/.test(v)) return evaluate(v, ctx, name);
    return num(v);
  };
  const evaluate = (expr, ctx = {}, who = '?') => {
    if (seen.has(who)) { warnings.push(`loop in ${who}`); return 0; }
    seen.add(who);
    try {
      let s = String(expr).replace(/@\{([\w-]+)\}/g, (_, n) => `(${value(n, ctx)})`);
      s = s.replace(/\bfloor\(/g, 'Math.floor(');
      if (!/^[\d\s+\-*/().]*(Math\.floor[\d\s+\-*/().]*)*$/.test(s)) { warnings.push(`${who}: can't compute "${expr}"`); return 0; }
      const r = Function(`return (${s || 0})`)();
      return Number.isFinite(r) ? r : 0;
    } finally { seen.delete(who); }
  };
  const text = (v) => String(v ?? '').trim();
  const clip = (s, n = 80) => (s.length > n ? s.slice(0, n - 1) + '…' : s);
  const rows = (list) => {
    const m = lists[list];
    if (!m) return [];
    const order = text(stored[`_reporder_repeating_${list}`]).split(',').filter((id) => m.has(id));
    return [...new Set([...order, ...m.keys()])].map((id) => m.get(id));
  };
  // What's written about something, with the sheet's values put in: "Teste: [[1d20+@{atuacaototal}]]" → "[[1d20+22]]",
  // which CriticalTable rolls when it's sent to the chat; one without dice is worked out ("CD [[10+8+5]]" → "CD 23").
  // "@{selected|x}" and "@{This Character|x}" are this sheet's; names it doesn't have, and other characters', stay as they are.
  const me = text(ch.name).replace(/\s/g, '').toLowerCase();
  const sum = (f) => {
    const s = f.replace(/\s+/g, '').replace(/\+-/g, '-').replace(/--/g, '+').replace(/\+\+/g, '+');
    if (!/^[\d+\-*/().]*(floor\([\d+\-*/().]*\)[\d+\-*/().]*)*$/.test(s) || !/\d/.test(s)) return null;
    try { const r = Function(`return (${s.replace(/floor\(/g, 'Math.floor(')})`)(); return Number.isFinite(r) ? r : null; } catch { return null; }
  };
  const withValues = (s) => {
    let out = text(s).replace(/@\{(?:([^|{}]+)\|)?([\w-]+)\}/g, (all, who, n) => {
      if (who && who.toLowerCase() !== 'selected' && who.replace(/\s/g, '').toLowerCase() !== me) return all;
      const k = n.toLowerCase(), raw = String((k in stored ? stored[k] : defaults[k]) ?? '');
      if (k in fixed || k in formulas || /@\{/.test(raw) || /^\s*-?\d+([.,]\d+)?\s*$/.test(raw)) return String(value(k));
      return text(raw) || (k === 'character_name' && text(ch.name)) || all; // a name, a race…
    });
    // inside out: a roll in a roll ("[[1d20+[[22+5]]]]") is its number first
    for (let i = 0; i < 5 && /\[\[[^\]]*\[\[/.test(out); i++) out = out.replace(/\[\[([^[\]]*)\]\](?=[^[]*\]\])/g, (all, f) => { const n = sum(f); return n === null ? `(${f})` : String(n); });
    return out.replace(/\[\[([^[\]]*)\]\]/g, (_, f) => {
      const n = sum(f);
      return n !== null ? String(n) : `[[${f.replace(/\s+/g, '').replace(/\+-/g, '-').replace(/--/g, '+').replace(/\+\+/g, '+')}]]`;
    });
  };

  // ---------- sheet ----------
  const sections = [];
  const notes = [];
  const defense = defenseTotal(value, stored, defaults, num);
  if (stored.defesatotal !== undefined && num(stored.defesatotal) !== defense) {
    warnings.push(`Defesa: computed ${defense}, Roll20 had ${stored.defesatotal} stored`);
  }
  // The spellcasting attribute (a new spell's CD is 10 + half the level + it): Jogo do Ano's cdatributo; on the older sheet, the
  // one its spells' CDs name most.
  const keyAttr = (() => {
    const named = (w) => ATTRS.find(([a]) => new RegExp(`@\\{${a}_mod\\}|^${a}$`, 'i').test(text(w)))?.[1];
    if (!oldSheet) return named(stored.cdatributo ?? defaults.cdatributo);
    const count = {};
    for (let c = 1; c <= 5; c++) for (const r of rows(`spells${c}`)) { const n = named(r.spellcd); if (n) count[n] = (count[n] ?? 0) + 1; }
    if (Object.keys(count).length) return Object.keys(count).sort((a, b) => count[b] - count[a])[0];
    // none named: with spells, the highest of the casters' attributes (Inteligência, Sabedoria, Carisma); the player may change it
    if (![1, 2, 3, 4, 5].some((c) => rows(`spells${c}`).length)) return undefined;
    return ATTRS.filter(([a]) => ['int', 'sab', 'car'].includes(a)).sort(([a], [b]) => fixed[b + '_mod'] - fixed[a + '_mod'])[0][1];
  })();
  const hpMax = value('vida_max');
  const mpMax = value('mana_max');
  // As the Tormenta20 model sheet: each line there even when Roll20 left it empty. Defesa is worked out on the sheet (10, the
  // attribute, the armor and shield below, which count only while worn, and the rest as Roll20 had it).
  const { useAttr, attr: defenseOf } = defenseAttr(stored, defaults);
  const defenseAttrName = useAttr ? ATTRS.find(([a]) => defenseOf.startsWith(a))?.[1] : undefined;
  const defenseRest = defense - 10 - num(stored.armaduradefesa1) - num(stored.armaduradefesa2) - (defenseAttrName ? value(defenseOf) : 0);
  const ARMADURA = [{"name": "Defesa", "type": "number", "total": true}, {"name": "Penalidade", "type": "number", "total": true}, {"name": "Espaços", "type": "number", "total": "all"}];
  const EQUIPAMENTO = [{"name": "Vestido", "type": "check", "total": true}, {"name": "Quantidade", "type": "number", "blank": 1}, {"name": "Espaços", "type": "number"}, {"name": "TOTAL", "type": "number", "total": "all", "formula": "=%Quantidade*%Espaços"}];
  const LOAD = {"label": "Carga", "value": "=%{Equipamento.TOTAL}+%{Ataques.Espaços}+%{Armadura e Escudo.Espaços}+floor(%{Dinheiro.Peso})", "max": "=10+2*max(0,%Força)+min(0,%Força)", "text": "Espaços do que você leva; moedas, pela coluna Por espaço em Dinheiro (1.000 ocupam 1).\nAcima do limite: sobrecarregado, penalidade de armadura –5 e deslocamento –3m. Nunca mais que o dobro do limite."};
  const WORN = {"label": "Itens vestidos", "value": "=%{Equipamento.Vestido}", "max": 4, "text": "Marque Vestido só nos itens com benefício em regras: no máximo quatro contam. A caixa do item liga ou desliga os bônus dele."};
  const DINHEIRO = [{"name": "Quantidade", "type": "number"}, {"name": "Por espaço", "type": "number", "blank": 1000}, {"name": "Peso", "type": "number", "total": "all", "formula": "=%Quantidade/%{Por espaço}"}];
  const TABS = {"Personagem": "Personagem", "Atributos": "Personagem", "Armadura e Escudo": "Personagem", "Deslocamento": "Personagem", "Proficiências": "Personagem", "Perícias": "Perícias", "Ataques": "Ataques", "Habilidades": "Poderes", "Poderes": "Poderes", "Equipamento": "Itens", "Dinheiro": "Itens"};
  sections.push({
    title: 'Personagem',
    entries: [
      ['Jogador', stored.playername], ['Raça', stored.trace], ['Origem', stored.torigin], ['Classe', stored.tlevel],
    ].map(([label, v]) => ({ label, ...(text(v) ? { value: clip(text(v), 200) } : {}) }))
      .concat([
        { label: 'Nível', value: level, say: true },
        { label: 'Experiência', ...(text(stored.xp) ? { value: num(stored.xp) } : {}), say: true },
        { label: 'PV', value: num(stored.vida), max: hpMax },
        { label: 'PM', value: num(stored.mana), max: mpMax },
        { label: 'Defesa', value: `=10${defenseAttrName ? `+%${defenseAttrName}` : ''}+%{Armadura e Escudo.Defesa}${defenseRest ? sign(defenseRest) : ''}`, say: true,
          text: defenseParts(value, stored, defaults, num, sign) },
        ...(oldSheet ? [] : [{ label: 'CD de magia', value: value('cdtotal') }]),
        ...(keyAttr ? [{ label: 'Atributo-chave', value: `=%${keyAttr}` }] : []),
        LOAD, WORN,
      ]),
  });
  sections.push({
    title: 'Atributos', columns: 3,
    entries: ATTRS.map(([a, label]) => ({ label, value: fixed[a + '_mod'], roll: sign(fixed[a + '_mod']) })),
  });
  // Armor and shield, by their own names: each a box (worn or not) with its Defesa and penalty, which the section adds up
  sections.push({
    title: 'Armadura e Escudo', kind: 'Armadura', addable: true, labels: { value: 'Armadura ou escudo' }, fields: ARMADURA,
    entries: [['Armadura', stored.armadura1, stored.armaduradefesa1, stored.armadurapenalidade1], ['Escudo', stored.armadura2, stored.armaduradefesa2, stored.armadurapenalidade2]]
      .filter(([, n, d, p]) => text(n) || num(d) || num(p))
      .map(([label, n, d, p]) => ({ label: clip(text(n)) || label, check: true, on: true, ...(text(n).length > 80 ? { text: clip(text(n), 2000) } : {}),
        action: { kind: 'Armadura', fields: { Tipo: label === 'Escudo' ? 'Escudo' : defenseAttrName ? 'Armadura leve' : 'Armadura pesada', Defesa: num(d), Penalidade: Math.abs(num(p)) } } })),
  });
  const skillTotals = {};
  sections.push({
    title: 'Perícias',
    entries: SKILLS.flatMap(([key, label]) => {
      if (key.startsWith('oficio')) {
        const what = text(stored[key + 'nome']);
        if (!what) return [];
        label = `${label} (${what})`;
      }
      const total = value(key + 'total');
      skillTotals[key] = total;
      const trained = num(stored[key + '_treinada']) === 1;
      // As on Roll20's row: the attribute chosen, training, others; half the level is in the total but not shown.
      const pick = text(stored[key + 'atributo2'] ?? defaults[key + 'atributo2']);
      const attr = ATTRS.find(([a]) => pick.includes(`@{${a}_mod}`));
      // The total as parts (docs/character-sheet-json.md): the attribute is the Atributos entry, so changing either changes
      // the skill; training is a box. What's left (armor and load penalty…) is a part of its own.
      const part = { attr: attr ? fixed[attr[0] + '_mod'] : 0, half: Math.floor(level / 2), train: trained ? fixed.bonus_treino : 0, other: num(stored[key + 'outros']) };
      // Roll20 takes the armor penalty off these (Acrobacia, Furtividade, Ladinagem): here it's the worn armor's own column.
      const worn = /@\{penalidades_armadura\}/.test(formulas[key + 'total'] ?? '');
      const rest = total - part.half - part.attr - part.train - part.other + (worn ? fixed.penalidades_armadura : 0);
      const load = worn && rest === -fixed.penalidades_armadura_carga;
      const e = {
        label: clip(label), roll: sign(total),
        parts: [
          ...(attr ? [{ label: attr[0].toUpperCase(), of: attr[1] }] : []),
          { label: '½ nível', value: '=floor(%Nível/2)' },
          { label: 'treino', value: '=2+2*min(1,floor(%Nível/7))+2*min(1,floor(%Nível/15))+2*min(1,floor(%Nível/22))', check: true, on: trained },
          { label: 'outros', value: part.other },
          ...(worn ? [{ label: 'penalidade', value: '=-max(0,%{Armadura e Escudo.Penalidade})' }] : []),
          ...(rest ? [{ label: load ? 'carga' : rest < 0 && !worn ? 'penalidade' : 'ajuste', value: rest }] : []),
        ],
      };
      if (key === 'iniciativa') e.kind = 'initiative';
      return [e];
    }),
  });

  // Attacks, powers and spells are actions of the system's kinds (Ataque, Poder, Magia: the Tormenta20 system file): their
  // columns are the kind's fields, and the kind rolls them (hit and damage, the PM cost, the CD and the save). Choices are
  // written as the system's lists name them; what isn't one of them stays as written.
  const given = (v) => (/^-*$/.test(text(v)) ? '' : text(v)); // "-": none
  const cap = (v) => v.charAt(0).toUpperCase() + v.slice(1);
  const plain = (s) => text(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const LISTS = {
    Execução: ['Livre', 'Reação', 'Movimento', 'Padrão', 'Completa'],
    Alcance: ['Pessoal', 'Toque', 'Curto', 'Médio', 'Longo', 'Ilimitado'],
    Escola: ['Abjuração', 'Adivinhação', 'Convocação', 'Encantamento', 'Evocação', 'Ilusão', 'Necromancia', 'Transmutação'],
    Duração: ['Instantânea', '1 Rodada', '1d4 rodadas', 'Sustentada', 'Cena', '1 dia', 'Permanente'],
    Resistência: ['Nenhuma', 'Reflexos Metade', 'Reflexos Parcial', 'Fortitude Metade', 'Fortitude Parcial', 'Vontade Anula', 'Vontade Parcial'],
  };
  const ALIAS = { voce: 'Pessoal', dia: '1 dia', rodada: '1 Rodada' };
  // the list's own name: "padrão" → Padrão, "Ação de Movimento" → Movimento, "(Necromancia)" → Necromancia
  const choose = (list, v) => {
    const w = plain(given(v));
    if (!w) return '';
    return LISTS[list].find((o) => plain(o) === w) ?? (ALIAS[w] && LISTS[list].includes(ALIAS[w]) ? ALIAS[w] : undefined)
      ?? LISTS[list].find((o) => new RegExp(`\\b${plain(o)}\\b`).test(w)) ?? cap(given(v));
  };
  // "Fortitude reduz à metade" → Fortitude Metade; "Fortitude Parcial ou Reflexos anula" → Fortitude Parcial
  const resistance = (v) => {
    const w = plain(given(v)).replace(/\./g, '');
    if (!w || /^nenhum/.test(w)) return '';
    const first = w.split(/ ou |\(/)[0], save = /fortitude|reflexos|vontade/.exec(first)?.[0];
    const how = /metade|reduz/.test(first) ? 'Metade' : /parcial/.test(first) ? 'Parcial' : /anula|desacredita/.test(first) ? 'Anula' : '';
    const name = save && how ? `${cap(save)} ${how}` : '';
    return LISTS.Resistência.includes(name) ? name : cap(given(v));
  };
  // The dice of "causa 2d8+2 pontos de dano" (Dano) or "recupera [[2d8+2]] pontos de vida" (Cura), before the "+N PM:" improvements.
  const rolled = (body) => {
    const main = text(body).split(/\n\s*\+\d+ PM/)[0];
    const m = /\[?\[?(\d+d\d+(?:\s*[+-]\s*\d+)?)\]?\]?\s+pontos de (dano|vida)/i.exec(main);
    return m ? { [m[2].toLowerCase() === 'dano' ? 'Dano' : 'Cura']: m[1].replace(/\s+/g, '') } : {};
  };
  const columns = (spec) => spec.map(([name, type, list]) => ({ name, type, ...(list ? { options: [], list } : {}) }));
  const filled = (cells) => {
    for (const k of Object.keys(cells)) if (cells[k] === '' || cells[k] === undefined) delete cells[k];
    return cells;
  };
  const entryOf = (label, body, cells, steps, from) => ({
    label: clip(label), ...(from ? { from } : {}), ...(body ? { text: clip(body, 4000) } : {}),
    ...(Object.keys(cells).length ? { cells } : {}), ...(steps ? { action: { steps } } : {}),
  });
  // The name of the power or spell as the system's saved actions have it (System → Actions): a table that has it takes its
  // fields and text from there, and the cells written here are what a table without it shows. "Nv2: Autoridade 1PM" →
  // Autoridade, "Médico de Campo - Origem" → Médico de Campo, "Bola de fogo (Mago 5)" → "Bola de fogo (Arcanista)": a class in
  // parentheses tells apart the classes' powers of one name ("Conhecimento Mágico (Arcanista)"); other notes go.
  const CLASS_NAMES = { arcanista: 'Arcanista', mago: 'Arcanista', maga: 'Arcanista', bruxo: 'Arcanista', bruxa: 'Arcanista', feiticeiro: 'Arcanista',
    feiticeira: 'Arcanista', barbaro: 'Bárbaro', bardo: 'Bardo', bucaneiro: 'Bucaneiro', cacador: 'Caçador', cavaleiro: 'Cavaleiro', clerigo: 'Clérigo',
    druida: 'Druida', frade: 'Frade', guerreiro: 'Guerreiro', inventor: 'Inventor', ladino: 'Ladino', lutador: 'Lutador', nobre: 'Nobre', paladino: 'Paladino' };
  const classIn = (note) => {
    const w = /^\s*(?:epico\s+)?([a-z]+)/.exec(plain(note))?.[1] ?? '';
    return CLASS_NAMES[w] ?? CLASS_NAMES[w.replace(/a$/, 'o')] ?? CLASS_NAMES[w.replace(/a$/, '')];
  };
  const fromName = (label) => {
    let w = text(label).replace(/[*✔✓]+/g, ' ').replace(/\s+/g, ' ').trim();
    if (!/\p{L}/u.test(w) || /^[\s\-=_~#^]{2,}|[\-=_~#]{3,}\s*$/u.test(w)) return '';
    w = w.replace(/^(?:(?:nv|n|cav)\.?\s*\d+\s*(?:\([^)]*\))?\s*:?|dist\s*:|treinamento\s*[:\-–]|poder concedido\s*[:\-–]|(?:origem|ra[cç]a)\s*[:\-–])\s*/i, '');
    w = w.split(/\s+[-–]\s+/)[0];
    let note = '';
    w = w.replace(/\s*\(([^()]*)\)?/g, (_, inner) => { note ||= classIn(inner) ?? ''; return ' '; }).replace(/\s+/g, ' ').trim();
    w = w.replace(/\s+(?:\d+\s*pms?\b.*|\d*d\d+\b.*|[+-]\d+)$/i, '').replace(/[\s.:;,]+$/, '').trim();
    return /\p{L}/u.test(w) ? (note ? `${w} (${note})` : w) : '';
  };

  const ATAQUE = columns([['Bônus Ataque', 'number'], ['Dano', 'number'], ['Dano Extra', 'formula'], ['Crítico', 'number'],
    ['Multiplicador', 'number'], ['Tipo de Dano', 'choice', '@damage'], ['Perícia utilizada', 'choice', '@attacks'],
    ['Alcance', 'choice', 'Alcance'], ['Atributo no dano', 'choice', 'Atributo'], ['Efeito', 'choice', '@effects'], ['Custo', 'number']]).concat([{ name: 'Espaços', type: 'number', total: 'all' }]);
  const attacks = [];
  for (const r of rows('attacks')) {
    const name = text(r.nomeataque);
    if (!/\p{L}/u.test(name) || (r.danoataque === undefined && r.bonusataque === undefined)) continue; // dividers
    const skill = text(r.ataquepericia || defaults.ataquepericia);
    // Dano: the weapon's own damage (a critical multiplies its dice). Dano Extra: the rest, as written (a partner's 1d8, +4…),
    // added once; a formula, so the player may edit it or add %Carisma. The attribute is its own choice, added by the kind.
    // a Roll20 note ("2 + [Arma Mágica] 1") is kept, words and all: the sheet skips it in the math and shows it with the roll
    const part = (v) => {
      const t = text(v).split(/(\[[^\]]*\])/).map(x => (x.startsWith('[') ? x : x.replace(/\s+/g, ''))).join('');
      return /^[+-]?0*$/.test(t.replace(/\[[^\]]*\]/g, '')) ? '' : t.replace(/^0\+(?=\[)/, '');
    };
    const dano = part(r.danoataque);
    const extra = [part(r.dadoextraataque), part(r.danoextraataque)];
    const how = text(r.modatributodano), attr = ATTRS.find(([a]) => how === `@{${a}_mod}`);
    if (how && !attr) { const n = evaluate(how, {}, 'modatributodano'); if (n) extra.push(String(n)); }
    const extraText = extra.filter(Boolean).join('+').replace(/\+-/g, '-').replace(/^\+/, '');
    const dice = /\d*d\d+/i.test(dano) ? [dano] : [];
    const cells = filled({
      'Bônus Ataque': /\[/.test(text(r.bonusataque)) ? part(r.bonusataque) : num(r.bonusataque), Dano: dano,
      'Dano Extra': extraText,
      Crítico: num(r.margemcriticoataque) || 20, Multiplicador: num(r.multiplicadorcriticoataque) || 2,
      'Tipo de Dano': cap(given(r.ataquetipodedano)), 'Perícia utilizada': SKILLS.find(([k]) => skill.includes(`@{${k}total}`))?.[1],
      Alcance: choose('Alcance', r.ataquealcance), 'Atributo no dano': attr?.[1],
    });
    // with no dice, the attack is the hit alone
    const steps = dice.length ? undefined : [{ do: 'atk', hit: '%{Perícia utilizada}+%{Bônus Ataque}' }, { do: 'effect', label: '%{Efeito}' }];
    attacks.push(entryOf(name, withValues(r.ataquedescricao), cells, steps));
  }
  sections.push({ title: 'Ataques', columns: 1, addable: true, kind: 'Ataque', fields: ATAQUE, entries: attacks });

  // Habilidades and Poderes: the Poder kind. Its type from the name ("(Bardo 2)" → Classe, "Origem - …" → Origem, a god's → Concedido);
  // what it costs and takes from the text ("você pode gastar uma ação de movimento e 2 PM"), or Jogo do Ano's own boxes.
  // the columns of the Poder kind as the Tormenta20 system file has them; a table's kind adds any it has more of
  const PODER = columns([['Tipo', 'choice', 'Poder'], ['Execução', 'choice', 'Execução'], ['Custo PM', 'number'], ['Custo PV', 'number'],
    ['Pré-requisito', 'text'], ['Efeito', 'choice', '@effects'], ['Cura', 'number'], ['Dano', 'number'], ['Dano Extra', 'number'],
    ['Bônus Ataque', 'number'], ['Perícia utilizada', 'choice', '@attacks'], ['Resistência', 'choice', '@saves'],
    ['Atributo no Dano', 'choice', 'Atributo'], ['Bônus', 'number'], ['Redução', 'number']]);
  const GODS = 'aharadak|allihanna|arsenal|azgher|hyninn|kallyadranoch|khalmyr|lena|lin-wu|marah|megalokk|nimb|oceano|sszzaas|tanna-toh|tenebra|thwor|thyatis|valkaria|wynna';
  const CLASSES = 'arcanista|barbaro|bardo|bucaneiro|cacador|cavaleiro|clerigo|druida|frade|guerreiro|inventor|ladino|lutador|nobre|paladino|treino|epico';
  const powerType = (label) => {
    const w = plain(label);
    if (/\borigem\b/.test(w)) return 'Origem';
    if (/\braca\b|\bracial\b/.test(w)) return 'Raça';
    if (new RegExp(`\\b(concedido|devocao|${GODS})\\b`).test(w)) return 'Concedido';
    if (new RegExp(`\\b(${CLASSES})\\b`).test(w)) return 'Classe';
    return '';
  };
  const powerUse = (body) => {
    const w = plain(body), m = /(?:pode|deve) gastar ([^.+]{0,40}?)(?<!ate )\b(\d+) pm\b/.exec(w);
    if (!m) return {};
    const sentence = w.slice(w.lastIndexOf('.', m.index) + 1, (w.indexOf('.', m.index + m[0].length) + 1 || w.length + 1) - 1);
    const act = /\breacao\b/.test(sentence) ? 'Reação' : /acao padrao/.test(sentence) ? 'Padrão' : /acao de movimento/.test(sentence) ? 'Movimento'
      : /acao completa/.test(sentence) ? 'Completa' : /acao livre/.test(sentence) ? 'Livre' : '';
    return { Custo: Number(m[2]), Execução: act };
  };
  const powers = (title, list, nameKey, descKey) => {
    const items = rows(list).filter((r) => /\p{L}/u.test(text(r[nameKey])));
    sections.push({
      title, columns: 1, addable: true, kind: 'Poder', fields: PODER,
      entries: items.map((r) => {
        const name = text(r[nameKey]), body = withValues(r[descKey]), use = powerUse(body);
        const own = { Execução: given(r.skillexecucao) ? choose('Execução', r.skillexecucao) : '', Custo: num(r.skillpm) || '' };
        if (/^[\s\-=_*~#]{3,}|[\-=_*~#]{3,}\s*$/.test(name)) return entryOf(name, body, {}); // a divider: "--- Humano ---"
        const Custo = own.Custo || use.Custo, { Dano, Cura } = Custo ? rolled(body) : {}; // dice only of what's used (a natural weapon's aren't)
        const needs = /pr[ée]-requisitos?:\s*([^.\n]+)/i.exec(body ?? '')?.[1]?.trim(); // "Pré-requisito: 4º nível de druida."
        return entryOf(name, body, filled({ Tipo: powerType(name), Execução: own.Execução || use.Execução, 'Custo PM': Custo, 'Pré-requisito': needs, Cura, Dano }),
          undefined, fromName(name));
      }),
    });
  };
  powers('Habilidades', 'abilities', 'nameability', 'abilitydescription');
  powers('Poderes', 'powers', 'namepower', 'powerdescription');

  // Spells: the Magia kind; the circle sets the PM cost. The CD is left to the kind's (10 + half the level + Atributo-chave)
  // when it's that; otherwise, as a formula of the sheet.
  const attrOf = (k) => ATTRS.find(([a]) => a === k.toLowerCase().slice(0, 3));
  const keyCode = ATTRS.find(([, l]) => l === keyAttr)?.[0];
  const usualCd = keyCode !== undefined ? 10 + Math.floor(level / 2) + fixed[keyCode + '_mod'] : undefined;
  // The older sheet's [[12+@{metade_do_nivel}+@{car_mod}]] → =12+floor(%Nível/2)+%Carisma, "CAR" → the usual 10 + half the
  // level + Carisma; Jogo do Ano's is the sheet's CD de magia plus the spell's.
  const spellCd = (raw) => {
    const w = given(raw);
    if (!oldSheet) {
      const n = num(w), usual = value('cdtotal') === usualCd;
      if (usual) return n ? `=10+floor(%Nível/2)+%{Atributo-chave}${sign(n)}` : undefined;
      return n ? `=%{CD de magia}${sign(n)}` : '=%{CD de magia}';
    }
    if (!w) return undefined;
    if (/^-?\d+$/.test(w)) return Number(w);
    const attr = /^[a-z]{3}$/i.test(w) && attrOf(w);
    if (attr) return attr[1] === keyAttr ? undefined : `=10+floor(%Nível/2)+%${attr[1]}`;
    const f = /^\[\[(.*)\]\]$/.exec(w)?.[1];
    if (!f) return undefined;
    let ok = true;
    const out = f.replace(/@\{([\w-]+)\}/g, (_, n) => {
      const k = n.toLowerCase(), a = /^(\w{3})_mod$/.exec(k);
      if (k === 'metade_do_nivel') return 'floor(%Nível/2)';
      if (a && attrOf(a[1])) return `%${attrOf(a[1])[1]}`;
      ok = false; return '';
    }).replace(/\s+/g, '');
    if (ok && out === `10+floor(%Nível/2)+%${keyAttr}`) return undefined;
    return ok && /^[\d+\-*/().%\wÀ-ú{}]*$/u.test(out) ? `=${out}` : evaluate(f, {}, 'spellcd') || undefined;
  };
  const MAGIA = columns([['Círculo', 'choice', 'Círculo'], ['Escola', 'choice', 'Escola'], ['CD', 'number'], ['Execução', 'choice', 'Execução'],
    ['Alcance', 'choice', 'Alcance'], ['Alvo', 'text'], ['Área', 'text'], ['Duração', 'choice', 'Duração'],
    ['Resistência', 'choice', 'Resistência'], ['Efeito', 'choice', '@effects'], ['Dano', 'number'], ['Cura', 'text']]);
  for (let c = 1; c <= 5; c++) {
    const items = rows(`spells${c}`).filter((r) => /\p{L}/u.test(text(r.namespell)));
    sections.push({
      title: `Magias de ${c}º círculo`, columns: 1, addable: true, kind: 'Magia', fields: MAGIA,
      entries: items.map((r) => {
        const where = given(r.spellalvoarea), area = /^(linha|cone|esfera|quadrado|cilindro|cubo|area)\b/.test(plain(where));
        const body = withValues(r.spelldescription);
        return entryOf(text(r.namespell), body, filled({
          Círculo: String(c), Escola: choose('Escola', r.spelltipo), CD: spellCd(r.spellcd), Execução: choose('Execução', r.spellexecucao),
          Alcance: choose('Alcance', r.spellalcance), [area ? 'Área' : 'Alvo']: where, Duração: choose('Duração', r.spellduracao),
          Resistência: resistance(r.spellresistencia), ...rolled(body),
        }), undefined, fromName(r.namespell));
      }),
    });
  }
  // Equipment, its spaces added up; money apart, as the Tormenta20 model sheet has them (T$ and TO$ always, jewels when there are)
  const items = rows('equipment').filter((r) => text(r.equipname));
  sections.push({
    title: 'Equipamento', kind: 'Item', labels: { value: 'Equipamento' }, addable: true,
    fields: EQUIPAMENTO,
    entries: items.map((r) => {
      const cells = {};
      if (text(r.equipquantity)) cells.Quantidade = num(r.equipquantity);
      if (num(r[weightKey])) cells.Espaços = num(r[weightKey]);
      return { label: clip(text(r.equipname)), ...(Object.keys(cells).length ? { cells } : {}) };
    }),
  });
  const coins = (v) => (!text(v) ? {} : /^\s*-?\d+([.,]\d+)?\s*$/.test(text(v)) ? { cells: { Quantidade: num(v) } } : { text: clip(text(v), 2000) });
  sections.push({
    title: 'Dinheiro', labels: { value: 'Moeda' }, addable: true, fields: DINHEIRO,
    entries: [{ label: 'T$', ...coins(stored.ts) }, { label: 'TO$', ...coins(stored.to) }, ...(text(stored.joia) ? [{ label: 'Joias', text: clip(text(stored.joia), 2000) }] : [])],
  });
  if (text(stored.proficiencias)) notes.unshift(`Proficiências: ${text(stored.proficiencias)}`);
  if (text(stored.charnotes)) notes.push(`\nAnotações\n${text(stored.charnotes)}`);
  const macros = (ch.abilities ?? []).filter((a) => text(a.action));
  if (macros.length) notes.push(`\nMacros do Roll20 (não importadas)\n${macros.map((a) => `• ${a.name}: ${text(a.action)}`).join('\n')}`);

  // Limits (docs/character-sheet-json.md): 50 sections, 300 entries.
  let room = 300;
  for (const s of sections) {
    if (s.entries.length > room) { warnings.push(`${s.title}: cut to ${room} entries (300 per sheet)`); s.entries = s.entries.slice(0, room); }
    room -= s.entries.length;
  }

  const sheet = {
    format: 'criticaltable-sheet',
    name: text(ch.name) || fileName,
    system: 'Tormenta20',
    sections: sections.filter((s) => s.entries.length || s.addable).map((s) => ({ ...s, tab: TABS[s.title] ?? (s.kind === 'Magia' ? 'Magias' : 'Personagem') })),
    notes: notes.join('\n').trim() || undefined,
  };
  return { sheet, warnings, skillTotals, defense, hp: [num(stored.vida), hpMax], mp: [num(stored.mana), mpMax] };
}

// Defesa's parts, as Roll20's row shows them: 10 + attribute (when ticked) + armor + shield + others.
function defenseParts(value, stored, defaults, num, sign) {
  const { useAttr, attr } = defenseAttr(stored, defaults);
  const which = attr.replace(/_?mod$/, '');
  return [
    '10',
    `${which.toUpperCase()} ${useAttr ? sign(value(which + '_mod')) : '(não)'}`,
    `armadura ${sign(num(stored.armaduradefesa1))}`, `escudo ${sign(num(stored.armaduradefesa2))}`,
    `outros ${sign(num(stored.defesaoutros))}`,
  ].join(' · ');
}

// Defesa (sheet worker): 10 + armor + shield + others + the chosen attribute (Destreza by default, when ticked).
function defenseTotal(value, stored, defaults, num) {
  let total = 10 + num(stored.armaduradefesa1) + num(stored.armaduradefesa2) + num(stored.defesaoutros);
  const { useAttr, attr } = defenseAttr(stored, defaults);
  if (useAttr) total += value(attr);
  return total;
}

// The old sheet adds Destreza when "defesadestreza" is Sim (1, the default; Não in heavy armor); Jogo do Ano has the
// tick as "defesaatributo" and lets the attribute be chosen ("modatributodefesa").
function defenseAttr(stored, defaults) {
  if (oldSheet) return { useAttr: String(stored.defesadestreza ?? defaults.defesadestreza ?? '1') === '1', attr: 'des_mod' };
  return {
    useAttr: String(stored.defesaatributo ?? defaults.defesaatributo ?? '1') === '1',
    attr: String(stored.modatributodefesa || defaults.modatributodefesa || 'des_mod').replace(/\W/g, ''),
  };
}

// ---- core end ----

if (script) {
  const own = fs.readFileSync(new URL(import.meta.url), 'utf8');
  const core = own.slice(own.indexOf('// ---- core: '), own.indexOf('// ---- core end ----'));
  fs.writeFileSync(script, `// Tormenta20 (Roll20, ${oldSheet ? 'the older "Tormenta20" sheet' : 'Jogo do Ano'}) character export → CriticalTable sheet. A converter script for a table:
// Game master panel → System → Sheets. Made by tools/roll20-tormenta20/convert.mjs --script; don't edit, make it again.
const oldSheet = ${oldSheet};
const formulas = ${JSON.stringify(formulas)};
const defaults = ${JSON.stringify(defaults)};

${core}
// Only exports of this script's Roll20 sheet: with the other sheet's script also on the table, each reads its own.
function accepts(data) {
  return sheetModel(data) === (oldSheet ? 'old' : 'jda');
}

function convert(data) {
  const { sheet, warnings } = convertDoc(data, 'Personagem');
  if (warnings.length) sheet.notes = ['Avisos da conversão', ...warnings.map((w) => '• ' + w)].join('\\n') + (sheet.notes ? '\\n\\n' + sheet.notes : '');
  return sheet;
}
`);
  console.log(`→ ${script} (${Math.round(fs.statSync(script).size / 1024)} KB)`);
  process.exit(0);
}

fs.mkdirSync(outDir, { recursive: true });
for (const file of files) {
  const doc = JSON.parse(fs.readFileSync(file, 'utf8'));
  const { sheet, warnings, skillTotals, defense, hp, mp } = convertDoc(doc, path.basename(file, '.json'));
  const model = sheetModel(doc);
  if (model !== (oldSheet ? 'old' : 'jda')) warnings.push(model ? `this export is from the ${model === 'old' ? 'older' : 'Jogo do Ano'} sheet: give that sheet's HTML` : 'this is not a Tormenta20 export');
  const out = path.join(outDir, path.basename(file));
  fs.writeFileSync(out, JSON.stringify(sheet, null, 2));
  const count = sheet.sections.reduce((n, s) => n + s.entries.length, 0);
  console.log(`\n${sheet.name}\n  → ${out} (${sheet.sections.length} sections, ${count} entries)`);
  console.log(`  PV ${hp.join('/')}  PM ${mp.join('/')}  Defesa ${defense}  Luta ${skillTotals.luta}  Pontaria ${skillTotals.pontaria}  Iniciativa ${skillTotals.iniciativa}`);
  for (const w of warnings) console.log(`  ! ${w}`);
}
