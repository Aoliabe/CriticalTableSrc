// The 3D dice choices, kept in this browser (Settings → Dice): whether to see 3D dice at all, and my dice's color or skin.
import { useSyncExternalStore } from "react";

/** see: 3D dice are thrown on my screen (mine, and others' in their own looks). useSkin: mine use the account's dice skin, not plain color. */
export type DicePrefs = { see: boolean; color: string; useSkin: boolean };
const KEY = "ct-dice3d";
const START: DicePrefs = { see: false, color: "#7a1426", useSkin: false };

let now: DicePrefs = read();
const told = new Set<() => void>();

function read(): DicePrefs {
  try { return { ...START, ...JSON.parse(localStorage.getItem(KEY) ?? "{}") }; } catch { return START; }
}
export const dicePrefs = () => now;
export function setDicePrefs(change: Partial<DicePrefs>) {
  now = { ...now, ...change };
  try { localStorage.setItem(KEY, JSON.stringify(now)); } catch { /* private mode */ }
  told.forEach((f) => f());
}
export const useDicePrefs = () => useSyncExternalStore((f) => { told.add(f); return () => told.delete(f); }, dicePrefs);
