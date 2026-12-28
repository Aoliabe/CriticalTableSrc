// systemFile.ts — a table's rules as a file of their own (Game master panel -> System -> Saved systems): its dice, criticals,
// measures, resources and effects, under the name its master gave it. Kept in the master's cloud, downloaded, shared, dropped
// on another table. No game is named here: a file's name comes from the file, or from whoever saves it.
import { LIMITS } from "./limits";
import { DEFAULT_SYSTEM, bestOf, cleanConverters, cleanHolds, cleanSystem, cleanTableEffects, holdNamed, type Hold, type SheetConverter, type System, type TableEffect } from "./system";
import { hasActionRules } from "./actionRules";
import { cleanSystemMacros, type SystemMacro } from "./macros";
import { TOKEN_KINDS, someKinds, type Resource, type ResourceDraft, type TokenKind } from "./tokens";

export const SYSTEM_FORMAT = "criticaltable-system";
/** Bigger than any real one, with its converters and model sheets inside: a file this long isn't one. */
export const SYSTEM_FILE_BYTES = 4 * 1024 * 1024;

/**
 * A model sheet carried inside the file, so the file works anywhere: the JSON sheet itself (checked as a sheet where it's used,
 * "criticaltable-sheet") and the kinds of token it's for. A table keeps it in its master's cloud and points to it from there.
 */
export type SystemModel = { title: string; for: TokenKind[]; sheet: Record<string, unknown> };

export type SystemResource = Omit<Resource, "id">;
export type SystemFile = {
  format: typeof SYSTEM_FORMAT; version: 1; name: string;
  rolls: System["rolls"]; criticals: System["criticals"]; measures: System["measures"];
  resources: SystemResource[]; effects: TableEffect[]; targets: System["targets"];
  /** the scripts that read other sheet formats, in the order they're tried, when the table has some (older files: `converter`, one) */
  converters?: System["converters"];
  /** the turn economy (older files have none) */
  turns?: System["turns"];
  /** the model sheets, when it carries some */
  models?: SystemModel[];
  /** what casters keep going (concentration, sustained), when the table has some */
  holds?: System["holds"];
  /** what actions are in this game, when it says (older files: none) */
  actions?: System["actions"];
  /** the macros shared with the table, when it has some */
  macros?: SystemMacro[];
  /** where its bestiaries are, when it has some (bestiary.ts: files of their own); older files have one link, `bestiary` */
  bestiaries?: System["bestiaries"];
};
/**
 * What a file read in actually said, as it said it: only the sections and fields this version knows, and only those the file has.
 * Loading it changes just these on the table (an older file with fewer rules, or a newer one with more, leaves the rest alone).
 */
export type SystemGiven = {
  rolls?: Record<string, unknown>; criticals?: Record<string, unknown>; measures?: Record<string, unknown>; targets?: Record<string, unknown>; turns?: Record<string, unknown>;
  /** the resources as written, to tell which of their fields the file sets */
  resources?: Record<string, unknown>[];
};
export type ReadSystem = SystemFile & { given: SystemGiven };

/** The parts a file may have: a file without `format` is taken when it has one of them. */
const PARTS = ["rolls", "criticals", "measures", "targets", "resources", "effects", "holds", "turns", "converters", "models", "actions", "macros", "bestiary", "bestiaries"] as const;
const SECTIONS = ["rolls", "criticals", "measures", "targets", "turns"] as const;
const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const pick = (from: Record<string, unknown>, known: object) => Object.fromEntries(Object.keys(known).filter(k => k in from).map(k => [k, from[k]]));

/** The fields of the known sections a file has. */
function givenOf(raw: Record<string, unknown>): SystemGiven {
  const out: SystemGiven = {};
  for (const k of SECTIONS) {
    const v = raw[k];
    if (!isObject(v)) continue;
    const picked = pick(v, DEFAULT_SYSTEM[k]);
    if (k === "targets" && "marks" in picked) {
      if (isObject(picked.marks)) picked.marks = pick(picked.marks, DEFAULT_SYSTEM.targets.marks);
      else delete picked.marks;
    }
    out[k] = picked;
  }
  if (Array.isArray(raw.resources)) out.resources = raw.resources.filter(isObject);
  return out;
}

const line = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");
const COLOR = /^#[0-9a-f]{6}$/i;

/** The model sheets a file carries, within limits: JSON sheets, each kind of token taken by the first one for it. */
export function cleanSystemModels(raw: unknown): SystemModel[] {
  const out: SystemModel[] = [], taken = new Set<TokenKind>();
  for (const m of Array.isArray(raw) ? raw : []) {
    const sheet = m?.sheet;
    if (!isObject(sheet) || sheet.format !== "criticaltable-sheet" || !Array.isArray(sheet.sections)) continue;
    const kinds = Array.isArray(m.for) ? TOKEN_KINDS.filter(k => m.for.includes(k) && !taken.has(k)) : [];
    if (!kinds.length) continue;
    kinds.forEach(k => taken.add(k));
    out.push({ title: line(m.title, 200) || line(sheet.name, 200) || "sheet", for: kinds, sheet });
  }
  return out;
}

/** What's kept of a table in its file (`models`: its model sheets, read from where they're kept; `macros`: those shared with it). */
export function systemFile(name: string, system: System, resources: (Resource | ResourceDraft)[], models: SystemModel[] = [], macros: SystemMacro[] = []): SystemFile {
  const sheets = cleanSystemModels(models), shared = cleanSystemMacros(macros);
  return {
    format: SYSTEM_FORMAT, version: 1, name: line(name, LIMITS.systemName),
    rolls: system.rolls, criticals: system.criticals, measures: system.measures,
    resources: cleanResources(resources), effects: system.effects, targets: system.targets, turns: system.turns,
    ...(system.holds.length ? { holds: system.holds } : {}),
    ...(system.converters.length ? { converters: system.converters } : {}),
    ...(sheets.length ? { models: sheets } : {}),
    ...(hasActionRules(system.actions) ? { actions: system.actions } : {}),
    ...(shared.length ? { macros: shared } : {}),
    ...(system.bestiaries?.length ? { bestiaries: system.bestiaries } : {}),
  };
}

/** The resources a file holds, within limits: named, each name once. */
export function cleanResources(raw: unknown): SystemResource[] {
  const out: SystemResource[] = [], seen = new Set<string>();
  for (const r of Array.isArray(raw) ? raw : []) {
    const name = line(r?.name, LIMITS.resourceName);
    if (out.length >= LIMITS.resources || !name || seen.has(name.toLowerCase())) continue;
    seen.add(name.toLowerCase());
    const kind = r?.kind === "value" ? "value" : "bar";
    // `sheet` is written only when it isn't the kind's own (bars go into the sheet, values don't)
    const sheet = typeof r?.sheet === "boolean" && r.sheet !== (kind === "bar") ? { sheet: r.sheet as boolean } : {};
    const kinds = someKinds(r?.for);
    out.push({ name, color: COLOR.test(r?.color) ? r.color : "#e53935", kind, ...(r?.target === true ? { target: true } : {}), ...(r?.pinned === true ? { pinned: true } : {}), ...sheet,
      ...(kinds ? { for: kinds } : {}) });
  }
  return out;
}

/**
 * The file in `text` (JSON, whether the file ends in .json or .txt); null when it isn't one. `fileName` names it when it has no
 * name of its own. A file without `format` is taken when it holds some of the rules, so one written by hand works too.
 */
export function readSystemFile(text: string, fileName = ""): ReadSystem | null {
  if (text.length > SYSTEM_FILE_BYTES) return null;
  let raw: any;
  try { raw = JSON.parse(text.replace(/^﻿/, "")); } catch { return null; }
  if (!isObject(raw)) return null;
  const marked = raw.format === SYSTEM_FORMAT;
  if (!marked && (raw.format !== undefined || !PARTS.some(k => k in raw))) return null;
  const name = line(raw.name, LIMITS.systemName) || line(fileName.replace(/\.(json|txt)$/i, ""), LIMITS.systemName);
  const system = cleanSystem({ ...raw, name });
  return { ...systemFile(name, system, cleanResources(raw.resources), cleanSystemModels(raw.models), cleanSystemMacros(raw.macros)), given: givenOf(raw) };
}

/**
 * What the file is called when its system goes by another name (a copy renamed outside the workshops): people pick it by the
 * file's name and get the one inside. Undefined when they're the same, however they're spaced or cased.
 */
export function otherName(fileName: string, system: { name: string }): string | undefined {
  const file = line(fileName.replace(/\.(json|txt)$/i, ""), LIMITS.systemName);
  const plain = (s: string) => s.normalize("NFC").toLowerCase().replace(/[\s_\\/:*?"<>|]+/g, " ").trim();   // a cloud's file can't have them
  return file && system.name && plain(file) !== plain(system.name) ? file : undefined;
}

/**
 * The table's resources once a file's come in: those of the same name keep their id (and the tokens their values), and what the
 * file doesn't say of them (`written`: the resources as the file wrote them; a color, kind or `target` left out) stays as it was.
 */
export function matchResources(table: Resource[], file: SystemResource[], written?: Record<string, unknown>[]): ResourceDraft[] {
  const ours = new Map(table.map(r => [r.name.toLowerCase(), r]));
  const said = new Map((written ?? []).map(r => [line(r.name, LIMITS.resourceName).toLowerCase(), r]));
  return file.map(r => {
    const was = ours.get(r.name.toLowerCase());
    if (!was) return { ...r };
    const w = said.get(r.name.toLowerCase());
    if (!w) return { ...r, id: was.id };
    const target = typeof w.target === "boolean" ? w.target : was.target === true;
    const pinned = typeof w.pinned === "boolean" ? w.pinned : was.pinned === true;
    const sheet = typeof w.sheet === "boolean" ? w.sheet : was.sheet;
    const kinds = Array.isArray(w.for) ? r.for : was.for;
    return {
      id: was.id, name: r.name, color: COLOR.test(String(w.color)) ? r.color : was.color,
      kind: w.kind === "bar" || w.kind === "value" ? r.kind : was.kind, ...(target ? { target: true } : {}), ...(pinned ? { pinned: true } : {}),
      ...(sheet !== undefined ? { sheet } : {}), ...(kinds ? { for: kinds } : {}),
    };
  });
}

/** The table's converters with a file's: one of the same name takes the file's code (and place), the others are added after. */
export function withConverters(table: SheetConverter[], file: SheetConverter[]): SheetConverter[] {
  const names = new Set(file.map(c => c.name.toLowerCase()));
  return cleanConverters([...file, ...table.filter(c => !names.has(c.name.toLowerCase()))]);
}

/** The table's holds with a file's: one of the same name goes as the file says, the others stay. */
export const withHolds = (table: Hold[], file: Hold[]): Hold[] => cleanHolds([...file, ...table.filter(h => !holdNamed(file, h.name))]);

/** The table's effects with a file's: one of the same name takes the file's mods, the others are added. */
export function withEffects(table: TableEffect[], file: TableEffect[]): TableEffect[] {
  const incoming = new Map(file.map(e => [e.name.toLowerCase(), e]));
  const kept = table.map(e => incoming.get(e.name.toLowerCase()) ?? e);
  const names = new Set(table.map(e => e.name.toLowerCase()));
  return cleanTableEffects([...kept, ...file.filter(e => !names.has(e.name.toLowerCase()))]);
}

/**
 * The rules a file sets on a table that plays by `table`: what the file says replaces the table's, field by field; what it doesn't
 * say stays. A file read in tells what it said (`given`); one made here (no `given`) says everything.
 */
export function systemOf(file: SystemFile & { given?: SystemGiven }, table: System): System {
  const g: SystemGiven = file.given ?? file;
  const rolls = { ...table.rolls, ...g.rolls };
  const criticals: Record<string, unknown> = { ...table.criticals, ...g.criticals };
  // other main dice: their best is the critical, unless the file says otherwise (as the System tab does)
  const dice = cleanSystem({ rolls }).rolls;
  if (!(g.criticals && "threat" in g.criticals) && (dice.die !== table.rolls.die || dice.count !== table.rolls.count || dice.way !== table.rolls.way)) criticals.threat = bestOf(dice);
  const marks = { ...table.targets.marks, ...(g.targets?.marks as object | undefined) };
  return cleanSystem({
    name: file.name || table.name, rolls, criticals, measures: { ...table.measures, ...g.measures },
    targets: { ...table.targets, ...g.targets, marks }, turns: { ...table.turns, ...g.turns }, effects: withEffects(table.effects, file.effects),
    converters: withConverters(table.converters, file.converters ?? []),     // a file without any leaves the table's
    holds: withHolds(table.holds, file.holds ?? []),
    models: table.models,                                                      // a file of the master's library: the table keeps its own
    actions: file.actions && hasActionRules(file.actions) ? file.actions : table.actions,   // a whole block: the file's, when it has one
    bestiaries: file.bestiaries?.length ? file.bestiaries : table.bestiaries, ownBestiaries: table.ownBestiaries,   // what the table added stays
  });
}

/** The sections a system file may bring, in the System tab's order. */
export const SYSTEM_PARTS = ["rolls", "targets", "criticals", "measures", "turns", "resources", "effects", "holds", "converters", "models", "actions", "macros", "bestiaries"] as const;
export type SystemPart = (typeof SYSTEM_PARTS)[number];

/** The sections `file` really has: those it wrote, and the lists that aren't empty. */
export function partsOf(file: ReadSystem): SystemPart[] {
  return SYSTEM_PARTS.filter(p =>
    p === "resources" ? file.resources.length > 0
    : p === "effects" ? file.effects.length > 0
    : p === "holds" ? (file.holds?.length ?? 0) > 0
    : p === "converters" ? (file.converters?.length ?? 0) > 0
    : p === "models" ? (file.models?.length ?? 0) > 0
    : p === "macros" ? (file.macros?.length ?? 0) > 0
    : p === "bestiaries" ? (file.bestiaries?.length ?? 0) > 0
    : p === "actions" ? !!file.actions && hasActionRules(file.actions)
    : !!file.given[p] && Object.keys(file.given[p]!).length > 0);
}

/** `file` with only the sections in `keep`: loading it leaves the others on the table as they are. */
export function onlyParts(file: ReadSystem, keep: Iterable<SystemPart>): ReadSystem {
  const k = new Set(keep), given: SystemGiven = {};
  for (const p of SECTIONS) if (k.has(p) && file.given[p]) given[p] = file.given[p];
  if (k.has("resources") && file.given.resources) given.resources = file.given.resources;
  return {
    ...file, given,
    resources: k.has("resources") ? file.resources : [],
    effects: k.has("effects") ? file.effects : [],
    holds: k.has("holds") ? file.holds : [],
    converters: k.has("converters") ? file.converters : [],
    models: k.has("models") ? file.models : [],
    actions: k.has("actions") ? file.actions : undefined,
    macros: k.has("macros") ? file.macros : [],
    bestiaries: k.has("bestiaries") ? file.bestiaries : [],
  };
}
