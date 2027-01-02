// sheetValues.ts — a token's resources, from its character's sheet. Read once: from then on the token's own numbers count, until
// someone asks for the sheet's again.
import { mainDice, sizeLent, type CharacterFile, type SheetChange, type TokenKind, type Resource, type ResourceValue, type SheetCharacter, type SheetValues, type Token } from "@criticaltable/shared";
import { api } from "../../../shared/api";
import { libFile, libText, ownSheetUrl } from "../../../shared/libCache";
import { openPdf } from "../../../shared/pdf";
import { withTyped } from "../../../shared/sheet/form";
import { readSheet } from "../../../shared/sheet/read";
import { fieldOf, valuesOf } from "../../../shared/sheet/values";
import { detect } from "../../../shared/sheet/detect";
import { detectPrinted } from "../../../shared/sheet/printed";
import { jsonRollables, jsonValues, liveSheet, numberOnSheet, plainNumber, resourceEntry, resourceGiven, resourceOnSheet, type JsonSheet } from "../../../shared/sheet/json";
import { convertWith, numbersOfSheet, type Converted } from "../../../shared/sheet/convert";
import { cellSpends } from "../../../shared/sheet/spends";
import { turnChange, withEdits, type EditedSheet } from "../../../shared/sheet/jsonEdits";
import { t as tr } from "../../../i18n/i18n";
import { TORMENTA20 } from "../../../shared/sheet/tormenta20";
import type { Rollable, SheetField, SheetWord } from "../../../shared/sheet/types";
import { changeToken, liveOf, sheetDice } from "../../store/actions";
import { inUseFirst } from "./currentSheet";
import { actionOf, attacksWith, costResource, timesOf, type HitReaction } from "../../../shared/sheet/action";
import { attackEntry, attackFound, pickEntry, rollsOf, takeAction } from "./entryAction";
import { mayEdit, noteSheetInit, ownResources, spendingMode, table, tableRules } from "../../store/tableStore";

/** A PDF's fields and words; a JSON sheet has none, only `json`. `file`: of a character's, the sheet's id in the library. */
export type Pages = { fields: SheetField[]; words: SheetWord[]; json?: JsonSheet; file?: number };
type Values = Record<string, ResourceValue>;

// ------------------------------------------------------------------ a JSON sheet, ours or through the table's converters
/**
 * A JSON character file as a sheet: one already written as a "criticaltable-sheet" as it is; any other (a Roll20 export…) through
 * the converter scripts the master set (System → Sheets), run sealed off (shared/sheet/converter.ts). They're tried in order: one
 * whose `accepts(data)` says no is passed over, one that fails lets the next try; the first that gives a sheet reads it (`by`).
 */
export const convertJsonSheet = (text: string, kind?: TokenKind): Promise<Converted> =>
  convertWith(table.getState().system.converters, text, kind);
export const readJsonSheet = async (text: string, kind?: TokenKind): Promise<JsonSheet> => (await convertJsonSheet(text, kind)).sheet;
/** What a character's token on this table is (its sheet is read with the converters for it). */
export const kindOfCharacter = (character: number): TokenKind =>
  (Object.values(table.getState().tokens) as Token[]).find(t => t.character === character)?.kind ?? "pc";

/** Which converters (and in which order) read JSON files: a sheet read with others (or none) is read again. */
export function convertersMark(converters: { name: string; code: string; for?: TokenKind[] }[]): string {
  let h = 0, n = 0;
  for (const c of converters) {
    const s = `${c.name}|${c.code}|${c.for?.join() ?? ""}|`;
    n += s.length;
    for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  }
  return `${n}.${h}`;
}

// ------------------------------------------------------------------ reading, once for each file
const read = new Map<string, Promise<Pages>>();
const converterMark = () => convertersMark(table.getState().system.converters);
function pagesOf(id: number, open: () => Promise<string>, json = false, kind?: TokenKind, { part, partId }: { part?: string | null; partId?: string | null } = {}): Promise<Pages> {
  let key = `lib:${id}${part ? `#${partId ?? part}` : ""}`;               // of a bestiary, each monster is a sheet of its own
  if (json) key += `@${converterMark()}:${kind ?? ""}`;
  let p = read.get(key);
  if (!p) {
    p = (async () => {
      if (json) return { fields: [], words: [], json: await readJsonSheet(await libText(id, await open(), part, partId), kind) };
      const doc = await openPdf(await open());
      try { return await readSheet(doc); } finally { void doc.loadingTask.destroy(); }
    })();
    p.catch(() => read.delete(key));
    read.set(key, p);
  }
  return p;
}
/** A PDF (or JSON sheet) of one's own library. */
export const pagesInLibrary = (id: number, title: string, type = "pdf") =>
  pagesOf(id, async () => URL.createObjectURL(await libFile(id, title)), type === "json");
/** A file of your own character's; of a bestiary, its monster. */
export const pagesOfMine = (character: number, f: CharacterFile) =>
  (f.part ? pagesOf(f.id, async () => ownSheetUrl(character, f), true, undefined, f) : pagesInLibrary(f.id, f.title, f.type));
/** A sheet's rollables: a PDF's are found on it, a JSON sheet says them. */
/** `token`: as its effects leave a JSON sheet's formulas. */
export const rollablesOf = (p: Pages, token?: string) => (p.json ? jsonRollables(liveOf(p.json, token).sheet, mainDice(table.getState().system.rolls)) : detect(p.fields, p.words, TORMENTA20, {}, detectPrinted(p.words)));

/**
 * The PDFs of the character behind a token on this table, with what's typed in them; the one in use first (currentSheet.ts).
 * One that can't be read (a JSON no converter of the table takes) is left out, not the others with it.
 */
const pagesOfCharacter = async (character: number): Promise<Pages[]> => (await sheetsOfCharacter(character)).pages;
async function sheetsOfCharacter(character: number): Promise<{ name: string; pages: Pages[] }> {
  const base = `/api/session-character/${encodeURIComponent(table.getState().sessionId)}/${character}`;
  const { files, name } = (await api.get<{ character: SheetCharacter }>(base)).character;
  const all = await Promise.all(inUseFirst(character, files).filter(f => f.type === "pdf" || f.type === "json").map(f => pagesOfFile(base, f, kindOfCharacter(character)).catch(err => {
    console.warn(`Sheet ${f.title || f.id}:`, err);
    return null;
  })));
  return { name, pages: all.filter((p): p is Pages => !!p) };
}
async function pagesOfFile(base: string, f: SheetCharacter["files"][number], kind?: TokenKind): Promise<Pages> {
  if (f.type === "json") {                                   // with the changes made to it (shared/sheet/jsonEdits.ts)
    const [pages, { values }] = await Promise.all([pagesOf(f.id, async () => `${base}/file/${f.id}`, true, kind, f), api.get<{ values: SheetValues }>(`${base}/values/${f.id}`)]);
    return { ...pages, file: f.id, json: withEdits(pages.json!, values, tableRules()) };
  }
  const [pages, { values }] = await Promise.all([pagesOf(f.id, async () => `${base}/file/${f.id}`), api.get<{ values: SheetValues }>(`${base}/values/${f.id}`)]);
  return { ...pages, fields: withTyped(pages.fields, values) };
}

// ------------------------------------------------------------------ filling in
const empty = (v: ResourceValue | undefined) => !v || (v.v === null && v.m === null);

/** A sheet as its own powers leave it, without its token's effects (those reach the token's resources by themselves). */
const ownPowers = <S extends JsonSheet>(sheet: S): S => liveSheet(sheet, []).sheet;

/** A file nobody's character has yet: one that's `made` as here gets what the system gives it (shared/sheet/grown.ts). */
export const grownPages = (p: Pages): Pages => (p.json?.made ? { ...p, json: withEdits(p.json, {}, tableRules()) } : p);

/** What the sheets say about these resources; the first sheet that does counts. */
export function valuesOn(pages: Pages[], resources: Resource[]): Values {
  const out: Values = {};
  for (const p of pages) {
    if (p.json) { for (const [id, v] of Object.entries(jsonValues(ownPowers(p.json), resources))) out[id] ??= v; continue; }
    for (const [r, v] of valuesOf(resources.filter(r => !out[r.id]), p.fields, p.words)) out[r.id] = v;
  }
  return out;
}

/** A sheet's value as the token has it: with what its size lent it. */
function withSize(x: ResourceValue, t: Token, r: Resource): ResourceValue {
  const { v, m } = sizeLent(t, r);
  return { v: x.v === null || !v ? x.v : r.kind === "bar" ? Math.max(0, x.v + v) : x.v + v, m: x.m === null || !m ? x.m : Math.max(0, x.m + m) };
}
/** Those that have no value yet; with `all`, every one the sheet knows. Returns what was filled in. */
async function fill(id: string, pages: Pages[], all: boolean): Promise<Resource[]> {
  const t = table.getState().tokens[id];
  if (!t || t.blur || !mayEdit(t)) return [];
  const wanted = ownResources(t).filter(r => all || empty(t.res?.[r.id])), found = valuesOn(pages, wanted);
  for (const r of wanted) if (found[r.id]) found[r.id] = withSize(found[r.id]!, t, r);
  if (Object.keys(found).length) await changeToken(id, { res: { ...table.getState().tokens[id]?.res, ...found } }, "auto");
  return wanted.filter(r => found[r.id]);
}

/** What each open sheet said last about its token's resources, by "<token>|<file>". */
const said = new Map<string, Values>();
/** A resource as the sheet has it; a JSON sheet's bar without a maximum has none (not its number again). */
function saysNow(pages: Pages, resources: Resource[]): Values {
  if (!pages.json) return valuesOn([pages], resources);
  const out: Values = {}, sheet = ownPowers(pages.json);
  for (const r of resources) { const v = resourceOnSheet(sheet, r); if (v) out[r.id] = v; }
  return out;
}

/**
 * Its sheet is open here (`file`: which). Opened, it fills what the token has nothing in. Then, when someone here changes the
 * sheet (`mine`), what changed on it goes to the token too: HP 30 → 25 on the sheet is 25 on the token. A change made
 * elsewhere reaches the token from there.
 */
export async function fillFrom(id: string, pages: Pages, file: number, mine = false): Promise<Resource[]> {
  const key = `${id}|${file}`, { resources } = table.getState(), now = saysNow(pages, resources), was = said.get(key);
  said.set(key, now);
  if (!was) return fill(id, [pages], false);
  const t = table.getState().tokens[id];
  if (!mine || !t || t.blur || !mayEdit(t)) return [];
  const res = { ...t.res }, moved: Resource[] = [];
  for (const r of ownResources(t)) {
    const a = now[r.id] && withSize(now[r.id]!, t, r), b = was[r.id] && withSize(was[r.id]!, t, r), cur = res[r.id] ?? { v: null, m: null };
    if (!a) continue;
    const next = { ...cur };
    if (a.v !== null && a.v !== b?.v) next.v = a.v;
    if (r.kind === "bar" && a.m !== null && a.m !== b?.m) next.m = a.m;
    if (next.v !== cur.v || next.m !== cur.m) { res[r.id] = next; moved.push(r); }
  }
  if (moved.length) await changeToken(id, { res }, true);
  return moved;
}

export async function fillToken(id: string, all = false): Promise<Resource[]> {
  const t = table.getState().tokens[id];
  if (!t?.character || !mayEdit(t) || (!all && !ownResources(t).some(r => empty(t.res?.[r.id])))) return [];
  return fill(id, await pagesOfCharacter(t.character), all);
}

/** Every token here that has a sheet: how many got something. */
export async function fillTokens(): Promise<number> {
  let n = 0;
  for (const t of Object.values(table.getState().tokens) as Token[])
    if (t.character && (await fillToken(t.id).catch(() => [])).length) n++;
  return n;
}

/** The sheets of the characters behind this table's tokens. */
async function pagesOnTable(): Promise<Pages[]> {
  const characters = new Set((Object.values(table.getState().tokens) as Token[]).map(t => t.character).filter((c): c is number => !!c));
  // all at once, and a character whose sheets take too long (or never come) is left out rather than holding the rest
  const late = () => new Promise<Pages[]>(ok => setTimeout(() => ok([]), 20_000));
  return (await Promise.all([...characters].map(c => Promise.race([pagesOfCharacter(c).catch(() => []), late()])))).flat();
}

/** The rollable names on the sheets of the characters behind this table's tokens (for the master's effects). */
export const rollablesOnTable = async (name: (r: Rollable[]) => string[]): Promise<string[]> =>
  (await pagesOnTable()).flatMap(p => name(rollablesOf(p)));

/** The names of the numbers on the JSON sheets here that aren't rolls (attributes, defenses): the System may add them to a roll. */
export const numbersOnTable = async (): Promise<string[]> =>
  (await pagesOnTable()).flatMap(p => (p.json ? numbersOfSheet(liveOf(p.json, undefined).sheet) : []));

/** The rolls on the sheets of the character behind a token: the sheet in use's, then the others' it hasn't. */
export const rollablesOfToken = async (id: string): Promise<Rollable[]> => (await sheetOfToken(id)).rollables;

/**
 * What the sheets of the character behind a token offer the chat's roll pop-up: their rolls (as rollablesOfToken), and a name's
 * number for formulas ("1d20+%Luta"): an entry of a JSON sheet by its label or short name, the sheet in use's first.
 */
export async function sheetOfToken(id: string): Promise<{ rollables: Rollable[]; numberOf: (name: string) => number | undefined }> {
  const c = table.getState().tokens[id]?.character;
  if (!c) return { rollables: [], numberOf: () => undefined };
  const pages = await pagesOfCharacter(c), seen = new Set<string>(), rollables: Rollable[] = [];
  const counts = spendingMode() !== "off", all = pages.flatMap(p => {
    const rolls = rollablesOf(p, id), live = counts && p.json && p.file ? liveOf(p.json as EditedSheet, id).sheet : undefined;
    if (!live) return rolls;
    return rolls.map(r => {                                                                // what an attack takes from the sheet
      const e = r.kind === "attack" ? live.sections.flatMap(s => s.entries).find(x => x.label === r.label && x.action?.spend) : undefined;
      const spend = e ? cellSpends(live, e, actionOf(e), p.file!, table.getState().system.actions.library) : [];
      return spend.length ? { ...r, spend } : r;
    });
  });
  for (const r of [...all.filter(r => !r.missing), ...all.filter(r => r.missing)]) {      // what one of the sheets lists wins
    const k = `${r.kind}:${r.label.trim().toLowerCase()}`;
    if (!seen.has(k)) { seen.add(k); rollables.push(r); }
  }
  const sheets = pages.flatMap(p => (p.json ? [liveOf(p.json, id).sheet] : []));
  return { rollables, numberOf: name => { for (const listed of [true, false]) for (const s of sheets) { const n = numberOnSheet(s, name, listed); if (n !== undefined) return n; } return undefined; } };
}

/** A sheet entry its bearer may use when hit (Durão): what it does, how much, and its cost in the table's resources. */
export type Reaction = { name: string; does: HitReaction; n?: number; costs: { res: number; n: number }[]; options?: ReactionOption[] };
/** An option the bearer may take with it, up to `times`: each time adds `cost` to every cost and `adds` to the amount. */
export type ReactionOption = { name: string; times: number; cost: number; adds: number };
/** The "when hit" entries on the sheets of the character behind a token (one whose amount can't be worked out is left out). */
export async function reactionsOfToken(id: string): Promise<Reaction[]> {
  const t = table.getState().tokens[id], c = t?.character;
  if (!c) return [];
  const resources = ownResources(t!), out: Reaction[] = [];
  for (const p of await pagesOfCharacter(c)) {
    if (!p.json) continue;
    for (const e of liveOf(p.json, id).sheet.sections.flatMap(x => x.entries)) {
      const a = e.wrong ? undefined : actionOf(e), w = a?.whenHit;
      if (!w || (w.does !== "half" && w.n === undefined) || out.some(x => x.name.toLowerCase() === e.label.toLowerCase())) continue;
      const costs = (a!.cost ?? []).flatMap(k => {
        const r = resources.find(x => x.name.toLowerCase() === costResource(k).toLowerCase());
        return r && k.value ? [{ res: r.id, n: k.value }] : [];
      });
      const options = (a!.options ?? []).flatMap(o => {
        const times = timesOf(o), adds = w.does === "half" ? 0 : o.n?.hit ?? 0;
        return o.n && times > 0 && adds ? [{ name: o.name, times, cost: costs.length ? o.n.cost : 0, adds }] : [];
      });
      out.push({ name: e.label, does: w.does, ...(w.n !== undefined ? { n: w.n } : {}), costs, ...(options.length ? { options } : {}) });
    }
  }
  return out;
}

/** The turn order offers the initiative on the token's character sheet, without opening it (read once per file). */
const initAsked = new Set<string>();
export async function sheetInitiative(id: string): Promise<void> {
  const t = table.getState().tokens[id];
  if (!t?.character || !mayEdit(t) || initAsked.has(id)) return;
  initAsked.add(id);
  try {
    const inits = (await pagesOfCharacter(t.character)).flatMap(p => rollablesOf(p, id)).filter(r => r.kind === "initiative" && r.roll);
    const init = inits.find(r => !r.missing) ?? inits[0];
    if (init) noteSheetInit(id, sheetDice(init, id).dice);
  } catch (err) { initAsked.delete(id); throw err; }
}

// ------------------------------------------------------------------ back into the sheet
/**
 * A bar changed on the token (damage, healing, a spent point): what it's at now goes into the field its sheet keeps it in, when
 * one says so plainly. On a JSON sheet, the entry named as the resource takes any of its numbers (a bar's maximum too), unless
 * that number is a formula's; what its powers add, and what its size lent (`had`: the token before), stay out of what's written. Whoever may not write in that sheet (or a table that controls sheet changes, for players) is
 * refused quietly by the server: the token keeps its number either way.
 */
export async function intoSheet(id: string, before: Token["res"] | undefined, after: Token["res"] | undefined, had?: Token): Promise<void> {
  const { tokens, sessionId } = table.getState(), t = tokens[id];
  if (!t?.character || t.blur) return;
  const moved = ownResources(t).filter(r => { const a = after?.[r.id], b = before?.[r.id]; return !!a && (a.v !== b?.v || (r.kind === "bar" && a.m !== b?.m)); });
  const changed = moved.filter(r => r.kind === "bar" && after![r.id]!.v !== null && after![r.id]!.v !== before?.[r.id]?.v);
  if (!moved.length) return;
  const base = `/api/session-character/${encodeURIComponent(sessionId)}/${t.character}`;
  const { files } = (await api.get<{ character: SheetCharacter }>(base)).character;
  for (const f of files.filter(f => f.type === "json")) {
    const sheet = (await pagesOfFile(base, f, kindOfCharacter(t.character))).json as EditedSheet, live = ownPowers(sheet), write: SheetValues = {};
    for (const r of moved) {
      const e = resourceEntry(sheet, r), a = after![r.id]!;
      if (!e) continue;
      const given = resourceGiven(sheet, live, r), lent = sizeLent(had, r), v = a.v === null ? null : a.v - given.v - lent.v, m = a.m === null ? null : a.m - given.m - lent.m;
      if (v !== null && !e.formulas?.value && plainNumber(e.value) !== v) write[`${e.id}|value`] = String(v);
      if (r.kind === "bar" && m !== null && e.max !== undefined && !e.formulas?.max && e.max !== m) write[`${e.id}|max`] = String(m);
    }
    if (Object.keys(write).length) await api.patch(`${base}/values/${f.id}`, { values: write });
  }
  for (const f of changed.length ? files.filter(f => f.type === "pdf") : []) {     // a PDF takes a bar's number only
    const [pages, { values }] = await Promise.all([pagesOf(f.id, async () => `${base}/file/${f.id}`), api.get<{ values: SheetValues }>(`${base}/values/${f.id}`)]);
    const fields = withTyped(pages.fields, values), write: SheetValues = {};
    for (const r of changed) {
      const field = fieldOf(r, fields, pages.words), v = String(after![r.id]!.v! - sizeLent(had, r).v);
      if (field && field.text.trim() !== v) write[field.name] = v;
    }
    if (Object.keys(write).length) await api.patch(`${base}/values/${f.id}`, { values: write });
  }
}

/**
 * What the table did to a token (damage, heals, costs, each turn's changes), added to its character's sheet: the server sends it to
 * one connection only. A formula is left as it is; a bar stays between 0 and its max.
 */
export async function sheetBy(id: string, change: SheetChange): Promise<void> {
  const { tokens, sessionId } = table.getState(), t = tokens[id];
  if (!t?.character) return;
  const moved = ownResources(t).filter(r => change[r.id]);
  if (!moved.length) return;
  const base = `/api/session-character/${encodeURIComponent(sessionId)}/${t.character}`;
  const { files } = (await api.get<{ character: SheetCharacter }>(base)).character;
  for (const f of files.filter(f => f.type === "json")) {
    const sheet = (await pagesOfFile(base, f, kindOfCharacter(t.character))).json as EditedSheet, live = ownPowers(sheet), write: SheetValues = {};
    for (const r of moved) {
      const e = resourceEntry(sheet, r), c = change[r.id]!;
      if (!e) continue;
      const given = resourceGiven(sheet, live, r);
      const bar = r.kind === "bar", max = bar && e.max !== undefined && !e.formulas?.max ? e.max + (c.m ?? 0) : bar ? e.max : undefined;
      if (bar && c.m && max !== undefined && max !== e.max) write[`${e.id}|max`] = String(max);
      const was = plainNumber(e.value);
      if (!c.v || was == null || e.formulas?.value) continue;
      let v = was + c.v;
      if (bar) v = Math.max(-given.v, max === undefined ? v : Math.min(max + given.m - given.v, v));
      if (v !== was) write[`${e.id}|value`] = String(v);
    }
    if (Object.keys(write).length) await api.patch(`${base}/values/${f.id}`, { values: write });
  }
  const bars = moved.filter(r => r.kind === "bar" && change[r.id]!.v);
  for (const f of bars.length ? files.filter(f => f.type === "pdf") : []) {         // a PDF takes a bar's number only
    const [pages, { values }] = await Promise.all([pagesOf(f.id, async () => `${base}/file/${f.id}`), api.get<{ values: SheetValues }>(`${base}/values/${f.id}`)]);
    const fields = withTyped(pages.fields, values), write: SheetValues = {};
    for (const r of bars) {
      const field = fieldOf(r, fields, pages.words), was = field ? Number(field.text.trim()) : NaN;
      if (field && field.text.trim() && Number.isFinite(was)) write[field.name] = String(Math.max(0, was + change[r.id]!.v!));
    }
    if (Object.keys(write).length) await api.patch(`${base}/values/${f.id}`, { values: write });
  }
}

// ------------------------------------------------------------------ switches (the token card's column)
/** The attacks on a token's sheets, the one in use first: its attack entries, then any whose action has an attack step (a weapon of the
 *  system's kind, a spell, a bomb). `use` opens the chat's roll pop-up or the cast panel with it, as clicking it does. */
export type SheetAttack = { label: string; use: (secret: boolean) => void };
export async function attacksOfToken(id: string): Promise<SheetAttack[]> {
  const t = table.getState().tokens[id];
  if (!t?.character || !mayEdit(t)) return [];
  const { name, pages } = await sheetsOfCharacter(t.character), out = new Map<string, SheetAttack>();
  const put = (label: string, use: SheetAttack["use"]) => { if (!out.has(label.toLowerCase())) out.set(label.toLowerCase(), { label, use }); };
  for (const p of pages) {
    const rollables = rollablesOf(p, id);
    if (p.json) {
      const live = liveOf(p.json as EditedSheet, id), entries = live.sheet.sections.flatMap(s => s.entries), attacks = entries.filter(e => e.kind === "attack");
      for (const e of attacks) if (rollsOf(rollables, e).length) put(e.label, secret => attackEntry(name, id, live, p.file, rollables, e, secret));
      for (const e of entries) if (e.kind !== "attack" && attacksWith(e)) put(e.label, secret => takeAction(name, id, e, live, p.file, secret));
    } else for (const r of rollables) if (r.kind === "attack") put(r.label, secret => attackFound(name, id, rollables, r, secret));
  }
  return [...out.values()];
}

export type Switch = { id: string; label: string; on: boolean };
export type Pinned = { id: string; label: string };
/** The entries that are turned on and off on the token's JSON sheet in use (Mage armor, a shield), and where to save them;
 *  and the entries pinned to the token card (a spell, a power), with what clicking one does. */
export async function switchesOf(id: string): Promise<{ save: (entry: string, on: boolean) => Promise<void>; switches: Switch[]; pins: Pinned[];
  pick: (entry: string) => void } | null> {
  const { tokens, sessionId } = table.getState(), t = tokens[id];
  if (!t?.character) return null;
  const base = `/api/session-character/${encodeURIComponent(sessionId)}/${t.character}`;
  const { files, name } = (await api.get<{ character: SheetCharacter }>(base)).character;
  const f = inUseFirst(t.character, files).find(x => x.type === "json");
  if (!f) return null;
  const sheet = (await pagesOfFile(base, f, kindOfCharacter(t.character))).json as EditedSheet;
  const switches = sheet.sections.flatMap(s => s.entries.filter(e => e.check).map(e => ({ id: e.id, label: e.label, on: !!e.on })));
  const pins = sheet.sections.flatMap(s => s.entries.filter(e => e.pin).map(e => ({ id: e.id, label: e.label })));
  const pick = (entry: string) => {                                       // the sheet as the token's effects leave it now
    const live = liveOf(sheet, id), e = live.sheet.sections.flatMap(s => s.entries).find(x => x.id === entry);
    if (e) pickEntry(name, id, live, f.id, jsonRollables(live.sheet, mainDice(table.getState().system.rolls)), e);
  };
  return { switches, pins, pick, save: async (entry, on) => { await api.patch(`${base}/values/${f.id}`, { values: turnChange(sheet, entry, on) }); } };
}
