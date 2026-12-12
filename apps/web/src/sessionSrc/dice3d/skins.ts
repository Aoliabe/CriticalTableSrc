// Dice skins on the web: each picture's URL (apps/web/assets/Dice, bundled at build), and the account's skins.
import { useEffect, useSyncExternalStore } from "react";
import type { MyDiceSkins } from "@criticaltable/shared";
import { api } from "../../shared/api";

const PICTURES = import.meta.glob<string>("../../../assets/Dice/*.png", { eager: true, import: "default" });
export const skinUrl = (file: string) => PICTURES[`../../../assets/Dice/${file}`] ?? "";
const NAMES = import.meta.glob<string>("../../../assets/claimDice/*.png", { eager: true, import: "default" });
/** a picture of a skin's name (apps/web/assets/claimDice) */
export const nameUrl = (file: string) => NAMES[`../../../assets/claimDice/${file}`] ?? "";

const FONTS = import.meta.glob<string>("../../../assets/Dice/fonts/*.{woff2,woff,ttf,otf}", { eager: true, import: "default" });
const fonts = new Map<string, Promise<string | null>>();
/** A numbers' font (apps/web/assets/Dice/fonts), loaded once; its family name, or null (the default font). */
export function skinFont(file: string | null | undefined) {
  const url = file ? FONTS[`../../../assets/Dice/fonts/${file}`] : "";
  if (!file || !url) return Promise.resolve(null);
  let p = fonts.get(file);
  if (!p) {
    const family = `ct-dice-${file.replace(/[^a-z0-9]/gi, "-")}`;
    p = new FontFace(family, `url(${url})`).load().then((f) => { document.fonts.add(f); return family; }, () => null);
    fonts.set(file, p);
  }
  return p;
}

const loaded = new Map<string, Promise<HTMLImageElement | null>>();
/** A skin's picture, loaded once; null if it fails or isn't in the build (the dice then roll plain). */
export function skinImage(file: string) {
  const url = skinUrl(file);
  if (!url) return Promise.resolve(null);
  let p = loaded.get(file);
  if (!p) {
    p = new Promise((done) => { const i = new Image(); i.onload = () => done(i); i.onerror = () => done(null); i.src = url; });
    loaded.set(file, p);
  }
  return p;
}

// ---------------------------------------------------------------- the account's skins (guests: none)
let mine: MyDiceSkins | null = null, asked = false;
const told = new Set<() => void>();
const tell = (m: MyDiceSkins | null) => { mine = m; told.forEach((f) => f()); };
export function loadMySkins() {
  asked = true;
  return api.get<MyDiceSkins>("/api/dice-skins").then(tell, () => tell(null));
}
/** null until loaded, or for a guest */
export function useMySkins() {
  useEffect(() => { if (!asked) void loadMySkins(); }, []);
  return useSyncExternalStore((f) => { told.add(f); return () => told.delete(f); }, () => mine);
}
export const chooseSkin = (id: string | null) => api.post<MyDiceSkins>("/api/dice-skins/choose", { id }).then(tell);
export const claimSkin = (id: string) => api.post<MyDiceSkins>("/api/dice-skins/claim", { id }).then(tell);

/** A skin's name, in its gradient if it has one. */
export const nameStyle = (s: { nameFrom: string | null; nameTo: string | null }) =>
  s.nameFrom && s.nameTo
    ? { backgroundImage: `linear-gradient(90deg, ${s.nameFrom}, ${s.nameTo})`, WebkitBackgroundClip: "text", backgroundClip: "text", color: "transparent" }
    : s.nameFrom ? { color: s.nameFrom } : undefined;
/** The skin this account throws with (the chosen one), loading the list first if nobody asked yet; null: none. */
export async function chosenSkin() {
  if (!asked) await loadMySkins();
  return mine?.owned.find((s) => s.id === mine!.chosen) ?? null;
}
