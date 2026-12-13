// draftSystem.ts — the System sections on the workshop's draft (sessionSrc/panels/master/systemSource.tsx): what they change goes
// into the draft at once, kept in the browser until it's saved as a file. Names the rules may pick come from the model sheets.
import { useMemo, useRef } from "react";
import { cleanSystem, cleanTableEffects, mainDice, type ResourceDraft, type System, type TableEffect } from "@criticaltable/shared";
import type { SystemSource } from "../sessionSrc/panels/master/systemSource";
import { numbersOfSheet } from "../shared/sheet/convert";
import { cleanSheet, jsonRollables, type JsonSheet } from "../shared/sheet/json";
import type { Rollable } from "../shared/sheet/types";
import { t } from "../i18n/i18n";
import { withIds, type Draft } from "./draft";

/** The model sheets that read as sheets. */
export function sheetsOf(d: Draft): JsonSheet[] {
  return d.models.flatMap(m => { try { return [cleanSheet(m.sheet)]; } catch { return []; } });
}

export function useDraftSystem(draft: Draft, change: (f: (d: Draft) => Draft) => void): SystemSource {
  const now = useRef(draft);
  now.current = draft;
  // the names change only with the model sheets or the dice
  const { models, system: { rolls } } = draft;
  const names = useMemo(() => {
    const sheets = sheetsOf({ ...draft, models });
    return {
      rollables: async (name: (r: Rollable[]) => string[]) => sheets.flatMap(s => name(jsonRollables(s, mainDice(rolls)))),
      numbers: async () => sheets.flatMap(numbersOfSheet),
    };
  }, [models, rolls]);

  return useMemo((): SystemSource => {
    const set = (f: (d: Draft) => Draft) => { now.current = f(now.current); change(f); };
    return {
      system: draft.system, resources: draft.resources, unit: draft.system.measures.unit, light: false, atTable: false,
      get: () => ({ system: now.current.system, resources: now.current.resources }),
      setSystem: (next: System) => set(d => ({ ...d, system: { ...cleanSystem(next), name: next.name } })),
      setResources: async (list: ResourceDraft[]) => { set(d => ({ ...d, resources: withIds(list, d.resources) })); return t("systemShop.kept"); },
      setEffects: async (list: TableEffect[]) => set(d => ({ ...d, system: { ...d.system, effects: cleanTableEffects(list) } })),
      ...names,
    };
  }, [draft.system, draft.resources, names, change]);
}
