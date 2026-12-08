// effectLook.ts — how an effect looks: its picture, if there's one with its name in assets/effects ("blind.png",
// "mage-armor.png"), and a color of its own that's always the same.
const PICTURES = import.meta.glob<string>("../../assets/effects/*.png", { eager: true, query: "?url", import: "default" });

const keyOf = (name: string) => name.trim().toLowerCase().replace(/[\s_]+/g, "-");
const icons = new Map(Object.entries(PICTURES).map(([path, url]) => [keyOf(path.slice(path.lastIndexOf("/") + 1, -".png".length)), url]));

const COLORS = ["#e57373", "#64b5f6", "#81c784", "#ffd54f", "#ba68c8", "#ffb74d", "#4dd0e1", "#f06292", "#aed581", "#90a4ae"];

export type EffectLook = { icon?: string; color: string; letter: string };

export function effectLook(name: string): EffectLook {
  const key = keyOf(name);
  let n = 0;
  for (const c of key) n = (n * 31 + c.codePointAt(0)!) >>> 0;
  return { icon: icons.get(key), color: COLORS[n % COLORS.length]!, letter: [...name.trim()][0]?.toUpperCase() ?? "?" };
}

/** The names that have a picture. */
export const picturedEffects = () => [...icons.keys()].map(k => k.replace(/-/g, " "));
