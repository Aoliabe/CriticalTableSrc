// actionRules.ts — what an action (a spell, a power, a skill's use) is in a given game: the system file's `actions` block.
// The action itself (apps/web shared/sheet/action.ts) is the same in every game; the game names the rest: its lists of
// words (activations, ranges…), and its kinds (spell, power…), each with the fields its actions fill in (each a text, a
// number, a pick from a list or a formula) and what using one costs (a resource and a formula, with the most spent at once).
// Nothing here is any one game's: Tormenta20's circles, costs and DC are fields and formulas a maker writes
// (docs/examples/tormenta20-actions.json). Damage types, elements and saves are the targets' own (`targets.types`, `saveFrom`).

/** What a kind's field holds: words, a number, one of a list's options, a formula of the sheet and the action's own fields, or
 *  another entry of the sheet it's on ("Munição": a row of the equipment). */
export const FIELD_TYPES = ["text", "number", "choice", "formula", "row"] as const;
export type FieldType = (typeof FIELD_TYPES)[number];
/** What the table reads a field as, beyond showing it: how far the action reaches; its resistance's difficulty; the resistance
 *  itself ("Vontade anula": the test, and what a success does); an attack's critical (from what number, and what it multiplies);
 *  its damage's type or element; the defense its attacks are compared to (one of the table's, `targets.defense`); what it does
 *  when its bearer is hit ("reduz à metade", "aumenta a defesa": its "when hit") and by how much. */
export const FIELD_ROLES = ["range", "dc", "save", "threat", "times", "type", "defense", "react", "reactBy", "duration"] as const;
/** Whether a field of this type can take this role: a range is a pick or a number, a DC a number, a resistance or what's done
 *  when hit words or a pick, a critical or how much is cut a number. */
export function roleFits(role: string, type: string): boolean {
  return role === "range" ? type === "choice" || type === "number" : role === "dc" ? type === "formula" || type === "number"
    : role === "save" || role === "type" || role === "defense" || role === "react" || role === "duration" ? type === "text" || type === "choice"
    : role === "threat" || role === "times" || role === "reactBy" ? type === "number" || type === "formula" : false;
}
export type FieldRole = (typeof FIELD_ROLES)[number];
/**
 * How long the effects an action puts on last, read off its duration field ("Cena", "3 rodadas", "1d4 rounds", "1 minuto"): a
 * duration as effects have it ("scene", "3", "1d4"; a minute is 10 rounds), "" for until taken off (hours, days, permanent), or
 * undefined when it doesn't say (instantaneous, sustained, see the text): then each effect lasts its own.
 */
export function durationOfText(raw: unknown): string | undefined {
  const s = typeof raw === "string" ? raw.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim() : "";
  if (!s) return undefined;
  if (/\b(cena|scene|encounter|encontro)\b/.test(s)) return "scene";
  if (/\b(combate|luta|fight|combat|batalha|battle)\b/.test(s)) return "fight";
  const n = /(\d{0,2}d\d{1,3}(?:[+-]\d{1,2})?|\d{1,3})\s*(rodadas?|turnos?|rounds?|turns?|minutos?|minutes?|min)\b/.exec(s);
  if (n) {
    if (/d/.test(n[1]!)) return /^min/.test(n[2]!) ? undefined : n[1]!;
    const k = Number(n[1]) * (/^min/.test(n[2]!) ? 10 : 1);
    return k > 0 ? String(Math.min(99, k)) : undefined;
  }
  if (/^(rodada|turno|round|turn)$/.test(s)) return "1";
  if (/\b(horas?|hours?|dias?|days?|semanas?|weeks?|permanente|permanent|ate ser dissipad|until dispelled)\b/.test(s)) return "";
  return undefined;
}
/** What an option of the turn list (System -> Actions, `turns.list`) is to the turn: the part moving spends, or the one acting out
 *  of turn spends; the part it falls back on when none of it is left (a move from an action); what it takes of other parts instead
 *  of itself (a full action: a standard one and a move). */
export const OPTION_ROLES = ["move", "reaction"] as const;
export type OptionRole = (typeof OPTION_ROLES)[number];
export type OptionTurn = { role?: OptionRole; or?: string; takes?: { name: string; n: number }[] };
/** A list's option, with a number when it stands for one (a range's distance in the table's unit; of the turn list, how many a
 *  turn has, none for as many as wanted); `cells`: what it has in the list's columns, by column name. */
export type ActionOption = { name: string; value?: number; turn?: OptionTurn; cells?: Record<string, string | number> };
/**
 * A list's column beyond its number: what each option has in it. Some the table reads: `save`, the test a resistance rolls
 * (Vontade); `outcome`, what a success does (none, half, partial, or an option of an outcomes list). A `number` (or `text`,
 * dice too) is read in formulas as %{Field:Column}: the column of the option the field picked ("%{Tamanho:Dano}"). `list`: one
 * of another list's options (`list` names it). An outcomes list is one with a `damage` column (what's left of the damage on a
 * success: "%Dano/2", any name not a resource being the damage) or an `effects` one (which of the attack's effects stay).
 * `mod` (Modifies): a whole number the token sizes' list adds to `to`, a sheet roll, a resource or a list (sizes.ts);
 * `for`: only on rolls with that attack tag or that pick of a pinned list (a list's name: any of its options).
 */
export const COLUMN_KINDS = ["number", "text", "list", "save", "outcome", "damage", "effects", "mod"] as const;
export type ColumnKind = (typeof COLUMN_KINDS)[number];
export const OUTCOMES = ["none", "half", "partial"] as const;
/** Which of the attack's effects stay on a success: none, all, half their turns (the table's rule when not said). */
export const OUTCOME_EFFECTS = ["none", "all", "half"] as const;
export type ListColumn = { name: string; kind: ColumnKind; list?: string; to?: string; for?: string };
/** A resistance's success, as an outcomes list's option says it. */
export type SaveOutcome = { name: string; left?: string; effects?: (typeof OUTCOME_EFFECTS)[number] };
/** The lists whose options are outcomes: with a damage or an effects column. */
export const outcomeLists = (r: Pick<ActionRules, "lists">) => r.lists.filter(l => l.columns?.some(c => c.kind === "damage" || c.kind === "effects"));
/** An outcomes list's option by name: what's left of the damage and which effects stay. */
export function saveOutcomeOf(r: Pick<ActionRules, "lists">, name: string | undefined): SaveOutcome | undefined {
  const n = (name ?? "").trim().toLowerCase();
  if (!n) return undefined;
  for (const l of outcomeLists(r)) {
    const o = l.options.find(x => x.name.toLowerCase() === n);
    if (!o) continue;
    const dmg = l.columns!.find(c => c.kind === "damage"), eff = l.columns!.find(c => c.kind === "effects");
    const left = dmg && o.cells?.[dmg.name], effects = eff && o.cells?.[eff.name];
    return { name: o.name, ...(typeof left === "string" || typeof left === "number" ? { left: String(left) } : {}),
      ...(OUTCOME_EFFECTS.includes(effects as never) ? { effects: effects as SaveOutcome["effects"] } : {}) };
  }
  return undefined;
}
/** `pin`: shown in the roll pop-up, to pick one of its options for the roll (they go with it as tags the targets' rules may name).
 *  `missing`: the roll of an option a sheet doesn't have ("floor(%Nível/2)+%Atributo"): a name that is one of the list's columns is
 *  the option's cell there, a number or the sheet entry it names; an option with that cell empty has none (`missingRolls`). */
export type ActionList = { name: string; options: ActionOption[]; pin?: boolean; columns?: ListColumn[]; missing?: string };
const REF = /%(?:[{"“]\s*([^{}"“”%]{1,80}?)\s*[}"”]|([\p{L}\p{N}_]{1,80}))/gu;
const sameName = (a: string, b: string) => a.trim().normalize("NFC").toLowerCase() === b.trim().normalize("NFC").toLowerCase();
/** What a sheet rolls for the options it doesn't have: each option of the lists with a `missing` formula, the cells put in it. */
export function missingRolls(r: Pick<ActionRules, "lists">): { name: string; formula: string }[] {
  return r.lists.flatMap(l => !l.missing ? [] : l.options.flatMap(o => {
    let lacks = false;
    const formula = l.missing!.replace(REF, (all, braced?: string, bare?: string) => {
      const c = l.columns?.find(x => sameName(x.name, braced ?? bare ?? "")), v = c && o.cells?.[c.name];
      if (!c) return all;
      if (v === undefined || v === "") { lacks = true; return all; }
      return typeof v === "number" ? `(${v})` : `%{${v}}`;
    });
    return lacks ? [] : [{ name: o.name, formula }];
  }));
}
/** A list's `missing` formula after a column is renamed. */
export const renamedInMissing = (formula: string, was: string, now: string) =>
  formula.replace(REF, (all, braced?: string, bare?: string) => (sameName(braced ?? bare ?? "", was) ? `%{${now}}` : all));
export type ActionFieldDef = {
  name: string;
  type: FieldType;
  /** a choice's list, by name; a formula's, the dice its "+1" moves along ("Passos de Dano": apps/web dieSteps.ts) */
  list?: string;
  /** a row's: which entries it offers, as `KindMods` says it (none: any kind's) */
  of?: KindMods;
  /** what a new action starts with (a formula field's formula: "10+floor(%Nível/2)+%Sabedoria") */
  default?: string;
  role?: FieldRole;
};
/** What using one costs: the resource, a formula of the action's fields and the sheet ("pick(%Círculo, 1, 3, 6, 10, 15)"),
 *  and the most one may spend at once ("%Nível"). */
export type ActionCostRule = { resource: string; formula: string; most?: string };
/**
 * What using one takes from a number column of the sheet (ammo, charges, a potion): `formula` from `column`, the first of its names
 * (commas) the row has a number in. `row`: the field that names the entry that pays ("Munição"); none: the entry itself. An empty
 * field in either leaves it out. `leaves`: the entry that gets as many, in the last column named ("Frasco vazio", "%Deixa"); none: nothing.
 */
export type SpendRule = { column: string; formula: string; row?: string; leaves?: string };
/** off: nothing is taken; count: what there is, said in the chat; warn: and it says when there wasn't enough; block: players can't without it. */
export const SPEND_MODES = ["off", "count", "warn", "block"] as const;
export type SpendMode = (typeof SPEND_MODES)[number];
/** What a system that doesn't say does (it only matters where its kinds spend). */
export const DEFAULT_SPENDING: SpendMode = "warn";
/** A step every action of a kind takes when it says none of its own, written with the action's fields: an attack
 *  `{ "do": "atk", "hit": "%{Bônus}", "dice": "%{Dano}" }`. Its type is the action's damage type field's, when it has one. */
/** `vs`: an opposed test's names ("Luta, Atletismo"); `effect`: an effect put on the targets it hits; `remove`: effects it ends on them, by name or tag
 *  ("Poisoned, Disease"); all may name fields. */
export type KindStep = { do: "atk" | "heal" | "save" | "effect" | "say"; dice?: string; hit?: string; extra?: string; /** the damage type of `extra`; empty: the attack's */ extraType?: string; vs?: string; effect?: string; remove?: string; label?: string;
  /** an attack's, only on those it crits: an effect put on them, and the type its damage has instead of its own; may name fields */ critEffect?: string; critType?: string;
  /** an attack's critical damage, when it has its own (`ownCritical`): "%{Crítico}" in place of the table's rule, "+%{Mortal}" added to it */ critDamage?: string;
  /** an attack's tags (System -> Damage), for the targets' rules ("%{Material}"), and how much of their flat reduction it ignores ("%{Ignora}"; 999: all) */ tags?: string; pierce?: string;
  /** the resource it takes or gives back, when it isn't the table's first ("Ammo") */ resource?: string;
  /** false: the action's save isn't asked against this step */ save?: false };
export const KIND_STEPS = ["atk", "heal", "save", "effect", "say"] as const;
/**
 * `mods`: what may be put on this kind's entries of a sheet (an enchantment on a sword): the library's entries of `kind`, those
 * whose `field` has one of the words of `is` (both lists with commas; "%Type" in `is` is the entry's own field), or all of them.
 * `check`: its entries on a sheet have a box, ticked until someone unticks it (an armor worn or not).
 */
export type ActionKind = { name: string; fields: ActionFieldDef[]; costs: ActionCostRule[]; spends?: SpendRule[]; steps?: KindStep[]; mods?: KindMods[]; check?: true };
export type KindMods = { kind: string; field?: string; is?: string };
/** An action kept in the game's list (its library): its name, its rule text, the action itself (apps/web `cleanAction` reads it). */
export type LibraryAction = { label: string; text?: string; action: Record<string, unknown>;
  /** what having it gives (action.ts `Passive`), kept as plain JSON too */
  passive?: Record<string, unknown>;
  /** the system's own word for what it is ("Race", "Class", "Clã"): what a choice or a creation step lists together */
  sort?: string;
  /** what picking it offers the sheet (a class, a race) */
  grants?: Grants };
/**
 * What a class, a race or a background brings, step by step. `per`: the sheet's entry with the total level, for one that has levels
 * of its own. Only `entries` is offered to any sheet; the rest only to one made in the app, as a finished sheet has it already.
 */
export type Grants = { per?: string; steps: GrantStep[] };
export type GrantStep = {
  /** from this level of its own on */
  level?: number;
  /** true: only for the first of its sort on the sheet (the class a character starts with); false: only for the later ones */
  first?: boolean;
  /** saved actions to add, by section */
  entries?: Record<string, string[]>;
  /** values written where there's nothing yet ("Speed": "25"); "Hit Dice (max)" is its maximum, {level} its own level (in `changes` too) */
  set?: Record<string, string>;
  /** words added to a text's list ("Languages": "Common, Elvish") */
  add?: Record<string, string>;
  /** changes to the sheet's numbers, kept on the entry itself, a line each ("Strength +2") */
  changes?: string;
  /** boxes ticked: "Strength save", or one by its name, "Insight (proficient)" */
  check?: string[];
  /** chosen by the player among some options */
  pick?: GrantPick[];
  /** left for the player to choose: said, never done */
  choose?: string[];
};
/** What a choice does with its options: adds saved actions, changes numbers, ticks boxes, or adds words to a text's list. */
export const PICKS = ["entry", "number", "box", "word"] as const;
/**
 * "Pick `n` of these." The options are `from`: saved actions by name; changes ("Strength +1"); entries whose box is ticked; words
 * (none given: typed). A section's title stands for all its entries ("Skills", "Ability scores +1"). For saved actions, instead,
 * all those of a `sort`, or whose fields have the words of `where` (commas: any of them).
 * `to`: the section they go to ("Level {Level}": by their own field), the box's name ("proficient"), or the text the words are added to. `repeat`: the same may be picked again.
 * `shared`: its number is one with those of its step's other `shared` choices ("two benefits, skills or powers").
 */
export type GrantPick = { title: string; n?: number; does?: (typeof PICKS)[number]; from?: string[]; sort?: string; where?: Record<string, string>; to?: string; repeat?: true; shared?: true };
/**
 * A step of creating a character, in the system's order. `sort`: one of that sort is picked, into the section `to` names; `to` alone:
 * any of what those sections take; `fill`: entries (or whole sections) to be filled in. `count`: of the boxes of that name in them, how
 * many are ticked and how many the character's entries give (Grants), plus `extra`, a formula. It's only said, never enforced.
 * `kit`: what a new character starts with.
 */
export type CreationStep = { title: string; text?: string; sort?: string; to?: string[]; fill?: string[]; count?: { box: string; extra?: string }; kit?: KitPart[] };
/**
 * One of `from` (saved actions, by name), or `all` of them, for the section `to`; or a `roll` of dice added to the number `to` names
 * ("Gold", "T$ (Amount)"). `when`: only with one of these words on the sheet (a class, a proficiency); `unless`: not with any of these.
 */
export type KitPart = { title: string; to: string; from?: string[]; all?: true; roll?: string; when?: string[]; unless?: string[] };
/** `spending`: what the kinds' `spends` do (none: `DEFAULT_SPENDING`); `sizes`: the list the token sizes come from (none: the standard ones); `game`: the lists the game has elsewhere (`gameLists`), at hand at a table; never written to the file. */
export type ActionRules = { lists: ActionList[]; kinds: ActionKind[]; library: LibraryAction[]; spending?: SpendMode; sizes?: string; creation?: CreationStep[]; game?: ActionList[] };
/**
 * Lists a choice field may name that the game keeps elsewhere: its resources (PV, PM…), its damage types and elements, its
 * saves, what attacks roll with and what they're compared to (System -> Targets). Named with "@", they're filled at the table,
 * not written in the block.
 */
export const GAME_LISTS = ["@resources", "@damage", "@saves", "@attacks", "@effects", "@defenses"] as const;
export type GameList = (typeof GAME_LISTS)[number];
/** The game's own lists, from its targets' rules and its resources. */
export function gameLists(targets: { types: string[]; elements: string[]; saveFrom: string[]; attackFrom: string[]; defense?: string[] }, resources: { name: string }[],
  effects: { name: string }[] = []): ActionList[] {
  const of = (name: GameList, names: string[], most = 60): ActionList => ({ name, options: [...new Set(names.filter(Boolean))].slice(0, most).map(n => ({ name: n })) });
  return [of("@resources", resources.map(r => r.name)), of("@damage", [...targets.types, ...targets.elements]), of("@saves", targets.saveFrom),
    of("@attacks", targets.attackFrom), of("@effects", effects.map(e => e.name), 600)   /* all a system may have */, of("@defenses", targets.defense ?? [])];
}
/** Rules with the game's own lists at hand. */
export const withGame = <R extends Pick<ActionRules, "lists">>(rules: R, game: ActionList[]): R & { game: ActionList[] } => ({ ...rules, game });
export const DEFAULT_ACTIONS: ActionRules = { lists: [], kinds: [], library: [] };
export const ACTION_RULES = { lists: 30, options: 60, kinds: 12, fields: 20, mods: 4, costs: 4, word: 30, text: 80, formula: 120, value: 9999, columns: 6,
  library: 5000, label: 80, ruleText: 4000, action: 4000, steps: 6 } as const;

const word = (v: unknown, max: number = ACTION_RULES.word) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");
/** The named things of a list, each once (any case), within a count; `make` leaves one out by giving nothing. */
function named<T extends { name: string }>(raw: unknown, count: number, make: (x: any, name: string) => T | undefined): T[] {
  const out: T[] = [], seen = new Set<string>();
  for (const x of Array.isArray(raw) ? raw : []) {
    const name = word(typeof x === "string" ? x : x?.name);
    if (!name || seen.has(name.toLowerCase()) || out.length >= count) continue;
    const made = make(typeof x === "string" ? {} : x ?? {}, name);
    if (made) { seen.add(name.toLowerCase()); out.push(made); }
  }
  return out;
}
const toNumber = (v: unknown) => { const n = typeof v === "string" ? Number(v.replace(",", ".")) : Number(v); return v !== undefined && v !== null && v !== "" && isFinite(n) ? n : undefined; };
const bounded = (n: number) => Math.max(-ACTION_RULES.value, Math.min(Math.round(n * 10) / 10, ACTION_RULES.value));
/** A cell as its column takes it: a number, one of the outcomes, words; nothing when it doesn't fit. */
function cell(kind: ColumnKind, v: unknown): string | number | undefined {
  if (kind === "number") { const n = toNumber(v); return n === undefined ? undefined : bounded(n); }
  if (kind === "mod") { const n = toNumber(v); return n === undefined ? undefined : Math.round(bounded(n)); }
  const w = word(typeof v === "number" ? String(v) : v, ACTION_RULES.text);
  if (kind === "outcome") return OUTCOMES.find(o => o === w.toLowerCase()) ?? (w || undefined);   // or an outcomes list's option
  if (kind === "effects") return OUTCOME_EFFECTS.find(o => o === w.toLowerCase());
  if (kind === "damage") return word(typeof v === "number" ? String(v) : v, ACTION_RULES.formula) || undefined;
  return w || undefined;
}
const optionOf = (columns: ListColumn[]) => (x: any, name: string): ActionOption => {
  const n = toNumber(x.value), turn = optionTurn(x.turn), cells: Record<string, string | number> = {};
  for (const c of columns) {
    const k = x.cells && typeof x.cells === "object" ? Object.keys(x.cells).find(y => y.toLowerCase() === c.name.toLowerCase()) : undefined;
    const v = k !== undefined ? cell(c.kind, x.cells[k]) : undefined;
    if (v !== undefined) cells[c.name] = v;
  }
  return { name, ...(n !== undefined ? { value: bounded(n) } : {}), ...(turn ? { turn } : {}), ...(Object.keys(cells).length ? { cells } : {}) };
};
function optionTurn(raw: any): OptionTurn | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const out: OptionTurn = {}, or = word(raw.or);
  if (OPTION_ROLES.includes(raw.role)) out.role = raw.role;
  if (or) out.or = or;
  const takes = named(raw.takes, 3, (t, name) => { const n = Math.round(Number(t.n ?? 1)); return { name, n: Number.isFinite(n) ? Math.min(9, Math.max(1, n)) : 1 }; });
  if (Array.isArray(raw.takes)) out.takes = takes;                       // [] is kept: it takes nothing (a free action)
  return Object.keys(out).length ? out : undefined;
}
/** The options of the lists pinned to the roll pop-up: a roll may carry them, as tags the targets' rules may name. */
export const pinnedPicks = (r: Pick<ActionRules, "lists">) => r.lists.filter(l => l.pin).flatMap(l => l.options.map(o => o.name));
const isOldKind = (k: Record<string, any>) => Array.isArray(k.costByCircle) || "limit" in k || "dc" in k || "resource" in k
  || (Array.isArray(k.fields) && typeof k.fields[0] === "string");

/** Within limits, whatever came in: named things each once, fields this version knows. A block written before kinds had
 *  fields of their own (activations, ranges, costByCircle, limit, dc) is read into lists, fields and a cost. */
export function cleanActionRules(raw: unknown): ActionRules {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, any>;
  const old = !Array.isArray(r.lists) && (Array.isArray(r.activations) || Array.isArray(r.ranges)) ? oldLists(r) : null;
  const lists = named<ActionList>(old ?? r.lists, ACTION_RULES.lists, (x, name) => {
    const columns = named<ListColumn>(x.columns, ACTION_RULES.columns, (c, cname) => {
      const kind: ColumnKind = COLUMN_KINDS.includes(c.kind) ? c.kind : "number", list = word(c.list);
      if (kind === "mod") { const to = word(c.to, ACTION_RULES.label), only = word(c.for, ACTION_RULES.label); return { name: cname, kind, ...(to ? { to } : {}), ...(only ? { for: only } : {}) }; }
      return kind === "list" ? { name: cname, kind, ...(list ? { list } : {}) } : { name: cname, kind };
    })
      .filter(c => !c.name.includes(":"));
    const missing = word(x.missing, ACTION_RULES.formula);
    return { name, options: named(x.options, ACTION_RULES.options, optionOf(columns)), ...(x.pin === true ? { pin: true } : {}), ...(columns.length ? { columns } : {}),
      ...(missing ? { missing } : {}) };
  });
  const kinds = named<ActionKind>(r.kinds, ACTION_RULES.kinds, (k, name) => {
    const roles = new Set<FieldRole>(), was = isOldKind(k);
    const fields = named<ActionFieldDef>(was ? oldFields(k, lists) : k.fields, ACTION_RULES.fields, (f, fname) => {
      const type: FieldType = FIELD_TYPES.includes(f.type) ? f.type : "text";
      const def: ActionFieldDef = { name: fname, type };
      if (type === "choice") {
        const game = GAME_LISTS.find(g => g === word(f.list).toLowerCase());
        const list = game ?? actionList({ lists }, word(f.list))?.name;
        if (!list) return undefined;
        def.list = list;
      } else if (type === "formula" && f.list) {
        const list = actionList({ lists }, word(f.list))?.name;
        if (list) def.list = list;
      } else if (type === "row") {
        const of = cleanMods(f.of);
        if (of) def.of = of;
      }
      const d = word(typeof f.default === "number" ? String(f.default) : f.default, type === "formula" ? ACTION_RULES.formula : ACTION_RULES.text);
      if (d) def.default = d;
      const role = f.role as FieldRole;
      if (roleFits(role, type) && !roles.has(role)) { roles.add(role); def.role = role; }
      return def;
    });
    const costs: ActionCostRule[] = [];
    for (const c of was ? oldCost(k) : Array.isArray(k.costs) ? k.costs : []) {
      const resource = word(c?.resource), formula = word(typeof c?.formula === "number" ? String(c.formula) : c?.formula, ACTION_RULES.formula);
      if (!resource || !formula || costs.length >= ACTION_RULES.costs) continue;
      const most = word(c.most, ACTION_RULES.formula);
      costs.push({ resource, formula, ...(most ? { most } : {}) });
    }
    const spends: SpendRule[] = [];
    for (const c of Array.isArray(k.spends) ? k.spends : []) {
      const column = word(c?.column, ACTION_RULES.text), formula = word(typeof c?.formula === "number" ? String(c.formula) : c?.formula, ACTION_RULES.formula);
      if (!column || !formula || spends.length >= ACTION_RULES.costs) continue;
      const row = word(c.row), leaves = word(c.leaves, ACTION_RULES.label);
      spends.push({ column, formula, ...(row ? { row } : {}), ...(leaves ? { leaves } : {}) });
    }
    const steps: KindStep[] = [];
    for (const x of Array.isArray(k.steps) ? k.steps : []) {
      if (!x || !KIND_STEPS.includes(x.do) || steps.length >= ACTION_RULES.steps) continue;
      const step: KindStep = { do: x.do };
      for (const f of ["dice", "hit", "extra", "extraType", "vs", "effect", "critEffect", "critType", "critDamage", "tags", "pierce", "resource", "remove", "label"] as const) { const v = word(typeof x[f] === "number" ? String(x[f]) : x[f], ACTION_RULES.formula); if (v) step[f] = v; }
      if (x.save === false && x.do !== "say" && x.do !== "save") step.save = false;
      if (step.do !== "say" || step.label) steps.push(step);
    }
    const mods: KindMods[] = [];
    for (const m of Array.isArray(k.mods) ? k.mods : []) {
      const of = cleanMods(m);
      if (of && mods.length < ACTION_RULES.mods) mods.push(of);
    }
    return { name, fields, costs, ...(spends.length ? { spends } : {}), ...(steps.length ? { steps } : {}), ...(mods.length ? { mods } : {}), ...(k.check === true ? { check: true as const } : {}) };
  });
  const sizes = actionList({ lists }, word(r.sizes))?.name;
  const creation = cleanCreation(r.creation);
  const spending = SPEND_MODES.find(m => m === r.spending);
  return { lists, kinds, library: cleanLibrary(r.library), ...(spending ? { spending } : {}), ...(sizes ? { sizes } : {}), ...(creation.length ? { creation } : {}) };
}

function cleanMods(m: any): KindMods | undefined {
  const kind = word(m?.kind), field = word(m?.field), is = word(m?.is, ACTION_RULES.formula);
  return kind ? { kind, ...(field ? { field, ...(is ? { is } : {}) } : {}) } : undefined;
}
const wordList = (v: unknown, most: number, count: number) => (Array.isArray(v) ? v : typeof v === "string" ? [v] : []).map(x => word(x, most)).filter(Boolean).slice(0, count);
/** The steps of creating a character; one that asks for nothing is left out. */
export function cleanCreation(raw: unknown): CreationStep[] {
  return (Array.isArray(raw) ? raw : []).slice(0, 20).flatMap((s): CreationStep[] => {
    const title = word(s?.title, ACTION_RULES.label), sort = word(s?.sort, ACTION_RULES.label), to = wordList(s?.to, ACTION_RULES.label, 20), fill = wordList(s?.fill, ACTION_RULES.label, 60);
    const text = typeof s?.text === "string" ? s.text.trim().slice(0, 1000) : "";
    const box = word(s?.count?.box, ACTION_RULES.label), extra = word(s?.count?.extra, ACTION_RULES.formula), kit = cleanKit(s?.kit);
    if (!title || (!sort && !to.length && !fill.length && !text && !kit.length)) return [];
    return [{ title, ...(text ? { text } : {}), ...(sort ? { sort } : {}), ...(to.length ? { to } : {}), ...(fill.length ? { fill } : {}),
      ...(box ? { count: { box, ...(extra ? { extra } : {}) } } : {}), ...(kit.length ? { kit } : {}) }];
  });
}
/** What a character starts with; a part with neither things nor dice, or nowhere to go, is left out. */
function cleanKit(raw: unknown): KitPart[] {
  return (Array.isArray(raw) ? raw : []).slice(0, 20).flatMap((p): KitPart[] => {
    const title = word(p?.title, ACTION_RULES.label), to = word(p?.to, ACTION_RULES.label), from = wordList(p?.from, ACTION_RULES.label, 200);
    const roll = /^\d{1,2}d\d{1,3}([+-]\d{1,4})?$/i.test(word(p?.roll)) ? word(p.roll) : "";
    const when = wordList(p?.when, ACTION_RULES.label, 20), unless = wordList(p?.unless, ACTION_RULES.label, 20);
    if (!title || !to || (!from.length && !roll)) return [];
    return [{ title, to, ...(roll ? { roll } : { from, ...(p.all === true ? { all: true as const } : {}) }), ...(when.length ? { when } : {}), ...(unless.length ? { unless } : {}) }];
  });
}
/** A choice as written; one with nothing to choose from is left out (words may be typed). */
function cleanPick(p: any): GrantPick[] {
  const title = word(p?.title, ACTION_RULES.label), does = PICKS.find(x => x === p?.does) ?? "entry", from = wordList(p?.from, ACTION_RULES.label, 200);
  const sort = does === "entry" ? word(p?.sort, ACTION_RULES.label) : "", to = word(p?.to, ACTION_RULES.label);
  const where = does === "entry" && p?.where && typeof p.where === "object" && !Array.isArray(p.where)
    ? Object.entries(p.where).slice(0, 4).flatMap(([k, v]) => { const f = word(k), x = word(typeof v === "number" ? String(v) : v, 300); return f && x ? [[f, x] as const] : []; }) : [];
  if (!title || (!from.length && !sort && !where.length && does !== "word") || (does === "word" && !to)) return [];
  const n = Number.isInteger(p.n) && p.n > 1 ? Math.min(p.n, 20) as number : undefined;
  return [{ title, ...(n ? { n } : {}), ...(does !== "entry" ? { does } : {}), ...(from.length ? { from } : {}), ...(sort ? { sort } : {}), ...(where.length ? { where: Object.fromEntries(where) } : {}),
    ...(to ? { to } : {}), ...(p.repeat === true && does === "number" ? { repeat: true as const } : {}), ...(p.shared === true ? { shared: true as const } : {}) }];
}

/** Grants as written, within limits; one that brings nothing is nothing. */
export function cleanGrants(raw: unknown): Grants | undefined {
  const r = raw as { per?: unknown; steps?: unknown } | null | undefined;
  if (!r || typeof r !== "object" || !Array.isArray(r.steps)) return undefined;
  const list = (v: unknown, most: number) => (Array.isArray(v) ? v : []).map(x => word(x, most)).filter(Boolean).slice(0, 60);
  const named = <T>(v: unknown, read: (x: unknown) => T | undefined) => {
    const all = v && typeof v === "object" && !Array.isArray(v) ? Object.entries(v).slice(0, 40) : [];
    const kept = all.flatMap(([k, x]) => { const name = word(k, ACTION_RULES.label), y = read(x); return name && y !== undefined ? [[name, y] as const] : []; });
    return kept.length ? Object.fromEntries(kept) as Record<string, T> : undefined;
  };
  const words = (x: unknown) => word(typeof x === "number" ? String(x) : x, 300) || undefined;
  const steps = r.steps.slice(0, 60).flatMap((s): GrantStep[] => {
    if (!s || typeof s !== "object") return [];
    const entries = named(s.entries, x => { const l = list(x, ACTION_RULES.label); return l.length ? l : undefined; });
    const set = named(s.set, words), add = named(s.add, words), check = list(s.check, ACTION_RULES.label), choose = list(s.choose, 300);
    const changes = typeof s.changes === "string" ? s.changes.trim().slice(0, 2000) : "";
    const pick = (Array.isArray(s.pick) ? s.pick : []).slice(0, 12).flatMap(cleanPick);
    if (!entries && !set && !add && !changes && !check.length && !pick.length && !choose.length) return [];
    const level = Number.isInteger(s.level) && s.level > 1 && s.level <= 100 ? s.level as number : undefined;
    return [{ ...(level ? { level } : {}), ...(typeof s.first === "boolean" ? { first: s.first } : {}), ...(entries ? { entries } : {}), ...(set ? { set } : {}), ...(add ? { add } : {}),
      ...(changes ? { changes } : {}), ...(check.length ? { check } : {}), ...(pick.length ? { pick } : {}), ...(choose.length ? { choose } : {}) }];
  });
  const per = word(r.per, ACTION_RULES.label);
  return steps.length ? { ...(per ? { per } : {}), steps } : undefined;
}

/** The kept actions, each name once (any case), within limits; an action is kept as plain JSON of a bounded size (its own
 *  cleaning is the web's `cleanAction`, when it's read). */
function cleanLibrary(raw: unknown): LibraryAction[] {
  const out: LibraryAction[] = [], seen = new Set<string>();
  for (const x of Array.isArray(raw) ? raw : []) {
    if (out.length >= ACTION_RULES.library) break;
    const label = word(x?.label, ACTION_RULES.label);
    // one that only gives a passive (a feat, a worn item) needs no action
    const body = x?.action ?? (x?.passive ? {} : undefined);
    if (!label || seen.has(label.toLowerCase()) || !body || typeof body !== "object" || Array.isArray(body)) continue;
    let json: string;
    try { json = JSON.stringify(body); } catch { continue; }
    if (json.length > ACTION_RULES.action) continue;
    const text = typeof x.text === "string" ? x.text.trim().slice(0, ACTION_RULES.ruleText) : "";
    seen.add(label.toLowerCase());
    let passive: Record<string, unknown> | undefined;
    if (x.passive && typeof x.passive === "object" && !Array.isArray(x.passive)) {
      try { const p = JSON.stringify(x.passive); if (p.length > 2 && p.length <= ACTION_RULES.action) passive = JSON.parse(p); } catch { /* left out */ }
    }
    const grants = cleanGrants(x.grants), sort = word(x.sort, ACTION_RULES.label);
    out.push({ label, ...(text ? { text } : {}), ...(sort ? { sort } : {}), action: JSON.parse(json), ...(passive ? { passive } : {}), ...(grants ? { grants } : {}) });
  }
  return out;
}

// The first form of the block (2026-12-15): fixed fields a kind turned on, a table of costs by circle.
const OLD_NAMES: Record<string, string> = { circle: "Circle", tags: "Tags", activation: "Activation", range: "Range", target: "Target", area: "Area", duration: "Duration" };
function oldLists(r: Record<string, any>): ActionList[] {
  const out: ActionList[] = [];
  if (Array.isArray(r.activations) && r.activations.length) out.push({ name: "Activation", options: r.activations.filter((x: unknown) => typeof x === "string").map((name: string) => ({ name })) });
  if (Array.isArray(r.ranges) && r.ranges.length) out.push({ name: "Range", options: r.ranges.map((x: any) => (typeof x === "string" ? { name: x } : { name: x?.name, value: x?.distance })) });
  return out;
}
function oldFields(k: Record<string, any>, lists: ActionList[]): ActionFieldDef[] {
  const on: string[] = Array.isArray(k.fields) && k.fields.length ? k.fields : Object.keys(OLD_NAMES);
  const has = (l: string) => lists.some(x => x.name === l);
  const out = on.filter(f => OLD_NAMES[f]).map((f): ActionFieldDef => (
    f === "circle" ? { name: "Circle", type: "number" }
      : f === "activation" && has("Activation") ? { name: "Activation", type: "choice", list: "Activation" }
        : f === "range" && has("Range") ? { name: "Range", type: "choice", list: "Range", role: "range" } : { name: OLD_NAMES[f]!, type: "text" }));
  if (typeof k.dc === "string" && k.dc) out.push({ name: "DC", type: "formula", default: k.dc, role: "dc" });
  return out;
}
function oldCost(k: Record<string, any>): ActionCostRule[] {
  if (typeof k.resource !== "string" || !Array.isArray(k.costByCircle) || !k.costByCircle.length) return [];
  return [{ resource: k.resource, formula: `pick(%Circle, ${k.costByCircle.join(", ")})`, ...(typeof k.limit === "string" && k.limit ? { most: k.limit } : {}) }];
}

/** Whether a game says anything about actions. */
export const hasActionRules = (a: ActionRules) => !!(a.lists.length || a.kinds.length || a.library.length);
/** A kind by name, any case. */
export const actionKind = (rules: Pick<ActionRules, "kinds">, name: string | undefined) => (name ? rules.kinds.find(k => k.name.toLowerCase() === name.toLowerCase()) : undefined);
/** A list's column of a kind (its saves, its outcomes), when it has one. */
export const listColumn = (l: ActionList | undefined, kind: ColumnKind) => l?.columns?.find(c => c.kind === kind);
/** A list by name, any case (one of the game's, "@damage", when the rules have them at hand). */
export const actionList = (rules: Pick<ActionRules, "lists" | "game">, name: string | undefined) => {
  if (!name) return undefined;
  const k = name.toLowerCase();
  return (k.startsWith("@") ? rules.game ?? [] : rules.lists).find(l => l.name.toLowerCase() === k);
};
