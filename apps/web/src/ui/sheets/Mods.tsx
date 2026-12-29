// Mods.tsx — what's put on a sheet's entry (an enchantment on a sword: shared/sheet/mods.ts): each with what it does and a × to take
// it off, and a list of those of the system's that go on it. In the entry's opened row and in the form.
import type { ActionRules, CreationStep, LibraryAction } from "@criticaltable/shared";
import { nameKey } from "../../shared/sheet/formula";
import { MAX_MODS, modsFor, takesMods } from "../../shared/sheet/mods";
import type { JsonEntry } from "../../shared/sheet/json";
import type { EditedEntry } from "../../shared/sheet/jsonEdits";
import type { Save } from "./JsonSheetForm";
import { t } from "../../i18n/i18n";

export type ModRules = Pick<ActionRules, "kinds"> & { library?: LibraryAction[]; creation?: CreationStep[] };

/** Their names, small, under the entry's (closed). */
export const ModNames = ({ e }: { e: JsonEntry }) => (e.mods?.length ? <small className="json-mods">{e.mods.map(m => m.label).join(" · ")}</small> : null);

/** Each with its text; `take` takes one off. */
export function ModList({ e, take }: { e: JsonEntry; take?: (label: string) => void }) {
  if (!e.mods?.length) return null;
  return (
    <ul className="json-mod-list">
      {e.mods.map(m => (
        <li key={m.label}>
          <b>{m.label}</b>
          {take && <button type="button" className="je-tool je-gone" aria-label={t("sheets.takeMod", { name: m.label })} title={t("sheets.takeMod", { name: m.label })} onClick={() => take(m.label)}>×</button>}
          {m.text && <span> {m.text}</span>}
        </li>
      ))}
    </ul>
  );
}

/** The kind's first list of choices sorts them into groups (Melhoria, Encanto), unless it's what says where they go. */
function grouped(rules: ModRules, kind: string, all: LibraryAction[]) {
  const take = rules.kinds.find(k => nameKey(k.name) === nameKey(kind))?.mods ?? [], groups = new Map<string, LibraryAction[]>();
  for (const x of [...all].sort((a, b) => a.label.localeCompare(b.label))) {
    const k = rules.kinds.find(y => nameKey(y.name) === nameKey(String(x.action.kind ?? ""))), by = k?.fields.find(f => f.type === "choice" && !take.some(m => m.field === f.name));
    const name = String((by && (x.action.fields as Record<string, unknown> | undefined)?.[by.name]) ?? k?.name ?? "");
    groups.set(name, [...(groups.get(name) ?? []), x]);
  }
  return [...groups];
}

/** The same, written: + one of the system's. `kind`: its section's. */
export function ModsEdit({ e, kind, rules, save }: { e: EditedEntry; kind?: string; rules?: ModRules; save: Save }) {
  if (!e.mods?.length && !(rules && takesMods(rules, kind))) return null;
  const names = (e.mods ?? []).map(m => m.label), put = (all: string[]) => void save({ [`${e.id}|mods`]: all.join("\n") });
  const free = rules && names.length < MAX_MODS ? modsFor(rules, kind, e).filter(x => !names.some(n => nameKey(n) === nameKey(x.label))) : [];
  return (
    <div className="json-mods-edit">
      <ModList e={e} take={n => put(names.filter(x => x !== n))} />
      {free.length > 0 && (
        <select className="select-dropdown json-add json-add-from" aria-label={t("sheets.addMod")} value="" onChange={ev => { if (ev.target.value) put([...names, ev.target.value]); }}>
          <option value="">+ {t("sheets.addMod")}</option>
          {grouped(rules!, kind!, free).map(([g, all]) => (
            <optgroup key={g} label={g}>{all.map(x => <option key={x.label} value={x.label} title={x.text}>{x.label}</option>)}</optgroup>
          ))}
        </select>
      )}
    </div>
  );
}
