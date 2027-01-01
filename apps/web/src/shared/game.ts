// game.ts — what sheets are written with, from a system file of your library: the game's rules, its model sheets and its sizes.
import { gameLists, readSystemFile, tokenSizes, withGame, type ActionRules, type SystemModel, type TableEffect } from "@criticaltable/shared";
import { t } from "../i18n/i18n";
import { libText } from "./libCache";

/** `rules`: with the game's own lists (resources, damage types…), for columns that choose from them; `sizes`: when it names them; `effects`: its own. */
export type Game = { name: string; rules: ActionRules; models: SystemModel[]; sizes: string[] | null; effects: TableEffect[] };

/** Throws what to tell people when the file isn't a system. */
export async function readGame(assetId: number, title = ""): Promise<Game> {
  const file = readSystemFile(await libText(assetId), title);
  if (!file) throw new Error(t("systems.notSystemFile"));
  const rules = file.actions ?? { lists: [], kinds: [], library: [] };
  return {
    name: file.name || title.replace(/\.json$/i, ""),
    rules: withGame(rules, gameLists(file.targets, file.resources, file.effects)),
    models: file.models ?? [],
    sizes: tokenSizes(rules)?.map(s => s.name) ?? null,
    effects: file.effects ?? [],
  };
}
