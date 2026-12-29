// CreationTab.tsx — the sheet workshop's Character creation tab: the steps a new character on this sheet is written by. With none
// of its own, the chosen system's or the ones worked out from the sheet are used, shown here to start from; and the guide to try.
import { useMemo, useState } from "react";
import { cleanCreation, type LibraryAction, type SheetValue, type SheetValues } from "@criticaltable/shared";
import { useT } from "../i18n/i18n";
import { StepsEditor } from "../sessionSrc/panels/master/GrantsEditor";
import { stepsOf } from "../shared/sheet/creation";
import { nameKey } from "../shared/sheet/formula";
import { withEdits, type EditedSheet } from "../shared/sheet/jsonEdits";
import { CreationGuide } from "../ui/sheets/Creation";
import { useLoad } from "../ui/useLoad";
import { Toolbar, type Props } from "./Builder";
import { readLibraryRules, sheetOf } from "./files";

const NONE: LibraryAction[] = [];

export function CreationTab(props: Props) {
  const { draft, change } = props, t = useT();
  const rules = useLoad(async () => (draft.rules ? readLibraryRules(draft.rules.assetId, draft.rules.title) : null), [draft.rules?.assetId]);
  const system = rules.data ?? undefined, library = system?.library ?? NONE;
  const read = useMemo((): { sheet?: EditedSheet; why?: string } => {
    try { return { sheet: withEdits(sheetOf(draft), {}, system) }; } catch (e) { return { why: (e as Error).message }; }
  }, [draft, system]);
  const { steps, from } = useMemo(() => (read.sheet ? stepsOf(read.sheet, system) : { steps: draft.creation ?? [], from: "auto" as const }), [read, system, draft.creation]);
  const own = !!draft.creation?.length;
  const keep = (creation: unknown) => change(d => ({ ...d, creation: cleanCreation(creation) }));
  // names the steps give that the sheet doesn't have (a section renamed since)
  const missing = useMemo(() => {
    if (!own || !read.sheet) return [];
    const titles = new Set(read.sheet.sections.map(s => nameKey(s.title))), names = new Set([...titles, ...read.sheet.sections.flatMap(s => s.entries.map(e => nameKey(e.label)))]);
    return [...new Set(steps.flatMap(s => [...(s.to ?? []).filter(x => !titles.has(nameKey(x))), ...(s.fill ?? []).filter(x => !names.has(nameKey(x)))]))];
  }, [own, read, steps]);
  const [trying, setTrying] = useState(false);

  return (
    <div className="workshop-creation">
      <Toolbar {...props} />
      <p className="drawer-hint">{t(own ? "workshop.creation.own" : from === "system" ? "workshop.creation.system" : "workshop.creation.auto")}</p>
      {read.why && <p className="empty-msg">{read.why}</p>}
      {!own && <ol className="workshop-steps">{steps.map((s, i) => (
        <li key={i}>{s.title} <span className="workshop-small">{[s.sort, ...(s.to ?? []), ...(s.fill ?? [])].filter(x => x && x !== s.title).join(", ")}</span></li>
      ))}</ol>}
      {missing.length > 0 && <p className="workshop-small" role="alert">{t("workshop.creation.missing", { names: missing.join(", ") })}</p>}
      {own && <div className="system-form actions-rules"><StepsEditor steps={draft.creation!} library={library} keep={keep} /></div>}
      <p className="workshop-creation-tools">
        {read.sheet && steps.length > 0 && <button type="button" className="gold-button btn-compact" onClick={() => setTrying(true)}>{t("workshop.creation.try")}</button>}
        {own ? <button type="button" className="grey-button btn-compact" onClick={() => change(({ creation: _, ...d }) => d)}>{t("workshop.creation.drop")}</button>
          : <button type="button" className="grey-button btn-compact" disabled={!read.sheet} onClick={() => keep(steps.length ? steps : [{ title: t("gm.creation.new", { n: 1 }), text: t("gm.creation.newText") }])}>{t("workshop.creation.edit")}</button>}
      </p>
      {trying && read.sheet && <Trial draft={props.draft} steps={steps} system={system} library={library} close={() => setTrying(false)} />}
    </div>
  );
}

/** The guide over the sheet as it is, what's written in it kept nowhere. */
function Trial({ draft, steps, system, library, close }: { draft: Props["draft"]; steps: ReturnType<typeof stepsOf>["steps"]; system?: Parameters<typeof withEdits>[2]; library: LibraryAction[]; close: () => void }) {
  const [values, setValues] = useState<SheetValues>({});
  const base = useMemo(() => ({ ...sheetOf(draft), made: true }), [draft]);
  const sheet = useMemo(() => withEdits(base, values, system), [base, values, system]);
  const save = async (c: Record<string, SheetValue | null>) => setValues(v => Object.fromEntries(Object.entries({ ...v, ...c }).filter((x): x is [string, SheetValue] => x[1] !== null)));
  return <CreationGuide sheet={sheet} steps={steps} library={library} values={values} save={save} close={close} />;
}
