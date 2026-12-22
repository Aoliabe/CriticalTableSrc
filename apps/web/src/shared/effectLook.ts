// effectLook.ts — how an effect looks: its picture, if there's one with its name in assets/effects ("blind.png",
// "mage-armor.png"), and a color of its own that's always the same.
const PICTURES = import.meta.glob<string>("../../assets/effects/*.png", { eager: true, query: "?url", import: "default" });

const keyOf = (name: string) => name.trim().toLowerCase().replace(/[\s_]+/g, "-");
const icons = new Map(Object.entries(PICTURES).map(([path, url]) => [keyOf(path.slice(path.lastIndexOf("/") + 1, -".png".length)), url]));

const COLORS = ["#e57373", "#64b5f6", "#81c784", "#ffd54f", "#ba68c8", "#ffb74d", "#4dd0e1", "#f06292", "#aed581", "#90a4ae"];

/** Its picture, or the character that stands for it. */
export type EffectLook = { icon?: string; color: string; letter: string };

type Named = readonly { name: string; symbol?: string }[];
const symbols = new WeakMap<Named, Map<string, string>>();
/** The symbols the table's effects were given, by name in lower case. */
function symbolsOf(book: Named) {
  let map = symbols.get(book);
  if (!map) symbols.set(book, map = new Map(book.flatMap(e => (e.symbol ? [[e.name.toLowerCase(), e.symbol] as const] : []))));
  return map;
}
/** The symbol the table's effect of that name was given (System -> Effects); undefined: none. */
export const effectSymbol = (name: string, book: Named) => symbolsOf(book).get(name.trim().toLowerCase());

/** `book`: the table's effects; a symbol given to the one of that name comes before a picture and its first letter. */
export function effectLook(name: string, book: Named): EffectLook {
  const key = keyOf(name);
  let n = 0;
  for (const c of key) n = (n * 31 + c.codePointAt(0)!) >>> 0;
  const symbol = effectSymbol(name, book), color = COLORS[n % COLORS.length]!;
  return symbol ? { color, letter: symbol } : { icon: icons.get(key), color, letter: [...name.trim()][0]?.toUpperCase() ?? "?" };
}

/** The names that have a picture. */
export const picturedEffects = () => [...icons.keys()].map(k => k.replace(/-/g, " "));
