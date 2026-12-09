// Dice skins on the web: the shared catalog (packages/shared/src/diceSkins.ts) with each picture's URL, and the account's skins.
import { useEffect, useSyncExternalStore } from "react";
import { DICE_SKINS, diceSkin, type DiceSkin, type MyDiceSkins } from "@criticaltable/shared";
import { api } from "../../shared/api";

const PICTURES = import.meta.glob<string>("../../../assets/Dice/*.png", { eager: true, import: "default" });
export const skinUrl = (s: DiceSkin) => PICTURES[`../../../assets/Dice/${s.file}`] ?? "";
export { DICE_SKINS };

const loaded = new Map<string, Promise<HTMLImageElement | null>>();
/** The skin's picture, loaded once; null if it fails or is unknown (the dice then roll plain). */
export function skinImage(id: string) {
  const skin = diceSkin(id);
  if (!skin) return Promise.resolve(null);
  let p = loaded.get(id);
  if (!p) {
    p = new Promise((done) => { const i = new Image(); i.onload = () => done(i); i.onerror = () => done(null); i.src = skinUrl(skin); });
    loaded.set(id, p);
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
