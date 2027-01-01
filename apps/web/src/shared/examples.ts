// examples.ts — the ready-made files (docs/examples) the workshops' shelves offer: the server gives them from its own copy.
import type { JsonKind } from "./library";
import { t } from "../i18n/i18n";

/** `model`: the model sheet of that title inside the system file, instead of the file itself. */
export type Example = { file: string; name: string; system?: string; model?: string };
const SRD51 = "D&D 5e (SRD 5.1)", SRD52 = "D&D 5e 2024 (SRD 5.2.1)", PF2 = "Pathfinder 2e (Player Core)";
const set = (system: string, at: string, file: string): Example[] => [
  { file: `${file}-system`, name: "Character", system, model: "Character" },
  ...([["fighter", "Bruna Ironhand"], ["wizard", "Ilyra Vance"], ["goblin", "Goblin"], ["adult-red-dragon", "Adult Red Dragon"]] as const)
    .map(([f, name]) => ({ file: `${at}-${f}`, name, system })),
];
export const EXAMPLES: Partial<Record<JsonKind, Example[]>> = {
  system: [{ file: "dnd5e-system", name: SRD51 }, { file: "dnd5e-2024-system", name: SRD52 }, { file: "pathfinder2-system", name: PF2 }],
  sheet: [...set(SRD51, "dnd5e", "dnd5e"), ...set(SRD52, "dnd5e-2024", "dnd5e-2024"), { file: "pathfinder2-system", name: "Character", system: PF2, model: "Character" }],
  bestiary: [{ file: "dnd5e-2014-bestiary", name: SRD51 }, { file: "dnd5e-2024-bestiary", name: SRD52 }, { file: "pathfinder2-bestiary", name: "Pathfinder 2e (Monster Core)" }],
};
/** The books' own text, whose licences ask for credit wherever it goes. The Player Core's names are in its file (`credits`). */
const SRD = "SRD 5.1, SRD 5.2.1 © Wizards of the Coast LLC, CC-BY-4.0", CORE = "Pathfinder Player Core © 2023, Monster Core © 2024 Paizo Inc., ORC License; not endorsed by Paizo";
export const exampleCredit = (kind: JsonKind) => (EXAMPLES[kind]?.some(e => e.file.startsWith("pathfinder2")) ? `${SRD}. ${CORE}.` : SRD);

export async function readExample(e: Example): Promise<string> {
  const r = await fetch(`/api/media/example/${e.file}.json`, { credentials: "include" }).catch(() => null);
  if (!r?.ok) throw new Error(t("assets.previewFailed"));
  const text = await r.text();
  if (!e.model) return text;
  const sheet = (JSON.parse(text).models as { title: string; sheet: unknown }[] | undefined)?.find(m => m.title === e.model)?.sheet;
  if (!sheet) throw new Error(t("assets.previewFailed"));
  return JSON.stringify(sheet);
}
