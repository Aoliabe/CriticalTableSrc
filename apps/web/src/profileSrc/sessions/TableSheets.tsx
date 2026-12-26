// TableSheets.tsx — the characters on a table, for its owner, admins and master: whether the table controls sheet changes, each
// member's characters, and the audit of one character: its files and the versions of what's typed in its PDFs, and which the table uses.
import { useEffect, useState } from "react";
import type { AuditedCharacter, CharacterAudit, CharacterFile, SheetVersion, TableCharacters } from "@criticaltable/shared";
import { useT } from "../../i18n/i18n";
import { api } from "../../shared/api";
import { ActionButton } from "../../ui/ActionButton";
import { FilePage, useZoom } from "../../ui/files/FilePage";
import { PdfPages, useSheetPdf } from "../../ui/files/PdfPages";
import { Modal } from "../../ui/Modal";

const base = (sessionId: string) => `/api/table-sheets/${encodeURIComponent(sessionId)}`;

export const tableCharacters = (sessionId: string) => api.get<TableCharacters>(base(sessionId));
export const setControl = (sessionId: string, control: boolean) => api.patch(base(sessionId), { control });

/** The switch over the members list (owner and admins change it). */
export function ControlSheets({ sessionId, on, manages, changed }: { sessionId: string; on: boolean; manages: boolean; changed: () => Promise<void> }) {
  const t = useT();
  const [busy, setBusy] = useState(false);
  return (
    <label className="control-sheets" title={t("sheets.controlHint")}>
      <input type="checkbox" checked={on} disabled={!manages || busy}
             onChange={async e => { setBusy(true); try { await setControl(sessionId, e.target.checked); await changed(); } finally { setBusy(false); } }} />
      {t("sheets.controlChanges")}
    </label>
  );
}

/** One member's characters on this table. */
export function MemberCharacters({ sessionId, name, characters, onClose }: { sessionId: string; name: string; characters: AuditedCharacter[]; onClose: () => void }) {
  const t = useT();
  const [auditing, setAuditing] = useState<number | null>(null);
  return (
    <Modal label={t("sheets.charactersOf", { name })} onClose={onClose}>
      <h3>{t("sheets.charactersOf", { name })}</h3>
      <ul className="audit-cards">
        {characters.map(c => (
          <li key={c.id} className="audit-card">
            <Portrait sessionId={sessionId} character={c} />
            <div className="audit-card-text">
              <strong>{c.name}</strong>
              <span>{t("sheets.fileCount", { count: c.files.length })}</span>
              <span>{c.sessions.length ? t("sheets.inTables", { names: c.sessions.map(s => s.name).join(", ") }) : t("sheets.inNoTable")}</span>
            </div>
            <button type="button" className="grey-button btn-compact" onClick={() => setAuditing(c.id)}>{t("sheets.audit")} ›</button>
          </li>
        ))}
      </ul>
      <div className="modal-actions"><button type="button" className="grey-button" onClick={onClose}>{t("common.close")}</button></div>
      {auditing !== null && <Audit sessionId={sessionId} characterId={auditing} onClose={() => setAuditing(null)} />}
    </Modal>
  );
}

function Portrait({ sessionId, character: c }: { sessionId: string; character: AuditedCharacter }) {
  const [failed, setFailed] = useState(!c.portrait);
  return failed
    ? <span className="audit-portrait empty">{c.name.slice(0, 1).toUpperCase()}</span>
    : <img className="audit-portrait" alt="" src={`${base(sessionId)}/${c.id}/portrait`} onError={() => setFailed(true)} />;
}

const when = (s: string) => new Date(s).toLocaleString();

/** A character's sheet as the table would see it, and the versions to pick from. */
function Audit({ sessionId, characterId, onClose }: { sessionId: string; characterId: number; onClose: () => void }) {
  const t = useT();
  const [audit, setAudit] = useState<CharacterAudit | null>(null), [error, setError] = useState("");
  useEffect(() => {
    api.get<CharacterAudit>(`${base(sessionId)}/${characterId}`).then(setAudit, err => setError((err as Error).message));
  }, [sessionId, characterId]);
  const [shown, setShown] = useState<number | null>(null);
  const c = audit?.character;
  const file = c && (c.files.find(f => f.id === shown) ?? c.files.find(f => f.id === audit!.choice?.asset) ?? c.files[0]);
  const { zoom, setZoom, tools } = useZoom();
  const title = c ? (file ? `${c.name} — ${file.title}` : c.name) : t("sheets.openingSheet");
  return (
    <Modal label={title} onClose={onClose} className="modal-content sheet-viewer" overlay="sheet-viewer-overlay">
      <div className="sheet-viewer-head">
        <h3 className="modal-title">{title}</h3>
        <div className="sheet-viewer-tools">
          {tools}
          <button type="button" className="fw-btn" title={t("common.close")} aria-label={t("common.close")} onClick={onClose}>×</button>
        </div>
      </div>
      {error ? <p className="sheet-locked">{error}</p> : !c ? <p className="sw-empty">{t("sheets.openingSheet")}</p> : !file ? <p className="sw-empty">{t("common.noSheetYet")}</p> : (
        <>
          {c.files.length > 1 && (
            <div className="sw-files">
              {c.files.map(f => (
                <button key={f.id} type="button" className={f === file ? "grey-button btn-compact active" : "grey-button btn-compact"} onClick={() => setShown(f.id)}>
                  {f.title || t("sheets.file", { id: f.id })}{audit!.choice?.asset === f.id ? " ✓" : ""}
                </button>
              ))}
            </div>
          )}
          <AuditFile key={file.id} sessionId={sessionId} audit={audit!} file={file} zoom={zoom} setZoom={setZoom} title={title} chosen={setAudit} />
        </>
      )}
    </Modal>
  );
}

type FileProps = { sessionId: string; audit: CharacterAudit; file: CharacterFile; zoom: number; setZoom: (z: number) => void; title: string; chosen: (a: CharacterAudit) => void };

function AuditFile({ sessionId, audit, file, zoom, setZoom, title, chosen }: FileProps) {
  const t = useT();
  const where = `${base(sessionId)}/${audit.character.id}`, url = `${where}/file/${file.id}`;
  const versions = audit.versions.filter(v => v.asset === file.id);
  const inUse = audit.choice?.asset === file.id ? audit.choice : null;
  // what the table shows with no pick: the first version (or the sheet as it is, with none)
  const [picked, setPicked] = useState<number | null>(() => inUse?.version ?? versions[0]?.id ?? null);
  const choose = async (version: number | null) => {
    const next = await api.post<CharacterAudit>(`${where}/choice`, { asset: file.id, version });
    chosen(next);
    if (version === null) setPicked(next.choice?.version ?? null);
  };
  return (
    <>
      {file.type === "pdf"
        ? <AuditPdf key={picked ?? "now"} asset={file.id} url={url} values={`${where}/values/${file.id}${picked ? `?version=${picked}` : ""}`} title={title} zoom={zoom} setZoom={setZoom} />
        : <FilePage url={url} type={file.type} title={title} zoom={zoom} setZoom={setZoom} />}
      <div className="sw-settings audit-versions">
        {file.type === "pdf" ? (
          <ul>
            {versions.map((v, i) => <Version key={v.id} v={v} n={i + 1} shown={picked === v.id} used={inUse?.version === v.id} show={() => setPicked(v.id)} use={() => choose(v.id)} />)}
            {!versions.some(v => v.draft) && (
              <li className={picked === null ? "audit-version shown" : "audit-version"}>
                <button type="button" className="link-button" onClick={() => setPicked(null)}>{t("sheets.versionNow")}</button>
                <ActionButton className="grey-button btn-compact" act={() => choose(null)}>{t("sheets.useHere")}</ActionButton>
              </li>
            )}
          </ul>
        ) : (
          <p className="audit-version">
            {inUse ? <span className="audit-used">{t("sheets.inUse")}</span>
              : <ActionButton className="grey-button btn-compact" act={() => choose(null)}>{t("sheets.useHere")}</ActionButton>}
          </p>
        )}
      </div>
    </>
  );
}

function Version({ v, n, shown, used, show, use }: { v: SheetVersion; n: number; shown: boolean; used: boolean; show: () => void; use: () => Promise<void> }) {
  const t = useT();
  return (
    <li className={shown ? "audit-version shown" : "audit-version"}>
      <button type="button" className="link-button" onClick={show}>
        {t("sheets.versionN", { n })} · {when(v.updated)}{v.draft ? ` · ${t("sheets.versionDraft")}` : ""}
      </button>
      {used ? <span className="audit-used">{t("sheets.inUse")}</span>
        : <ActionButton className="grey-button btn-compact" act={use}>{t("sheets.useHere")}</ActionButton>}
    </li>
  );
}

/** Read-only: nothing is written here. */
function AuditPdf({ asset, url, values, title, zoom, setZoom }: { asset: number; url: string; values: string; title: string; zoom: number; setZoom: (z: number) => void }) {
  const sheet = useSheetPdf(url, asset, values);
  return <PdfPages sheet={sheet} url={url} title={title} zoom={zoom} setZoom={setZoom} editing={false} />;
}
