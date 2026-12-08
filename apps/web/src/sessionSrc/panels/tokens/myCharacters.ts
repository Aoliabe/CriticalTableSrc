import type { Character } from "@criticaltable/shared";
import { api } from "../../../shared/api";
import { table } from "../../store/tableStore";

let cached: Promise<Character[]> | null = null;

/** Your own characters (logged-in users only; kept until asked to refresh). */
export function myCharacters(refresh = false): Promise<Character[]> {
  if (!table.getState().loggedIn) return Promise.resolve([]);
  if (!cached || refresh)
    cached = api.get<{ characters: Character[] }>("/api/characters").then(d => d.characters, () => { cached = null; return []; });
  return cached;
}
