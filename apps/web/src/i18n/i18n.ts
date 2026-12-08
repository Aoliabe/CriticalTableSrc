// i18n.ts — the page's words in the chosen language. The words are in wordings.csv; an empty cell shows the English.
//   t("account.save")  t("manage.invited", { name })  tn("characters.files", n)
// Static HTML: <h2 data-t="front.dragIt">Drag it.</h2>, <meta data-t-content="front.about">, filled by translateDom().
// Choosing a language reloads the page, so words kept in constants change too.
import { readTable } from "./table";
import csv from "./wordings.csv?raw";

export const LANGS = { en: "English", pt: "Português" } as const;
export type Lang = keyof typeof LANGS;
const LOCALES: Record<Lang, string> = { en: "en", pt: "pt-BR" };
const KEY = "ct-lang";

const WORDS = readTable(csv);
const isLang = (v: unknown): v is Lang => typeof v === "string" && Object.hasOwn(LANGS, v);

/** The one chosen, or else the browser's own, when it's one of ours. */
function saved(): Lang {
  try { const v = localStorage.getItem(KEY); if (isLang(v)) return v; } catch { /* the browser's, then */ }
  const nav = globalThis.navigator;
  const asked = (nav?.languages ?? [nav?.language ?? ""]).map(l => l.slice(0, 2).toLowerCase()).find(isLang);
  return asked ?? "en";
}

// a page made in one language only says so: <html data-lang="en">. Outside a browser (the tests): English.
const page = typeof document === "undefined" ? null : document.documentElement;
const only = page?.dataset.lang;
const lang = isLang(only) ? only : page ? saved() : "en";
if (page) page.lang = LOCALES[lang];

export const getLang = () => lang;
/** Whether this browser was told a language (not only guessed it from the browser's own). */
export const chosenHere = () => { try { return isLang(localStorage.getItem(KEY)); } catch { return false; } };
export { isLang };
/** For dates and numbers: "pt-BR". */
export const locale = () => LOCALES[lang];

/** Kept for the next visits too, and the page is read again in it. Other open tabs change when they're next opened. */
export function setLang(next: Lang) {
  if (next === lang) return;
  try { localStorage.setItem(KEY, next); } catch { /* it can't be kept: English, then */ }
  location.reload();
}

type Vars = Record<string, string | number>;

/** The wording in the chosen language, its {names} filled in. A key missing from the table shows itself. */
export function t(key: string, vars?: Vars): string {
  const w = WORDS[key];
  let text = w?.[lang] ?? w?.en;
  if (text === undefined) {
    if (import.meta.env.DEV) console.warn(`i18n: "${key}" isn't in wordings.csv`);
    text = key;
  }
  return vars ? text.replace(/\{(\w+)\}/g, (all, name: string) => (name in vars ? String(vars[name]) : all)) : text;
}

/** The wording in every language (for names that were saved in whichever one their maker used). */
export function tEvery(key: string, vars?: Vars): string[] {
  const w = WORDS[key];
  const all = Object.keys(LANGS).map(l => w?.[l as Lang] || w?.en).filter((x): x is string => !!x);
  return [...new Set(all.map(text => (vars ? text.replace(/\{(\w+)\}/g, (whole, name: string) => (name in vars ? String(vars[name]) : whole)) : text)))];
}

/** "key.one" or "key.other", by the language's rules; {n} is the number. */
export function tn(key: string, n: number, vars?: Vars): string {
  const form = new Intl.PluralRules(locale()).select(n) === "one" ? "one" : "other";
  return t(`${key}.${form}`, { n, ...vars });
}

/** t, for components (the language only changes with a reload). */
export const useT = () => t;

/** Fills the static page's words: data-t="key" is the text, data-t-<attribute>="key" that attribute. */
export function translateDom(root: ParentNode = document) {
  for (const el of root.querySelectorAll("*"))
    for (const { name, value } of [...el.attributes]) {
      if (name === "data-t") el.textContent = t(value);
      else if (name.startsWith("data-t-")) el.setAttribute(name.slice(7), t(value));
    }
}

// ------------------------------------------------------------------ the server's words
// The server speaks English; its sentences are the srv.* rows, word for word, with {names} for what changes.
const escape = (s: string) => s.replace(/[.*+?^$()|[\]\\]/g, "\\$&");
const SAID = new Map<string, string>(), SHAPES: { re: RegExp; names: string[]; key: string }[] = [];
for (const [key, w] of Object.entries(WORDS)) {
  if (!key.startsWith("srv.") || !w.en) continue;
  const names = [...w.en.matchAll(/\{(\w+)\}/g)].map(m => m[1]!);
  if (!names.length) SAID.set(w.en, key);
  else SHAPES.push({ key, names, re: new RegExp(`^${escape(w.en).replace(/\{\w+\}/g, "(.+?)")}$`) });
}

/** A message the server wrote, in the page's language when it's one we know. */
export function serverText(said: string): string {
  if (lang === "en" || !said) return said;
  const key = SAID.get(said);
  if (key) return t(key);
  for (const { re, names, key } of SHAPES) {
    const m = re.exec(said);
    if (m) return t(key, Object.fromEntries(names.map((n, i) => [n, m[i + 1]!])));
  }
  return said;
}
