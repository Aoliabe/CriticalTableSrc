// tableSystem.ts — the System sections on a table (systemSource.tsx): its rules as played now, saved for everyone; new resources
// reach the tokens and what their sheets know about them.
import { useMemo } from "react";
import type { ResourceDraft } from "@criticaltable/shared";
import { changeToken, chooseSystem, saveResources, setEffects } from "../../store/actions";
import { table } from "../../store/tableStore";
import { useLight, useTable } from "../../store/useTable";
import { fillTokens, numbersOnTable, rollablesOnTable } from "../sheets/sheetValues";
import type { SystemSource } from "./systemSource";
import { t, tn } from "../../../i18n/i18n";

/** Tokens on the map drop the max of resources that are single values now. */
async function dropMax() {
  const s = table.getState(), single = s.resources.filter(r => r.kind === "value").map(r => String(r.id));
  for (const tk of Object.values(s.tokens)) {
    const stale = single.filter(id => tk.res?.[id] && tk.res[id]!.m !== null);
    if (!stale.length) continue;
    const res = { ...tk.res };
    for (const id of stale) res[id] = { ...res[id]!, m: null };
    await changeToken(tk.id, { res }, "auto").catch(() => {});
  }
}

async function saveForEveryone(list: ResourceDraft[]): Promise<string> {
  await saveResources(list);
  await dropMax();                                       // a bar that became a single value has no max any more
  const n = await fillTokens();                          // what the sheets know about the new ones
  return n ? tn("drawer.savedTokensGot", n) : t("drawer.savedForEveryone");
}

const now = () => { const s = table.getState(); return { system: s.system, resources: s.resources }; };

export function useTableSystem(): SystemSource {
  const system = useTable(s => s.system), resources = useTable(s => s.resources), unit = useTable(s => s.grid.unit), light = useLight(), session = useTable(s => s.sessionId);
  return useMemo(() => ({
    system, resources, unit, light, atTable: true, session, get: now,
    setSystem: chooseSystem, setResources: saveForEveryone, setEffects,
    rollables: rollablesOnTable, numbers: numbersOnTable,
  }), [system, resources, unit, light, session]);
}
