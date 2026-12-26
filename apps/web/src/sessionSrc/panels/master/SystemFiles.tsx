// SystemFiles.tsx — Game master panel → System → Saved systems: the table's rules, resources and effects kept as a file under a
// name the master gives them, or set from a file: dropped, from the library, Google Drive, OneDrive or a link. The names come from
// the master or the files only: no game is ever named or offered here. Loading one asks which of its sections to take.
import { useEffect, useState } from "react";
import { LIMITS, onlyParts, otherName, partsOf, type ReadSystem, type SystemPart } from "@criticaltable/shared";
import { DropZone } from "../../../ui/files/DropZone";
import { InlineNotice } from "../../../ui/InlineNotice";
import { Modal } from "../../../ui/Modal";
import { LibraryRow } from "../../../ui/files/LibraryRow";
import { useAction } from "../../../ui/useAction";
import { useTable } from "../../store/useTable";
import { Section } from "../drawer/Section";
import { applySystem, exportSystem, readDropped, readFromLibrary, saveSystem } from "./savedSystems";
import { t } from "../../../i18n/i18n";

const ACCEPT = "application/json,.json,text/plain,.txt";

export function SystemFiles() {
  return (
    <Section id="system-files" title={t("systems.title")}>
      <Files />
    </Section>
  );
}

function Files() {
  const named = useTable(s => s.system.name);
  const [name, setName] = useState(named);
  const [asked, setAsked] = useState<{ file: ReadSystem; from: string } | null>(null);     // read, waiting for a yes; `from`: the file's name
  useEffect(() => setName(named), [named]);
  const { run, busy, notice, setNotice } = useAction(async (work: () => Promise<string | void>) => {
    const said = await work();
    if (said) return { kind: "ok", text: said };
  }, err => err.message || t("systems.couldNotSave"));

  const offer = (file: ReadSystem, from: string) => { setNotice(null); setAsked({ file, from }); };
  const load = (file: ReadSystem, replace: boolean) => run(async () => {
    setAsked(null);
    if (!await applySystem(file, replace)) return t("systems.loadedNoModels");
    return file.name ? t("systems.loadedNamed", { name: file.name }) : t("systems.loaded");
  });

  return (
    <div className="system-form system-files">
      <div className="system-files-save">
        <input className="session-input-text" maxLength={LIMITS.systemName} aria-label={t("systems.name")} placeholder={t("systems.name")}
               value={name} onChange={e => setName(e.target.value)}
               onKeyDown={e => { if (e.key === "Enter") void run(async () => { await saveSystem(name); return t("systems.saved"); }); }} />
        <button type="button" className="gold-button" disabled={busy} onClick={() => void run(async () => { await saveSystem(name); return t("systems.saved"); })}>
          {busy ? t("common.saving") : t("gm.save")}
        </button>
      </div>
      <DropZone className="system-drop" accept={ACCEPT} disabled={busy} aria-label={t("systems.drop")}
                onFile={f => void readDropped(f).then(file => offer(file, f.name), err => setNotice({ kind: "err", text: (err as Error).message }))}>
        <span>{t("systems.drop")}</span>
      </DropZone>
      <LibraryRow kinds={["json"]} onPick={async (id, title) => offer(await readFromLibrary(id, title), title)} />
      {asked && <LoadDialog file={asked.file} from={asked.from} busy={busy} onCancel={() => setAsked(null)} onLoad={(parts, replace) => void load(onlyParts(asked.file, parts), replace)} />}
      <InlineNotice notice={notice} />
      <button type="button" className="grey-button system-files-export" onClick={() => void exportSystem(name)}>{t("systems.export")}</button>
    </div>
  );
}

/** Which sections of the file to take: each one it has, all ticked. It says so when the file goes by another name (`from`). */
function LoadDialog({ file, from, busy, onCancel, onLoad }: { file: ReadSystem; from: string; busy: boolean; onCancel: () => void; onLoad: (parts: SystemPart[], replace: boolean) => void }) {
  const has = partsOf(file), other = otherName(from, file);
  const [ticked, setTicked] = useState<Set<SystemPart>>(() => new Set(has));
  const [replace, setReplace] = useState(true);
  const lists = (["resources", "effects", "converters", "models"] as const).some(p => ticked.has(p));
  const flip = (p: SystemPart) => setTicked(s => { const n = new Set(s); if (n.has(p)) n.delete(p); else n.add(p); return n; });
  const detail = (p: SystemPart) =>
    p === "resources" ? file.resources.map(r => r.name).join(", ")
    : p === "effects" ? file.effects.map(e => e.name).join(", ")
    : p === "converters" ? (file.converters ?? []).map(c => c.name).join(", ")
    : p === "models" ? (file.models ?? []).map(m => m.title).join(", ")
    : p === "actions" ? (file.actions?.kinds ?? []).map(k => k.name).join(", ")
    : p === "macros" ? (file.macros ?? []).map(m => m.name).join(", ")
    : "";
  return (
    <Modal label={t("systems.load")} onClose={onCancel} className="modal-content system-load-dialog">
      <h3 className="modal-title">{file.name ? t("systems.askNamed", { name: file.name }) : t("systems.ask")}</h3>
      {other && <p className="system-load-other" role="note">{t("systems.otherName", { file: other, name: file.name })}</p>}
      {has.length ? (
        <ul className="system-load-parts">
          {has.map(p => (
            <li key={p}><label>
              <input type="checkbox" checked={ticked.has(p)} onChange={() => flip(p)} />
              <span>{t(`systems.part.${p}`)}</span>
              {detail(p) && <small>{detail(p)}</small>}
            </label></li>
          ))}
        </ul>
      ) : <p>{t("systems.onlyName")}</p>}
      {lists && (
        <div className="system-load-how" role="radiogroup">
          <label><input type="radio" checked={replace} onChange={() => setReplace(true)} /> {t("systems.replace")}</label>
          <label><input type="radio" checked={!replace} onChange={() => setReplace(false)} /> {t("systems.add")}</label>
        </div>
      )}
      {ticked.has("resources") && <small className="system-load-note">{t("systems.resourcesNote")}</small>}
      {ticked.has("macros") && <small className="system-load-note">{t("systems.macrosNote")}</small>}
      <div className="modal-actions">
        <button type="button" className="grey-button" onClick={onCancel}>{t("common.cancel")}</button>
        <button type="button" className="gold-button" disabled={busy || (has.length > 0 && !ticked.size)} onClick={() => onLoad([...ticked], replace)}>{t("systems.import")}</button>
      </div>
    </Modal>
  );
}
