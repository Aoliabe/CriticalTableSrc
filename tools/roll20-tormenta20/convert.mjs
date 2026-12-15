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
  sections.push({
    title: 'Personagem',
    entries: [
      ['Jogador', stored.playername], ['Raça', stored.trace], ['Origem', stored.torigin],
      ['Classe', stored.tlevel], ['Nível', stored.charnivel],
    ].filter(([, v]) => text(v)).map(([label, v]) => ({ label, value: label === 'Nível' ? level : clip(text(v), 200) }))
      .concat([
        { label: 'PV', value: num(stored.vida), max: hpMax },
        { label: 'PM', value: num(stored.mana), max: mpMax },
        { label: 'Defesa', value: defense, text: defenseParts(value, stored, defaults, num, sign) },
        ...(oldSheet ? [] : [{ label: 'CD de magia', value: value('cdtotal') }]),
        ...(keyAttr ? [{ label: 'Atributo-chave', value: `=%${keyAttr}` }] : []),
      ]),
  });
  sections.push({
    title: 'Atributos', columns: 3,
    entries: ATTRS.map(([a, label]) => ({ label, value: fixed[a + '_mod'], roll: sign(fixed[a + '_mod']) })),
  });
  // Armor and shield: each a box (worn or not) with its Defesa and penalty.
  const worn = [[stored.armadura1, stored.armaduradefesa1, stored.armadurapenalidade1], [stored.armadura2, stored.armaduradefesa2, stored.armadurapenalidade2]]
    .filter(([n]) => text(n));
  if (worn.length) sections.push({
    title: 'Armadura e Escudo', labels: { value: 'Defesa' }, fields: [{ name: 'Penalidade', type: 'number' }],
    entries: worn.map(([n, d, p]) => ({ label: clip(text(n)), value: num(d), check: true, on: true, cells: { Penalidade: Math.abs(num(p)) } })),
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
      const rest = total - part.half - part.attr - part.train - part.other;
      const e = {
        label: clip(label), roll: sign(total),
        parts: [
          ...(attr ? [{ label: attr[0].toUpperCase(), of: attr[1] }] : []),
          { label: '½ nível', value: part.half },
          { label: 'treino', value: fixed.bonus_treino, check: true, on: trained },
          { label: 'outros', value: part.other },
          ...(rest ? [{ label: rest < 0 ? 'penalidade' : 'ajuste', value: rest }] : []),
        ],
      };
      if (key === 'iniciativa') e.kind = 'initiative';
      return [e];
    }),
  });

  const attacks = [];
  for (const r of rows('attacks')) {
    const name = text(r.nomeataque);
    if (!/\p{L}/u.test(name) || (r.danoataque === undefined && r.bonusataque === undefined)) continue; // dividers
    const skill = text(r.ataquepericia || defaults.ataquepericia).replace(/\+@\{condicao\w+\}/g, '');
    const hit = evaluate(skill, {}, 'ataquepericia') + num(r.bonusataque);
    const mod = r.modatributodano === undefined ? 0 : evaluate(text(r.modatributodano), {}, 'modatributodano');
    const flat = mod + num(r.danoextraataque);
    const dice = [text(r.danoataque), text(r.dadoextraataque)].filter((d) => d && d !== '0').join('+');
    const e = { label: clip(name), kind: 'attack', roll: sign(hit) };
    if (dice || flat) e.damage = `${dice || '0'}${flat ? sign(flat) : ''}`;
    const threat = num(r.margemcriticoataque) || 20;
    const times = num(r.multiplicadorcriticoataque) || 2;
    if (threat !== 20) e.threat = threat;
    if (times !== 2) e.times = times;
    const skillName = SKILLS.find(([k]) => skill.includes(`@{${k}total}`))?.[1];
    const about = [skillName, text(r.ataquetipodedano), text(r.ataquealcance)].filter((x) => x && x !== '-').join(' · ');
    if (about) e.value = clip(about, 200);
    if (text(r.ataquedescricao)) e.text = clip(withValues(r.ataquedescricao), 4000);
    attacks.push(e);
  }
  if (attacks.length) sections.push({ title: 'Ataques', columns: 1, addable: true, entries: attacks });

  // A list of named things; what's written about each opens under it (`text`).
  const describe = (title, list, nameKey, descKey, details) => {
    const items = rows(list).filter((r) => text(r[nameKey]));
    if (!items.length) return;
    sections.push({
      title, columns: 1, addable: true,
      entries: items.map((r) => {
        const d = details ? details(r) : {};
        const body = [d.form, withValues(r[descKey])].filter(Boolean).join('\n\n');
        return { label: clip(text(r[nameKey])), value: d.value ? clip(d.value, 200) : undefined, text: body ? clip(body, 4000) : undefined };
      }),
    });
  };
  describe('Habilidades', 'abilities', 'nameability', 'abilitydescription');
  describe('Poderes', 'powers', 'namepower', 'powerdescription');
  // Spells are actions of the system's "Magia" kind (docs/examples/tormenta20-actions.json): their columns are its fields, the
  // circle sets what they cost. Choices are written as the system's lists name them; what isn't one of them stays as written.
  const given = (v) => (/^-*$/.test(text(v)) ? '' : text(v)); // "-": none
  const cap = (v) => v.charAt(0).toUpperCase() + v.slice(1);
  const PLACES = { 'você': 'Pessoal', 'voce': 'Pessoal' };
  const attrOf = (k) => ATTRS.find(([a]) => a === k.toLowerCase().slice(0, 3));
  // The CD as a formula of the sheet: the older sheet's [[12+@{metade_do_nivel}+@{car_mod}]] → =12+floor(%Nível/2)+%Carisma,
  // "CAR" → the usual 10 + half the level + Carisma; Jogo do Ano's is the sheet's CD de magia plus the spell's.
  const spellCd = (raw) => {
    const w = given(raw);
    if (!oldSheet) return num(w) ? `=%{CD de magia}${sign(num(w))}` : '=%{CD de magia}';
    if (!w) return undefined;
    if (/^-?\d+$/.test(w)) return Number(w);
    const attr = /^[a-z]{3}$/i.test(w) && attrOf(w);
    if (attr) return `=10+floor(%Nível/2)+%${attr[1]}`;
    const f = /^\[\[(.*)\]\]$/.exec(w)?.[1];
    if (!f) return undefined;
    let ok = true;
    const out = f.replace(/@\{([\w-]+)\}/g, (_, n) => {
      const k = n.toLowerCase(), a = /^(\w{3})_mod$/.exec(k);
      if (k === 'metade_do_nivel') return 'floor(%Nível/2)';
      if (a && attrOf(a[1])) return `%${attrOf(a[1])[1]}`;
      ok = false; return '';
    }).replace(/\s+/g, '');
    return ok && /^[\d+\-*/().%\wÀ-ú{}]*$/u.test(out) ? `=${out}` : evaluate(f, {}, 'spellcd') || undefined;
  };
  const SPELL_FIELDS = [
    { name: 'Escola', type: 'text' },
    { name: 'Execução', type: 'choice', list: 'Execução', options: ['Padrão', 'Movimento', 'Completa', 'Livre', 'Reação'] },
    { name: 'Alcance', type: 'choice', list: 'Alcance', options: ['Pessoal', 'Toque', 'Curto', 'Médio', 'Longo', 'Ilimitado'] },
    { name: 'Duração', type: 'choice', list: 'Duração', options: ['Instantânea', '1 rodada', 'Cena', 'Sustentada', '1 dia', 'Permanente'] },
    { name: 'Alvo/Área', type: 'text' },
    { name: 'Resistência', type: 'text' },
    { name: 'CD', type: 'number' },
  ];
  for (let c = 1; c <= 5; c++) {
    const items = rows(`spells${c}`).filter((r) => text(r.namespell));
    if (!items.length) continue;
    sections.push({
      title: `Magias de ${c}º círculo`, columns: 1, addable: true, kind: 'Magia', fields: SPELL_FIELDS,
      entries: items.map((r) => {
        const resist = given(r.spellresistencia), save = /^(nenhum|none)/i.test(resist) ? '' : resist;
        const cells = {
          Escola: cap(given(r.spelltipo)), Execução: cap(given(r.spellexecucao)),
          Alcance: PLACES[given(r.spellalcance).toLowerCase()] ?? cap(given(r.spellalcance)),
          Duração: cap(given(r.spellduracao)), 'Alvo/Área': given(r.spellalvoarea), Resistência: cap(save), CD: spellCd(r.spellcd),
        };
        for (const k of Object.keys(cells)) if (cells[k] === '' || cells[k] === undefined) delete cells[k];
        const outcome = /metade/i.test(save) ? 'half' : /parcial/i.test(save) ? 'partial' : /anula|desacredita/i.test(save) ? 'none' : undefined;
        const body = withValues(r.spelldescription);
        return {
          label: clip(text(r.namespell)), ...(body ? { text: clip(body, 4000) } : {}), cells,
          action: { kind: 'Magia', fields: { Círculo: c }, steps: [],
            ...(save ? { resist: { save: cap(save.split(/[\s,(]+/)[0]), ...(outcome ? { onSuccess: outcome } : {}) } } : {}) },
        };
      }),
    });
  }
  const items = rows('equipment').filter((r) => text(r.equipname));
  const money = [['T$', stored.ts], ['TO', stored.to], ['Joia', stored.joia]].filter(([, v]) => text(v));
  if (items.length || money.length) {
    sections.push({
      title: 'Equipamento', addable: true,
      fields: [{ name: 'Quantidade', type: 'number' }, { name: 'Espaços', type: 'number', total: true }],
      entries: [
        ...items.map((r) => {
          const cells = {};
          if (text(r.equipquantity)) cells.Quantidade = num(r.equipquantity);
          if (num(r[weightKey])) cells.Espaços = num(r[weightKey]);
          return { label: clip(text(r.equipname)), ...(Object.keys(cells).length ? { cells } : {}) };
        }),
        ...(load ? [{ label: 'Carga', value: Math.round(load * 10) / 10 }] : []),
        ...money.map(([label, v]) => ({ label, value: /^\s*-?\d+([.,]\d+)?\s*$/.test(text(v)) ? num(v) : clip(text(v), 200) })),
      ],
    });
  }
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
    sections: sections.filter((s) => s.entries.length),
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
