// The 3D dice choices, kept in this browser: whether to see others' 3D dice, whether my panel rolls throw them, their color and skin.
import { useSyncExternalStore } from "react";

/** useSkin: the panel throws with the account's dice skin (profile -> Account) instead of plain color */
export type DicePrefs = { see: boolean; roll: boolean; color: string; useSkin: boolean };
const KEY = "ct-dice3d";
const START: DicePrefs = { see: false, roll: false, color: "#7a1426", useSkin: false };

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
